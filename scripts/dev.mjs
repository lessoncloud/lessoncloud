/**
 * `npm run dev`: runs the web app and the admin portal together, joined to each other.
 *
 * WEB_PORT and ADMIN_PORT change the ports (3000 and 3001). Ctrl+C stops both.
 * The web app compiles with Turbopack (pages open in about a second instead of up to 40 on first
 * visit); WEB_WEBPACK=1 goes back to webpack if Turbopack ever misbehaves.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const windows = process.platform === 'win32';
const apps = [
  {
    name: 'web',
    dir: 'apps/web',
    port: Number(process.env.WEB_PORT || 3000),
    colour: 36,
    turbopack: process.env.WEB_WEBPACK !== '1',
  },
  { name: 'admin', dir: 'apps/admin-app', port: Number(process.env.ADMIN_PORT || 3001), colour: 35 },
];

const answers = (port, host) =>
  new Promise((done) => {
    const socket = connect({ port, host });
    const end = (value) => (socket.destroy(), done(value));
    socket.setTimeout(1000, () => end(false));
    socket.once('connect', () => end(true)).once('error', () => end(false));
  });
for (const { name, port } of apps)
  if ((await answers(port, '127.0.0.1')) || (await answers(port, '::1'))) {
    console.error(`Port ${port} (${name}) is already in use. Stop the server running there, then try again.`);
    process.exit(1);
  }

// The web app links to the portal at this address, and the portal only accepts changes from it.
// It is always this computer in development, whatever the environment file says.
const local = `http://localhost:${apps[1].port}`;
const env = {
  ...process.env,
  ADMIN_APP_ORIGIN: local,
  ...(process.stdout.isTTY && { FORCE_COLOR: '1' }),
};

const next = require.resolve('next/dist/bin/next');
let stopping = false;
const children = apps.map(({ name, dir, port, colour, turbopack }) => {
  const args = [next, 'dev', ...(turbopack ? ['--turbopack'] : []), '-p', String(port)];
  const child = spawn(process.execPath, args, {
    cwd: resolve(root, dir),
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const label = process.stdout.isTTY ? `\x1b[${colour}m${name.padEnd(5)}\x1b[0m` : name.padEnd(5);
  for (const stream of [child.stdout, child.stderr])
    createInterface({ input: stream }).on('line', (line) => line.trim() && console.log(`${label} ${line}`));
  child.on('exit', (code) => {
    if (!stopping) console.error(`${label} stopped (code ${code}); stopping the other app too.`);
    stop(code || 1);
  });
  return child;
});

function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode !== null) continue;
    // Next.js runs its server in a child process, which Windows would leave behind.
    if (windows) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
  process.exitCode = code;
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop(0));

console.log(`Web app       http://localhost:${apps[0].port}\nAdmin portal  ${local}\n`);
