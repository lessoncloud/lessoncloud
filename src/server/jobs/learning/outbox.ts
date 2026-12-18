import { dispatchHarnessOutbox } from '@/lib/db';
import type { WorkerProducer } from '../lib/producer';
import type { JobLogger as Logger } from '../lib/logger';

export { dispatchHarnessOutbox };

export function startHarnessOutbox(producer: WorkerProducer, logger: Logger) {
  if (process.env.LEARNING_HARNESS_VERSION !== '2') return async () => {};
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await dispatchHarnessOutbox(producer);
    } catch (error) {
      logger.error({ err: error }, 'Harness outbox delivery failed');
    } finally {
      busy = false;
    }
  };
  let inFlight: Promise<void> | undefined;
  const timer = setInterval(() => {
    if (!busy) inFlight = tick();
  }, 2000);
  timer.unref();
  inFlight = tick();
  return async () => {
    clearInterval(timer);
    await inFlight;
  };
}
