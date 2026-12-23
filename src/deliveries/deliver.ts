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
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Pick<Response, 'status' | 'ok'>>;

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_ERROR_LENGTH = 500;

/** Network errors can carry long messages, keep what is stored in the history readable. */
export function truncateError(message: string, max: number = MAX_ERROR_LENGTH): string {
  return message.length > max ? `${message.slice(0, max - 1)}…` : message;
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
