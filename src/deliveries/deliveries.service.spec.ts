import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { DeliveriesService } from './deliveries.service.js';
import type { DeliveryAttempt } from './delivery-attempt.entity.js';
import type { Delivery } from './delivery.entity.js';

function makeDelivery(overrides: Partial<Delivery> = {}): Delivery {
  return {
    id: 'delivery-1',
    eventId: 'event-1',
    endpointId: 'endpoint-1',
    status: 'failed',
    attempts: 6,
    nextAttemptAt: null,
    lastStatusCode: 500,
    lastError: 'Endpoint answered with HTTP 500',
    deliveredAt: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
  };
}

function makeAttempt(attemptNumber: number): DeliveryAttempt {
  return {
    id: `attempt-${attemptNumber}`,
    deliveryId: 'delivery-1',
    attemptNumber,
    succeeded: false,
    statusCode: 500,
    error: 'Endpoint answered with HTTP 500',
    durationMs: 120,
    createdAt: new Date(0),
  };
}

function makeService(
  stored: Delivery | null,
  history: DeliveryAttempt[] = [],
  counts: Array<{ status: string; count: string }> = [],
) {
  const findOptions: unknown[] = [];
  const query = {
    select: () => query,
    addSelect: () => query,
    groupBy: () => query,
    getRawMany: async () => counts,
  };
  const repository = {
    createQueryBuilder: () => query,
    findOneBy: async () => stored,
    save: async (delivery: Delivery) => delivery,
    find: async () => (stored ? [stored] : []),
  };
  const attempts = {
    find: async (options: { where: { deliveryId: string }; order: { attemptNumber: string } }) => {
      findOptions.push(options);
      return history;
    },
  };
  const service = new DeliveriesService(
    repository as unknown as Repository<Delivery>,
    attempts as unknown as Repository<DeliveryAttempt>,
  );
  return Object.assign(service, { findOptions });
}

describe('DeliveriesService', () => {
  it('resets a failed delivery so the worker picks it up again', async () => {
    const result = await makeService(makeDelivery()).redeliver('delivery-1');
    expect(result.status).toBe('pending');
    expect(result.attempts).toBe(0);
    expect(result.lastError).toBeNull();
    expect(result.nextAttemptAt).toBeInstanceOf(Date);
  });

  it('refuses to redeliver deliveries that are not failed', async () => {
    const service = makeService(makeDelivery({ status: 'delivered' }));
    await expect(service.redeliver('delivery-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('throws NotFoundException for unknown deliveries', async () => {
    await expect(makeService(null).findOne('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lists attempts of a delivery ordered by attempt number', async () => {
    const history = [makeAttempt(1), makeAttempt(2)];
    const service = makeService(makeDelivery(), history);
    await expect(service.listAttempts('delivery-1')).resolves.toEqual(history);
    expect(service.findOptions).toEqual([{ where: { deliveryId: 'delivery-1' }, order: { attemptNumber: 'ASC' } }]);
  });

  it('does not list attempts of a delivery that does not exist', async () => {
    await expect(makeService(null).listAttempts('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('reports a count for every status, including the empty ones', async () => {
    const service = makeService(null, [], [{ status: 'failed', count: '3' }]);
    await expect(service.stats()).resolves.toEqual({ pending: 0, delivered: 0, failed: 3 });
  });
});
