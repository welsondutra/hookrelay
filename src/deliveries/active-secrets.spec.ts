import { activeSecrets } from './active-secrets.js';

const now = new Date('2026-01-02T00:00:00Z');
const later = new Date('2026-01-02T01:00:00Z');
const earlier = new Date('2026-01-01T23:00:00Z');

describe('activeSecrets', () => {
  it('uses only the current secret when nothing was rotated', () => {
    expect(activeSecrets({ secret: 'new', previousSecret: null, previousSecretExpiresAt: null }, now)).toEqual(['new']);
  });

  it('includes the previous secret until it expires', () => {
    expect(activeSecrets({ secret: 'new', previousSecret: 'old', previousSecretExpiresAt: later }, now)).toEqual([
      'new',
      'old',
    ]);
  });

  it('drops the previous secret once the grace period is over', () => {
    expect(activeSecrets({ secret: 'new', previousSecret: 'old', previousSecretExpiresAt: earlier }, now)).toEqual([
      'new',
    ]);
  });
});
