import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import { Delivery } from '../deliveries/delivery.entity.js';
import { Endpoint } from '../endpoints/endpoint.entity.js';
import type { CreateEventDto } from './dto/create-event.dto.js';
import { matchesEventType } from './event-filter.js';
import { Event } from './event.entity.js';

export interface IngestResult {
  id: string;
  type: string;
  deliveries: number;
}

const UNIQUE_VIOLATION = '23505';

function isUniqueViolation(error: unknown): boolean {
  return error instanceof QueryFailedError && (error.driverError as { code?: string }).code === UNIQUE_VIOLATION;
}

@Injectable()
export class EventsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(Event) private readonly repository: Repository<Event>,
  ) {}

  list(limit = 50): Promise<Event[]> {
    return this.repository.find({ order: { createdAt: 'DESC' }, take: Math.min(Math.max(limit, 1), 200) });
  }

  async findOne(id: string): Promise<Event> {
    const event = await this.repository.findOneBy({ id });
    if (!event) throw new NotFoundException(`Event ${id} not found`);
    return event;
  }

  /** Stores the event and schedules one delivery per enabled, subscribed endpoint, atomically. */
  async ingest(dto: CreateEventDto, idempotencyKey?: string): Promise<IngestResult> {
    if (idempotencyKey) {
      const existing = await this.findByIdempotencyKey(idempotencyKey);
      if (existing) return existing;
    }
    try {
      return await this.store(dto, idempotencyKey);
    } catch (error) {
      // Two requests with the same key can both pass the lookup above, the unique index settles it.
      if (!idempotencyKey || !isUniqueViolation(error)) throw error;
      const existing = await this.findByIdempotencyKey(idempotencyKey);
      if (!existing) throw error;
      return existing;
    }
  }

  private store(dto: CreateEventDto, idempotencyKey?: string): Promise<IngestResult> {
    return this.dataSource.transaction(async (manager) => {
      const event = await manager.save(
        manager.create(Event, { type: dto.type, payload: dto.payload, idempotencyKey: idempotencyKey ?? null }),
      );
      const subscribed = await manager.findBy(Endpoint, { enabled: true });
      const endpoints = subscribed.filter((endpoint) => matchesEventType(endpoint.eventTypes, event.type));
      const now = new Date();
      const deliveries = endpoints.map((endpoint) =>
        manager.create(Delivery, { eventId: event.id, endpointId: endpoint.id, status: 'pending', nextAttemptAt: now }),
      );
      if (deliveries.length > 0) await manager.save(deliveries);
      return { id: event.id, type: event.type, deliveries: deliveries.length };
    });
  }

  /** The result a repeated request gets: the original event, without scheduling anything again. */
  private async findByIdempotencyKey(idempotencyKey: string): Promise<IngestResult | null> {
    const event = await this.repository.findOneBy({ idempotencyKey });
    if (!event) return null;
    const deliveries = await this.dataSource.getRepository(Delivery).countBy({ eventId: event.id });
    return { id: event.id, type: event.type, deliveries };
  }
}
