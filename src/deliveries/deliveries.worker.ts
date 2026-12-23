import { type BeforeApplicationShutdown, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import type { Env } from '../config/env.validation.js';
import { Endpoint } from '../endpoints/endpoint.entity.js';
import { Event } from '../events/event.entity.js';
import { activeSecrets } from './active-secrets.js';
import { deliverOnce } from './deliver.js';
import { DeliveryAttempt } from './delivery-attempt.entity.js';
import { Delivery } from './delivery.entity.js';
import { planNextState, type RetryPolicy } from './retry-policy.js';

const BATCH_SIZE = 10;
// While an attempt is in flight the row is pushed forward so other workers skip it.
const MIN_LEASE_MS = 60_000;

@Injectable()
export class DeliveriesWorker implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(DeliveriesWorker.name);
  private timer?: NodeJS.Timeout;
  private inFlight?: Promise<void>;
  private readonly policy: RetryPolicy;
  private readonly pollIntervalMs: number;
  private readonly timeoutMs: number;
  private readonly leaseMs: number;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    config: ConfigService<Env, true>,
  ) {
    this.policy = {
      maxAttempts: config.get('DELIVERY_MAX_ATTEMPTS', { infer: true }),
      baseDelayMs: config.get('DELIVERY_BASE_DELAY_MS', { infer: true }),
    };
    this.pollIntervalMs = config.get('DELIVERY_POLL_INTERVAL_MS', { infer: true });
    this.timeoutMs = config.get('DELIVERY_TIMEOUT_MS', { infer: true });
    // The lease must outlast the request, otherwise another worker could send it again.
    this.leaseMs = Math.max(MIN_LEASE_MS, this.timeoutMs * 2);
  }

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.tick(), this.pollIntervalMs);
  }

  /** Runs before the database connection closes, so attempts in flight can still be saved. */
  async beforeApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.inFlight;
  }

  /** Processes one batch of due deliveries. A call made while a batch is running does nothing. */
  tick(): Promise<void> {
    if (this.inFlight) return Promise.resolve();
    this.inFlight = this.runBatch().finally(() => {
      this.inFlight = undefined;
    });
    return this.inFlight;
  }

  private async runBatch(): Promise<void> {
    try {
      const due = await this.claimDue();
      await Promise.all(due.map((delivery) => this.process(delivery)));
    } catch (error) {
      this.logger.error(`Delivery tick failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private claimDue(): Promise<Delivery[]> {
    return this.dataSource.transaction(async (manager) => {
      const due = await manager
        .createQueryBuilder(Delivery, 'd')
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .where(`d.status = 'pending' AND d."nextAttemptAt" <= :now`, { now: new Date() })
        .orderBy('d."nextAttemptAt"', 'ASC')
        .limit(BATCH_SIZE)
        .getMany();
      if (due.length > 0) {
        await manager.update(
          Delivery,
          { id: In(due.map((d) => d.id)) },
          { nextAttemptAt: new Date(Date.now() + this.leaseMs) },
        );
      }
      return due;
    });
  }

  private async process(delivery: Delivery): Promise<void> {
    const [endpoint, event] = await Promise.all([
      this.dataSource.getRepository(Endpoint).findOneBy({ id: delivery.endpointId }),
      this.dataSource.getRepository(Event).findOneBy({ id: delivery.eventId }),
    ]);

    const outcome =
      endpoint && event
        ? await deliverOnce({
            url: endpoint.url,
            secrets: activeSecrets(endpoint),
            deliveryId: delivery.id,
            eventId: event.id,
            eventType: event.type,
            payload: event.payload,
            timeoutMs: this.timeoutMs,
          })
        : { ok: false, statusCode: null, error: 'Endpoint or event no longer exists', durationMs: 0 };

    const patch = planNextState(delivery.attempts, outcome, this.policy);
    // The delivery row and its attempt record change together, so the history never disagrees with the state.
    await this.dataSource.transaction(async (manager) => {
      await manager.update(Delivery, { id: delivery.id }, patch);
      await manager.insert(DeliveryAttempt, {
        deliveryId: delivery.id,
        attemptNumber: patch.attempts,
        succeeded: outcome.ok,
        statusCode: outcome.statusCode,
        error: outcome.error,
        durationMs: outcome.durationMs,
      });
    });
    this.logger.log(`Delivery ${delivery.id} attempt ${patch.attempts}: ${patch.status}`);
  }
}
