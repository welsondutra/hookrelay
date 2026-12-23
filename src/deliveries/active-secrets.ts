import type { Endpoint } from '../endpoints/endpoint.entity.js';

type Secrets = Pick<Endpoint, 'secret' | 'previousSecret' | 'previousSecretExpiresAt'>;

/** Secrets a delivery must be signed with: the current one, plus the previous one while it is still valid. */
export function activeSecrets(endpoint: Secrets, now: Date = new Date()): string[] {
  const { secret, previousSecret, previousSecretExpiresAt } = endpoint;
  const previousIsValid = previousSecret && previousSecretExpiresAt && previousSecretExpiresAt > now;
  return previousIsValid ? [secret, previousSecret] : [secret];
}
