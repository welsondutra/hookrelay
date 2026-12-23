import { deliverOnce, truncateError, type DeliveryRequest, type FetchLike } from './deliver.js';
import { verifySignature } from '../signing/signature.js';

const request: DeliveryRequest = {
  url: 'https://example.com/hook',
  secrets: ['whsec_test'],
  deliveryId: 'delivery-1',
  eventId: 'event-1',
  eventType: 'order.created',
  payload: { id: 42 },
};

describe('deliverOnce', () => {
  it('posts a signed body and reports success on 2xx', async () => {
    let captured: { url: string; init: RequestInit } | undefined;
    const fetchImpl: FetchLike = async (url, init) => {
      captured = { url, init };
      return { ok: true, status: 200 };
    };

    const outcome = await deliverOnce(request, fetchImpl);

    expect(outcome).toMatchObject({ ok: true, statusCode: 200, error: null });
    const headers = captured!.init.headers as Record<string, string>;
    expect(headers['x-hookrelay-event']).toBe('order.created');
    expect(verifySignature('whsec_test', captured!.init.body as string, headers['x-hookrelay-signature'])).toBe(true);
  });

  it('reports the status code when the endpoint rejects the request', async () => {
    const outcome = await deliverOnce(request, async () => ({ ok: false, status: 500 }));
    expect(outcome).toMatchObject({ ok: false, statusCode: 500, error: 'Endpoint answered with HTTP 500' });
  });

  it('turns network errors into a failed outcome instead of throwing', async () => {
    const outcome = await deliverOnce(request, async () => {
      throw new Error('connect ECONNREFUSED');
    });
    expect(outcome).toMatchObject({ ok: false, statusCode: null, error: 'connect ECONNREFUSED' });
  });

  it('reports the request duration for successes and failures', async () => {
    const ticks = [100, 142.4, 200, 200.2];
    const clock = () => ticks.shift()!;

    const ok = await deliverOnce(request, async () => ({ ok: true, status: 204 }), clock);
    const failed = await deliverOnce(
      request,
      async () => {
        throw new Error('timeout');
      },
      clock,
    );

    expect(ok.durationMs).toBe(42);
    expect(failed.durationMs).toBe(0);
  });

  it('truncates very long error messages', async () => {
    const outcome = await deliverOnce(request, async () => {
      throw new Error('x'.repeat(2000));
    });
    expect(outcome.error).toHaveLength(500);
    expect(outcome.error!.endsWith('…')).toBe(true);
  });

  it('aborts a request that takes longer than the timeout', async () => {
    const hangs: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal!.addEventListener('abort', () => reject(init.signal!.reason as Error));
      });

    const outcome = await deliverOnce({ ...request, timeoutMs: 20 }, hangs);

    expect(outcome.ok).toBe(false);
    expect(outcome.statusCode).toBeNull();
    expect(outcome.error).toMatch(/timeout/i);
  });
});

describe('truncateError', () => {
  it('leaves short messages untouched', () => {
    expect(truncateError('connect ECONNREFUSED')).toBe('connect ECONNREFUSED');
  });
});
