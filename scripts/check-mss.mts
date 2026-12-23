import { loadRootEnv } from '@lessoncloud/db/env';
import { MssClient, MssError, mssConfig } from '../apps/web/server/api/lib/mss';

loadRootEnv({ override: false });
function configuredClient() {
  try {
    const config = mssConfig(process.env);
    if (config) return new MssClient(config);
    console.error('MSS disabled or missing MSS_BASE_URL and MSS_HMAC_SECRET');
  } catch (error) {
    console.error((error as Error).message);
  }
  process.exit(1);
}
const client = configuredClient();
let step = 'GET /readyz';
try {
  const ready = await client.ready();
  console.log(step, ready);
  if (ready < 200 || ready >= 300) process.exit(1);
  step = 'GET /v1/models?limit=1';
  const status = await client.checkModels();
  console.log(step, status);
  if (status !== 200) process.exitCode = 1;
} catch (error) {
  console.error(step, error instanceof MssError ? error.status : 'connection failed');
  if (error instanceof MssError && error.status === 401)
    console.error('Check MSS signing secret, Access credentials and clock synchronization.');
  process.exitCode = 1;
}
