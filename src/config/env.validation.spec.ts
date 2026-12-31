import { validateEnv } from './env.validation.js';

describe('validateEnv', () => {
  it('applies defaults and requires the database password', () => {
    const env = validateEnv({ DATABASE_PASSWORD: 'secret' });
    expect(env.PORT).toBe(3000);
    expect(env.DATABASE_HOST).toBe('localhost');
    expect(env.DATABASE_PORT).toBe(5432);
  });

  it('throws when the database password is missing', () => {
    expect(() => validateEnv({})).toThrow('DATABASE_PASSWORD is required');
  });

  it('rejects invalid ports', () => {
    expect(() => validateEnv({ DATABASE_PASSWORD: 'x', PORT: 'abc' })).toThrow('PORT must be a valid port');
    expect(() => validateEnv({ DATABASE_PASSWORD: 'x', DATABASE_PORT: '70000' })).toThrow('DATABASE_PORT');
  });

  it('exposes delivery tuning with sensible defaults', () => {
    const env = validateEnv({ DATABASE_PASSWORD: 'secret' });
    expect(env.DELIVERY_POLL_INTERVAL_MS).toBe(2000);
    expect(env.DELIVERY_BASE_DELAY_MS).toBe(30000);
    expect(env.DELIVERY_MAX_ATTEMPTS).toBe(6);
    expect(env.DELIVERY_TIMEOUT_MS).toBe(10000);
  });

  it('rejects non-positive delivery settings', () => {
    expect(() => validateEnv({ DATABASE_PASSWORD: 'x', DELIVERY_MAX_ATTEMPTS: '0' })).toThrow('DELIVERY_MAX_ATTEMPTS');
  });

  it('keeps CORS closed unless origins are configured', () => {
    expect(validateEnv({ DATABASE_PASSWORD: 'x' }).CORS_ORIGINS).toEqual([]);
    expect(validateEnv({ DATABASE_PASSWORD: 'x', CORS_ORIGINS: '' }).CORS_ORIGINS).toEqual([]);
  });

  it('parses a comma separated list of origins', () => {
    const env = validateEnv({ DATABASE_PASSWORD: 'x', CORS_ORIGINS: 'http://localhost:3001, https://app.example.com,,' });
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:3001', 'https://app.example.com']);
  });
});

describe('validateEnv BLOCK_PRIVATE_URLS', () => {
  it('is off by default, so local development can target localhost', () => {
    expect(validateEnv({ DATABASE_PASSWORD: 'x' }).BLOCK_PRIVATE_URLS).toBe(false);
  });

  it('accepts true and false in a few spellings', () => {
    expect(validateEnv({ DATABASE_PASSWORD: 'x', BLOCK_PRIVATE_URLS: 'true' }).BLOCK_PRIVATE_URLS).toBe(true);
    expect(validateEnv({ DATABASE_PASSWORD: 'x', BLOCK_PRIVATE_URLS: '1' }).BLOCK_PRIVATE_URLS).toBe(true);
    expect(validateEnv({ DATABASE_PASSWORD: 'x', BLOCK_PRIVATE_URLS: 'FALSE' }).BLOCK_PRIVATE_URLS).toBe(false);
  });

  it('rejects anything else instead of guessing', () => {
    expect(() => validateEnv({ DATABASE_PASSWORD: 'x', BLOCK_PRIVATE_URLS: 'maybe' })).toThrow('BLOCK_PRIVATE_URLS');
  });
});

