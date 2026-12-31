export interface Env {
  PORT: number;
  DATABASE_HOST: string;
  DATABASE_PORT: number;
  DATABASE_USER: string;
  DATABASE_PASSWORD: string;
  DATABASE_NAME: string;
  DELIVERY_POLL_INTERVAL_MS: number;
  DELIVERY_BASE_DELAY_MS: number;
  DELIVERY_MAX_ATTEMPTS: number;
  DELIVERY_TIMEOUT_MS: number;
  CORS_ORIGINS: string[];
  /** Refuse endpoint URLs that point at localhost or a private network. */
  BLOCK_PRIVATE_URLS: boolean;
}

function readPort(value: unknown, name: string, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} must be a valid port number, received ${JSON.stringify(value)}`);
  }
  return port;
}

function readPositiveInt(value: unknown, name: string, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer, received ${JSON.stringify(value)}`);
  }
  return parsed;
}

function readBoolean(value: unknown, name: string, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  const text = typeof value === 'string' ? value.toLowerCase() : '';
  if (['true', '1', 'yes'].includes(text)) return true;
  if (['false', '0', 'no'].includes(text)) return false;
  throw new Error(`${name} must be true or false, received ${JSON.stringify(value)}`);
}

function readString(value: unknown, name: string, fallback?: string): string {
  if (typeof value === 'string' && value.length > 0) return value;
  if (fallback !== undefined) return fallback;
  throw new Error(`${name} is required`);
}

/** Comma separated list, blank entries are dropped. */
function readList(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function validateEnv(config: Record<string, unknown>): Env {
  return {
    PORT: readPort(config.PORT, 'PORT', 3000),
    DATABASE_HOST: readString(config.DATABASE_HOST, 'DATABASE_HOST', 'localhost'),
    DATABASE_PORT: readPort(config.DATABASE_PORT, 'DATABASE_PORT', 5432),
    DATABASE_USER: readString(config.DATABASE_USER, 'DATABASE_USER', 'hookrelay'),
    DATABASE_PASSWORD: readString(config.DATABASE_PASSWORD, 'DATABASE_PASSWORD'),
    DATABASE_NAME: readString(config.DATABASE_NAME, 'DATABASE_NAME', 'hookrelay'),
    DELIVERY_POLL_INTERVAL_MS: readPositiveInt(config.DELIVERY_POLL_INTERVAL_MS, 'DELIVERY_POLL_INTERVAL_MS', 2000),
    DELIVERY_BASE_DELAY_MS: readPositiveInt(config.DELIVERY_BASE_DELAY_MS, 'DELIVERY_BASE_DELAY_MS', 30000),
    DELIVERY_MAX_ATTEMPTS: readPositiveInt(config.DELIVERY_MAX_ATTEMPTS, 'DELIVERY_MAX_ATTEMPTS', 6),
    DELIVERY_TIMEOUT_MS: readPositiveInt(config.DELIVERY_TIMEOUT_MS, 'DELIVERY_TIMEOUT_MS', 10000),
    CORS_ORIGINS: readList(config.CORS_ORIGINS),
    BLOCK_PRIVATE_URLS: readBoolean(config.BLOCK_PRIVATE_URLS, 'BLOCK_PRIVATE_URLS', false),
  };
}
