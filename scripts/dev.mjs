#!/usr/bin/env node
/** Start LessonCloud locally: the Next.js app on :3000. AI work runs on Leo, not here. */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// .env.local first, then .env: the first match wins in setting(), as in Next.js.
const envText = ['.env.local', '.env']
  .map((name) => path.join(rootDir, name))
  .filter((file) => fs.existsSync(file))
  .map((file) => fs.readFileSync(file, 'utf8'))
  .join('\n');

function setting(name, fallback = '') {
  return (
    process.env[name] ??
    envText.match(new RegExp(`^${name}=["']?([^\\s"']+)`, 'm'))?.[1] ??
    fallback
  );
}

function checkPort(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port: Number(port), host }, () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
    socket.setTimeout(800, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

const bin = (name) => path.join(rootDir, 'node_modules', '.bin', name);

if (!fs.existsSync(path.join(rootDir, 'src', 'generated', 'client', 'index.js'))) {
  const gen = spawnSync(bin('prisma'), ['generate'], { cwd: rootDir, stdio: 'inherit' });
  if (gen.status !== 0) process.exit(gen.status ?? 1);
}

// The database is cPanel MySQL behind the signed gateway; there is nothing to start locally.
for (const name of ['DB_GATEWAY_URL', 'DB_GATEWAY_ENV', 'DB_GATEWAY_SECRET']) {
  if (!setting(name)) {
    console.error(
      `[dev] ${name} is not set. Add the MySQL gateway settings to .env (see cpanel-api/README.md).`,
    );
    process.exit(1);
  }
}
if (setting('DB_GATEWAY_ENV') === 'prod')
  console.warn(
    '[dev] DB_GATEWAY_ENV=prod: local development is writing to the production database.',
  );

const children = [];
let stopping = false;
const childEnv = { ...process.env };

function launch(label, command, args) {
  const child = spawn(command, args, {
    cwd: rootDir,
    stdio: ['inherit', 'pipe', 'pipe'],
    env: childEnv,
  });
  children.push(child);
  for (const [stream, output] of [
    [child.stdout, process.stdout],
    [child.stderr, process.stderr],
  ]) {
    readline
      .createInterface({ input: stream })
      .on('line', (line) => output.write(`[${label}] ${line}\n`));
  }
  child.on('error', (error) => {
    console.error(`[${label}] ${error.message}`);
    cleanup(1);
  });
  child.on('exit', (code) => {
    if (!stopping) {
      console.error(`[${label}] exited (${code}).`);
      cleanup(code || 1);
    }
  });
}

function cleanup(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  setTimeout(() => {
    for (const child of children) child.kill('SIGKILL');
    process.exit(code);
  }, 1000);
}
process.on('SIGINT', () => cleanup());
process.on('SIGTERM', () => cleanup());

const webPort = Number(setting('WEB_PORT', '3000'));
if (await checkPort(webPort, 'localhost')) console.log(`[dev] Reusing web on :${webPort}.`);
else launch('web', bin('next'), ['dev', '--port', String(webPort)]);

console.log(`LessonCloud: http://localhost:${webPort}`);
