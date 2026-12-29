import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';

// Needs a running Postgres, see the README for the local setup.
describe('Idempotency and secret rotation (e2e)', () => {
  let app: INestApplication<App>;
  let endpointId: string | undefined;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    if (endpointId) await request(app.getHttpServer()).delete(`/endpoints/${endpointId}`);
    await app.close();
  });

  const ingest = (key: string) =>
    request(app.getHttpServer())
      .post('/events')
      .set('Idempotency-Key', key)
      .send({ type: 'e2e.idempotency', payload: {} })
      .expect(202);

  it('stores one event for repeated and concurrent requests with the same key', async () => {
    const key = `e2e-${Date.now()}`;
    const [first, second] = await Promise.all([ingest(key), ingest(key)]);
    const third = await ingest(key);

    expect(second.body.id).toBe(first.body.id);
    expect(third.body.id).toBe(first.body.id);
  });

  it('returns a new secret on rotation and never exposes secrets on reads', async () => {
    const created = await request(app.getHttpServer())
      .post('/endpoints')
      .send({ url: 'http://127.0.0.1:9/hook', eventTypes: ['e2e.never'] })
      .expect(201);
    endpointId = created.body.id as string;

    const rotated = await request(app.getHttpServer()).post(`/endpoints/${endpointId}/rotate-secret`).expect(200);
    expect(rotated.body.secret).not.toBe(created.body.secret);

    const read = await request(app.getHttpServer()).get(`/endpoints/${endpointId}`).expect(200);
    expect(read.body).not.toHaveProperty('secret');
    expect(read.body).not.toHaveProperty('previousSecret');
    expect(read.body.previousSecretExpiresAt).toBeTruthy();
  });

  it('counts deliveries by status', async () => {
    const { body } = await request(app.getHttpServer()).get('/deliveries/stats').expect(200);
    expect(Object.keys(body).sort()).toEqual(['delivered', 'failed', 'pending']);
  });
});
