import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';

// Needs a running Postgres, see the README for the local setup.
describe('Delivery flow (e2e)', () => {
  let app: INestApplication<App>;
  let receiver: Server;
  let receiverUrl: string;
  const received: Array<{ event: string | undefined; signature: string | undefined }> = [];
  const endpointIds: string[] = [];

  beforeAll(async () => {
    receiver = createServer((req, res) => {
      received.push({
        event: req.headers['x-hookrelay-event'] as string | undefined,
        signature: req.headers['x-hookrelay-signature'] as string | undefined,
      });
      req.resume();
      res.writeHead(200).end();
    });
    await new Promise<void>((resolve) => receiver.listen(0, '127.0.0.1', resolve));
    receiverUrl = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}/hook`;

    process.env.DELIVERY_POLL_INTERVAL_MS = '200';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    for (const id of endpointIds) await request(app.getHttpServer()).delete(`/endpoints/${id}`);
    await app.close();
    await new Promise((resolve) => receiver.close(resolve));
  });

  async function waitForDelivered(endpointId: string): Promise<Array<{ id: string; status: string }>> {
    for (let i = 0; i < 50; i += 1) {
      const { body } = await request(app.getHttpServer()).get('/deliveries').query({ endpointId, status: 'delivered' });
      if (body.length > 0) return body;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('Delivery did not complete in time');
  }

  it('delivers only events that match the endpoint filter and records the attempt', async () => {
    const created = await request(app.getHttpServer())
      .post('/endpoints')
      .send({ url: receiverUrl, eventTypes: ['order.*'] })
      .expect(201);
    endpointIds.push(created.body.id);

    const matching = await request(app.getHttpServer())
      .post('/events')
      .send({ type: 'order.created', payload: { id: 1 } })
      .expect(202);
    const ignored = await request(app.getHttpServer())
      .post('/events')
      .send({ type: 'invoice.paid', payload: { id: 2 } })
      .expect(202);
    expect(matching.body.deliveries).toBeGreaterThanOrEqual(1);
    expect(ignored.body.deliveries).toBe(matching.body.deliveries - 1);

    const [delivery] = await waitForDelivered(created.body.id);
    expect(received.map((r) => r.event)).toContain('order.created');
    expect(received.map((r) => r.event)).not.toContain('invoice.paid');

    const attempts = await request(app.getHttpServer()).get(`/deliveries/${delivery.id}/attempts`).expect(200);
    expect(attempts.body).toHaveLength(1);
    expect(attempts.body[0]).toMatchObject({ attemptNumber: 1, succeeded: true, statusCode: 200 });
  });
});
