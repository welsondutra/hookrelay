import { computeBackoffMs } from './backoff.js';
import type { DeliveryOutcome } from './deliver.js';
import type { Delivery } from './delivery.entity.js';

export interface RetryPolicy {
  maxAttempts: number;
  baseDelayMs: number;
}

/** A Retry-After longer than this is treated as this, so one answer cannot park a delivery for days. */
export const MAX_RETRY_AFTER_MS = 3_600_000;

export type DeliveryPatch = Pick<
  Delivery,
  'status' | 'attempts' | 'nextAttemptAt' | 'lastStatusCode' | 'lastError' | 'deliveredAt'
>;

/**
 * Decides the next state after an attempt: delivered, scheduled for retry,
 * or moved to the dead-letter state once the attempts are exhausted.
 */
export function planNextState(
  currentAttempts: number,
  outcome: DeliveryOutcome,
  policy: RetryPolicy,
  now: Date = new Date(),
  random: () => number = Math.random,
): DeliveryPatch {
  const attempts = currentAttempts + 1;
  const base = { attempts, lastStatusCode: outcome.statusCode, lastError: outcome.error };

  if (outcome.ok) {
    return { ...base, status: 'delivered', nextAttemptAt: null, deliveredAt: now };
  }
  if (attempts >= policy.maxAttempts) {
    return { ...base, status: 'failed', nextAttemptAt: null, deliveredAt: null };
  }
  const backoff = computeBackoffMs(attempts, { baseMs: policy.baseDelayMs, random });
  // The endpoint knows its own load: never retry sooner than it asked for.
  const requested = Math.min(outcome.retryAfterMs ?? 0, MAX_RETRY_AFTER_MS);
  const delay = Math.max(backoff, requested);
  return { ...base, status: 'pending', nextAttemptAt: new Date(now.getTime() + delay), deliveredAt: null };
}
