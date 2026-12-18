import type { ApiEnv } from '../env';
import { JobProducer, type JobDispatcher } from './jobs';

export function createJobProducer(_env: ApiEnv, dispatch?: JobDispatcher): JobProducer {
  return new JobProducer({ dispatch });
}
