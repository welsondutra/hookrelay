import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { Env } from '../config/env.validation.js';
import { DeliveriesWorker } from './deliveries.worker.js';

function makeWorker() {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  // The claim query stays open until the test releases it, and then finds nothing to do.
  const transaction = vi.fn(async () => {
    await gate;
    return [];
  });
  const config = { get: () => 1000 } as unknown as ConfigService<Env, true>;
  const worker = new DeliveriesWorker({ transaction } as unknown as DataSource, config);
  return { worker, transaction, release: () => release() };
}

describe('DeliveriesWorker', () => {
  it('does not start a second batch while one is running', async () => {
    const { worker, transaction, release } = makeWorker();
    const first = worker.tick();
    await worker.tick();
    expect(transaction).toHaveBeenCalledTimes(1);
    release();
    await first;
  });

  it('waits for the running batch before shutting down', async () => {
    const { worker, release } = makeWorker();
    void worker.tick();
    let stopped = false;
    const shutdown = worker.beforeApplicationShutdown().then(() => {
      stopped = true;
    });

    await new Promise((resolve) => setImmediate(resolve));
    expect(stopped).toBe(false);

    release();
    await shutdown;
    expect(stopped).toBe(true);
  });
});
