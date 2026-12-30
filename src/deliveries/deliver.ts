import { SIGNATURE_HEADER, signPayload } from '../signing/signature.js';

export interface DeliveryRequest {
  url: string;
  /** One signature is sent per secret. */
  secrets: readonly string[];
  deliveryId: string;
  eventId: string;
  eventType: string;
  payload: Record<string, unknown>;
  timeoutMs?: number;
}

export interface DeliveryOutcome {
  ok: boolean;
  statusCode: number | null;
  error: string | null;
  durationMs: number;
  /** How long the endpoint asked us to wait, from a Retry-After header. Only set on failed answers. */
  retryAfterMs?: number | null;
}

export type FetchLike = (
  url: string,
  init: RequestInit,
) => Promise<Pick<Response, 'status' | 'ok'> & { headers?: Pick<Headers, 'get'> }>;

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_ERROR_LENGTH = 500;

/** Network errors can carry long messages, keep what is stored in the history readable. */
export function truncateError(message: string, max: number = MAX_ERROR_LENGTH): string {
  return message.length > max ? `${message.slice(0, max - 1)}…` : message;
}

/**
 * Reads a Retry-After value, which is either a number of seconds or an HTTP date.
 * Returns null when it is missing, malformed or already in the past.
 */
export function parseRetryAfter(value: string | null | undefined, now: Date = new Date()): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return null;
  const delta = date - now.getTime();
  return delta > 0 ? delta : null;
}

/** Sends one signed POST. Any non-2xx answer or network failure counts as a failed attempt. */
export async function deliverOnce(
  request: DeliveryRequest,
  fetchImpl: FetchLike = fetch,
  clock: () => number = () => performance.now(),
): Promise<DeliveryOutcome> {
  const body = JSON.stringify({ id: request.eventId, type: request.eventType, data: request.payload });
  const startedAt = clock();
  const elapsed = () => Math.max(0, Math.round(clock() - startedAt));
  try {
    const response = await fetchImpl(request.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': 'hookrelay/0.1',
        'x-hookrelay-delivery': request.deliveryId,
        'x-hookrelay-event': request.eventType,
        [SIGNATURE_HEADER]: signPayload(request.secrets, body),
      },
      body,
      signal: AbortSignal.timeout(request.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
    return response.ok
      ? { ok: true, statusCode: response.status, error: null, durationMs: elapsed() }
      : {
          ok: false,
          statusCode: response.status,
          error: `Endpoint answered with HTTP ${response.status}`,
          durationMs: elapsed(),
          retryAfterMs: parseRetryAfter(response.headers?.get('retry-after')),
        };
  } catch (error) {
    return {
      ok: false,
      statusCode: null,
      error: truncateError(error instanceof Error ? error.message : 'Unknown delivery error'),
      durationMs: elapsed(),
    };
  }
}
