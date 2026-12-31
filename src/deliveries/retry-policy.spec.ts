import { MAX_RETRY_AFTER_MS, planNextState } from './retry-policy.js';

const policy = { maxAttempts: 3, baseDelayMs: 1000 };
const now = new Date('2026-01-01T00:00:00Z');
const failure = { ok: false, statusCode: 503, error: 'Endpoint answered with HTTP 503', durationMs: 5 };

describe('planNextState', () => {
  it('marks the delivery as delivered on success', () => {
    const patch = planNextState(0, { ok: true, statusCode: 200, error: null, durationMs: 5 }, policy, now);
    expect(patch).toMatchObject({ status: 'delivered', attempts: 1, nextAttemptAt: null, deliveredAt: now });
  });

  it('schedules a retry with backoff after a failure', () => {
    const patch = planNextState(0, failure, policy, now, () => 0.5);
    expect(patch.status).toBe('pending');
    expect(patch.attempts).toBe(1);
    expect(patch.nextAttemptAt?.getTime()).toBe(now.getTime() + 1000);
    expect(patch.lastStatusCode).toBe(503);
  });

  it('waits longer after each consecutive failure', () => {
    const second = planNextState(1, failure, policy, now, () => 0.5);
    expect(second.nextAttemptAt?.getTime()).toBe(now.getTime() + 2000);
  });

  it('moves the delivery to failed once attempts are exhausted', () => {
    const patch = planNextState(2, failure, policy, now);
    expect(patch).toMatchObject({ status: 'failed', attempts: 3, nextAttemptAt: null });
    expect(patch.lastError).toContain('503');
  });
});

describe('planNextState with Retry-After', () => {
  it('waits for the time the endpoint asked when it is longer than the backoff', () => {
    const patch = planNextState(0, { ...failure, statusCode: 429, retryAfterMs: 60_000 }, policy, now, () => 0.5);
    expect(patch.nextAttemptAt?.getTime()).toBe(now.getTime() + 60_000);
  });

  it('keeps the backoff when it is longer than the request', () => {
    const patch = planNextState(2, { ...failure, retryAfterMs: 500 }, { ...policy, maxAttempts: 5 }, now, () => 0.5);
    expect(patch.nextAttemptAt?.getTime()).toBe(now.getTime() + 4000);
  });

  it('caps a very long request', () => {
    const patch = planNextState(0, { ...failure, retryAfterMs: 7 * 24 * 3_600_000 }, policy, now, () => 0.5);
    expect(patch.nextAttemptAt?.getTime()).toBe(now.getTime() + MAX_RETRY_AFTER_MS);
  });

  it('ignores the header once the attempts are exhausted', () => {
    const patch = planNextState(2, { ...failure, retryAfterMs: 60_000 }, policy, now);
    expect(patch).toMatchObject({ status: 'failed', nextAttemptAt: null });
  });
});
