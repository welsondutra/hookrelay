import { createHmac, timingSafeEqual } from 'node:crypto';

export const SIGNATURE_HEADER = 'x-hookrelay-signature';
const DEFAULT_TOLERANCE_SECONDS = 300;

function computeSignature(secret: string, timestamp: number, body: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

/**
 * Builds the header value: `t=<unix seconds>,v1=<hex hmac>`.
 * Several secrets produce one `v1` each, so receivers can switch secrets without downtime.
 */
export function signPayload(secrets: string | readonly string[], body: string, now: Date = new Date()): string {
  const timestamp = Math.floor(now.getTime() / 1000);
  const list = typeof secrets === 'string' ? [secrets] : secrets;
  const signatures = list.map((secret) => `v1=${computeSignature(secret, timestamp, body)}`);
  return [`t=${timestamp}`, ...signatures].join(',');
}

export interface VerifyOptions {
  now?: Date;
  toleranceSeconds?: number;
}

/** Verifies a header produced by signPayload, rejecting stale timestamps to block replays. */
export function verifySignature(secret: string, body: string, header: string, options: VerifyOptions = {}): boolean {
  const parts = header.split(',').map((part) => part.trim().split('=') as [string, string]);
  const timestamp = Number(parts.find(([key]) => key === 't')?.[1]);
  const received = parts.filter(([key, value]) => key === 'v1' && value).map(([, value]) => value);
  if (!Number.isInteger(timestamp) || received.length === 0) return false;

  const now = Math.floor((options.now ?? new Date()).getTime() / 1000);
  if (Math.abs(now - timestamp) > (options.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS)) return false;

  const expected = Buffer.from(computeSignature(secret, timestamp, body), 'hex');
  return received.some((signature) => {
    const actual = Buffer.from(signature, 'hex');
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  });
}
