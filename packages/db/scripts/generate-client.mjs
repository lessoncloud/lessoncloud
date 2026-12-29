// Runs after `npm install`. Generates the Prisma client only when something it is made from changed.
// On Windows a running dev server keeps the query engine file open, and `prisma generate` then fails
// with EPERM even when it would write the same file again.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const client = join(root, 'src/generated/client');
const stamp = join(client, '.generated-from');
const require = createRequire(import.meta.url);
const prismaPackage = require.resolve('prisma/package.json');
const { version } = require(prismaPackage);

const key = createHash('sha256')
  .update(readFileSync(join(root, 'prisma/schema.prisma'), 'utf8').replaceAll('\r\n', '\n'))
  .update(`${version} ${process.platform} ${process.arch}`)
  .digest('hex');

if (
  existsSync(join(client, 'index.js')) &&
  existsSync(stamp) &&
  readFileSync(stamp, 'utf8') === key
) {
  console.log('Prisma client is up to date.');
  process.exit(0);
}

const cli = join(dirname(prismaPackage), 'build/index.js');
const run = spawnSync(process.execPath, [cli, 'generate'], { cwd: root, encoding: 'utf8' });
process.stdout.write(run.stdout ?? '');
process.stderr.write(run.stderr ?? '');
if (run.status === 0) {
  writeFileSync(stamp, key);
} else if (/EPERM|EBUSY/.test(`${run.stdout}${run.stderr}`)) {
  console.error(
    '\nThe Prisma client could not be replaced because a running program has it open.\n' +
      'Stop the dev servers (Ctrl+C in each terminal running `npm run dev`), then run `npm install` again.\n',
  );
}
process.exit(run.status ?? 1);
