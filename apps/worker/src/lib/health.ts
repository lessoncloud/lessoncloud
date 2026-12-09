import { createServer } from 'node:http';

/** Container-local readiness, including dependency and queue-consumer state. */
export function startWorkerHealth(
  check: () => Promise<void>,
  port = Number(process.env.WORKER_HEALTH_PORT ?? 4031),
) {
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error('Invalid worker health port');
  const server = createServer(async (request, response) => {
    if (request.url !== '/health') {
      response.writeHead(404).end();
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ready = false;
    try {
      await Promise.race([
        check(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('readiness timeout')), 2000);
        }),
      ]);
      ready = true;
    } catch {
      // Diagnostics stay in service logs; never return dependency credentials.
    } finally {
      clearTimeout(timer);
    }
    response.writeHead(ready ? 200 : 503, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ status: ready ? 'ok' : 'degraded' }));
  });
  // Cloud readiness checks arrive over the private service network. Local
  // development keeps the probe loopback-only unless explicitly configured.
  const host = process.env.WORKER_HEALTH_HOST === '0.0.0.0' ? '0.0.0.0' : '127.0.0.1';
  server.listen(port, host);
  return server;
}
