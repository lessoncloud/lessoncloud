#!/usr/bin/env node
/** Start LessonCloud: unified Next.js (:3000) + local Inngest dev server (:8288). */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(rootDir, '.env');
const envText = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';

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

function localDatabaseTarget() {
  const rawUrl = setting('DATABASE_URL');
  if (!rawUrl) {
    return { isLocal: true, host: '127.0.0.1', port: Number(setting('POSTGRES_PORT', '5432')) };
  }
  try {
    const parsed = new URL(rawUrl);
    const isLocal = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
    return {
      isLocal,
      host: parsed.hostname,
      port: Number(parsed.port || setting('POSTGRES_PORT', '5432')),
    };
  } catch {
    return { isLocal: true, host: '127.0.0.1', port: Number(setting('POSTGRES_PORT', '5432')) };
  }
}

const bin = (name) => path.join(rootDir, 'node_modules', '.bin', name);

if (!fs.existsSync(path.join(rootDir, 'src', 'generated', 'client', 'index.js'))) {
  const gen = spawnSync(bin('prisma'), ['generate'], { cwd: rootDir, stdio: 'inherit' });
  if (gen.status !== 0) process.exit(gen.status ?? 1);
}

const dbTarget = localDatabaseTarget();
if (dbTarget.isLocal && !(await checkPort(dbTarget.port, '127.0.0.1'))) {
  const dockerCheck = spawnSync('docker', ['info'], { stdio: 'ignore' });
  if (dockerCheck.status !== 0) {
    console.error(
      `[dev] Local PostgreSQL is not running on 127.0.0.1:${dbTarget.port} and Docker Desktop is stopped.\n` +
        '      Either start Docker Desktop (then re-run), start PostgreSQL locally, or set DATABASE_URL in .env to your remote Supabase/Neon PostgreSQL.',
    );
    process.exit(1);
  }
  const up = spawnSync('bash', ['scripts/dev-up.sh'], {
    cwd: rootDir,
    stdio: 'inherit',
    env: process.env,
  });
  if (up.status !== 0) {
    console.error('[dev] Could not start local PostgreSQL via Docker. Check `pnpm dev:up` logs.');
    process.exit(1);
  }
}

const endpoint = setting('S3_ENDPOINT');
if (endpoint && fs.existsSync(path.join(rootDir, '.env.storage.local'))) {
  try {
    const url = new URL(endpoint);
    if (
      ['localhost', '127.0.0.1'].includes(url.hostname) &&
      url.port === '9000' &&
      !(await checkPort(9000))
    ) {
      const storage = spawnSync(
        'docker',
        ['compose', '-f', 'docker-compose.storage.yml', 'up', '-d', '--wait', '--wait-timeout', '60'],
        { cwd: rootDir, stdio: 'inherit', env: process.env },
      );
      if (storage.status !== 0) {
        console.warn('[dev] Private object storage (MinIO) did not start; using local staging fallback.');
      }
    }
  } catch {
    // Ignore invalid optional S3_ENDPOINT here; runtime env validation reports cleanly.
  }
}

const children = [];
let stopping = false;
const childEnv = {
  ...process.env,
  INNGEST_DEV: setting('INNGEST_DEV', '1'),
  INNGEST_BASE_URL: setting('INNGEST_BASE_URL', 'http://127.0.0.1:8288'),
};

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
if (childEnv.INNGEST_DEV !== '0' && !(await checkPort(8288))) {
  launch('inngest', bin('inngest'), [
    'dev',
    '--host',
    '127.0.0.1',
    '--no-discovery',
    '--persist',
    '-u',
    `http://127.0.0.1:${webPort}/api/inngest`,
  ]);
}
if (await checkPort(webPort, 'localhost')) console.log(`[dev] Reusing web on :${webPort}.`);
else launch('web', bin('next'), ['dev', '--port', String(webPort)]);

console.log(`LessonCloud (Next.js + Inngest): http://localhost:${webPort}`);
