import { NotFoundException } from '@nestjs/common';
import { type DataSource, type EntityManager, QueryFailedError, type Repository } from 'typeorm';
import type { Event } from './event.entity.js';
import { EventsService } from './events.service.js';

function makeService(enabledEndpoints: number, eventTypes: string[][] = [], stored: Event | null = null) {
  const saved: unknown[] = [];
  const manager = {
    create: (_entity: unknown, data: Record<string, unknown>) => ({ ...data, id: `id-${saved.length}` }),
    save: async (value: unknown) => {
      saved.push(value);
      return Array.isArray(value) ? value : { ...(value as object), id: 'event-1' };
    },
    findBy: async () => Array.from({ length: enabledEndpoints }, (_, i) => ({ id: `endpoint-${i}`, eventTypes: eventTypes[i] ?? [] })),
  } as unknown as EntityManager;
  const dataSource = {
    transaction: async (work: (m: EntityManager) => unknown) => work(manager),
    getRepository: () => ({ countBy: async () => 2 }),
  } as unknown as DataSource;
  const repository = {
    find: async () => (stored ? [stored] : []),
    findOneBy: async () => stored,
  } as unknown as Repository<Event>;
  return { service: new EventsService(dataSource, repository), saved };
}

describe('EventsService', () => {
  it('creates one pending delivery per enabled endpoint', async () => {
    const { service, saved } = makeService(3);
    const result = await service.ingest({ type: 'order.created', payload: { id: 1 } });
    expect(result).toEqual({ id: 'event-1', type: 'order.created', deliveries: 3 });
    const deliveries = saved[1] as Array<{ status: string; eventId: string }>;
    expect(deliveries).toHaveLength(3);
    expect(deliveries.every((d) => d.status === 'pending' && d.eventId === 'event-1')).toBe(true);
  });

  it('stores the event even when no endpoint is enabled', async () => {
    const { service, saved } = makeService(0);
    const result = await service.ingest({ type: 'ping', payload: {} });
    expect(result.deliveries).toBe(0);
    expect(saved).toHaveLength(1);
  });

  it('skips endpoints whose filters do not match the event type', async () => {
    const { service, saved } = makeService(3, [['order.created'], ['invoice.*'], []]);
    const result = await service.ingest({ type: 'order.created', payload: {} });
    expect(result.deliveries).toBe(2);
    const deliveries = saved[1] as Array<{ endpointId: string }>;
    expect(deliveries.map((d) => d.endpointId)).toEqual(['endpoint-0', 'endpoint-2']);
  });

  it('still stores the event when every endpoint filters it out', async () => {
    const { service, saved } = makeService(1, [['invoice.*']]);
    const result = await service.ingest({ type: 'order.created', payload: {} });
    expect(result.deliveries).toBe(0);
    expect(saved).toHaveLength(1);
  });

  it('returns a stored event by id', async () => {
    const stored = { id: 'event-1', type: 'ping', payload: {}, idempotencyKey: null, createdAt: new Date(0) };
    const { service } = makeService(0, [], stored);
    await expect(service.findOne('event-1')).resolves.toEqual(stored);
  });

  it('throws NotFoundException for unknown events', async () => {
    const { service } = makeService(0);
    await expect(service.findOne('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('clamps the list limit to a sane range', async () => {
    const find = vi.fn(async (_options: { take: number }) => []);
    const repository = { find } as unknown as Repository<Event>;
    const service = new EventsService({} as DataSource, repository);
    await service.list(5000);
    await service.list(0);
    expect(find.mock.calls.map(([options]) => options.take)).toEqual([200, 1]);
  });

  it('returns the original event when the idempotency key was already used', async () => {
    const stored = { id: 'event-9', type: 'order.created', payload: {}, idempotencyKey: 'key-1', createdAt: new Date(0) };
    const { service, saved } = makeService(3, [], stored);
    const result = await service.ingest({ type: 'order.created', payload: {} }, 'key-1');
    expect(result).toEqual({ id: 'event-9', type: 'order.created', deliveries: 2 });
    expect(saved).toHaveLength(0);
  });

  it('stores the key with a new event', async () => {
    const { service, saved } = makeService(0);
    await service.ingest({ type: 'ping', payload: {} }, 'key-2');
    expect(saved[0]).toMatchObject({ idempotencyKey: 'key-2' });
  });

  it('returns the winner when a concurrent request stored the same key first', async () => {
    const winner = { id: 'event-7', type: 'ping' } as Event;
    const lookups = [null, winner];
    const duplicate = new QueryFailedError('INSERT', [], Object.assign(new Error('duplicate key'), { code: '23505' }));
    const dataSource = {
      transaction: async () => {
        throw duplicate;
      },
      getRepository: () => ({ countBy: async () => 1 }),
    } as unknown as DataSource;
    const repository = { findOneBy: async () => lookups.shift() ?? null } as unknown as Repository<Event>;

    const result = await new EventsService(dataSource, repository).ingest({ type: 'ping', payload: {} }, 'key-3');

    expect(result).toEqual({ id: 'event-7', type: 'ping', deliveries: 1 });
  });
});
