import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DeliveryAttempt } from './delivery-attempt.entity.js';
import { Delivery, type DeliveryStatus } from './delivery.entity.js';

export interface ListDeliveriesQuery {
  status?: DeliveryStatus;
  endpointId?: string;
  eventId?: string;
  limit?: number;
}

export type DeliveryStats = Record<DeliveryStatus, number>;

@Injectable()
export class DeliveriesService {
  constructor(
    @InjectRepository(Delivery) private readonly repository: Repository<Delivery>,
    @InjectRepository(DeliveryAttempt) private readonly attempts: Repository<DeliveryAttempt>,
  ) {}

  list({ status, endpointId, eventId, limit = 50 }: ListDeliveriesQuery): Promise<Delivery[]> {
    return this.repository.find({
      where: { ...(status && { status }), ...(endpointId && { endpointId }), ...(eventId && { eventId }) },
      order: { createdAt: 'DESC' },
      take: Math.min(Math.max(limit, 1), 200),
    });
  }

  /** How many deliveries are in each status, for dashboards and alerts. */
  async stats(): Promise<DeliveryStats> {
    const rows = await this.repository
      .createQueryBuilder('d')
      .select('d.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('d.status')
      .getRawMany<{ status: DeliveryStatus; count: string }>();
    const stats: DeliveryStats = { pending: 0, delivered: 0, failed: 0 };
    for (const row of rows) stats[row.status] = Number(row.count);
    return stats;
  }

  async findOne(id: string): Promise<Delivery> {
    const delivery = await this.repository.findOneBy({ id });
    if (!delivery) throw new NotFoundException(`Delivery ${id} not found`);
    return delivery;
  }

  /** Attempt history of one delivery, oldest first. */
  async listAttempts(id: string): Promise<DeliveryAttempt[]> {
    await this.findOne(id);
    return this.attempts.find({ where: { deliveryId: id }, order: { attemptNumber: 'ASC' } });
  }

  /** Puts a dead-lettered delivery back in the queue with a fresh attempt budget. */
  async redeliver(id: string): Promise<Delivery> {
    const delivery = await this.findOne(id);
    if (delivery.status !== 'failed') {
      throw new ConflictException(`Only failed deliveries can be redelivered, this one is ${delivery.status}`);
    }
    Object.assign(delivery, { status: 'pending', attempts: 0, nextAttemptAt: new Date(), lastError: null });
    return this.repository.save(delivery);
  }
}
