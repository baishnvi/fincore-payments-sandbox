#!/usr/bin/env node
/**
 * One-time, cross-platform setup for FinCore.
 *
 * Run with `pnpm setup`. It is safe to run again: it never overwrites an
 * existing .env and every database command is idempotent.
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createConnection } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const IS_WINDOWS = process.platform === 'win32';
const PYTHON = process.env.PYTHON ?? (IS_WINDOWS ? 'python' : 'python3');
const VENV_PYTHON = IS_WINDOWS
  ? join(ROOT, 'services', 'analytics', '.venv', 'Scripts', 'python.exe')
  : join(ROOT, 'services', 'analytics', '.venv', 'bin', 'python');

/** cmd.exe needs explicit quoting because this workspace lives in a path with spaces. */
function windowsQuote(value) {
  const text = String(value);
  if (/^[\w./^:{}=+-]+$/.test(text)) return text;
  return `"${text.replace(/"/g, '')}"`;
}

function run(command, args = [], options = {}) {
  const { quiet = false, env = {} } = options;
  const label = [command, ...args].join(' ');
  if (!quiet) console.log(`\n> ${label}`);

  const common = {
    cwd: ROOT,
    stdio: quiet ? 'ignore' : 'inherit',
    env: { ...process.env, ...env },
    windowsHide: true,
  };

  // On Windows, quoting must be done by us: Node joins shell arguments with
  // spaces, which would break the workspace path ("baishnviProject 3").
  const result = IS_WINDOWS
    ? spawnSync(
        [command, ...args].map(windowsQuote).join(' '),
        { ...common, shell: true },
      )
    : spawnSync(command, args, { ...common, shell: false });

  if (result.error) {
    throw new Error(`Could not start ${command}: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`Command failed (exit ${String(result.status)}): ${label}`);
  }
}

function waitForPort(port, host = '127.0.0.1', timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  console.log(`Waiting for ${host}:${port} …`);

  return new Promise((resolveReady, rejectReady) => {
    const attempt = () => {
      const socket = createConnection({ host, port });
      let settled = false;

      const finish = (error) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        if (error === undefined) {
          console.log(`  ${host}:${port} is ready`);
          resolveReady();
        } else if (Date.now() < deadline) {
          setTimeout(attempt, 1_000);
        } else {
          rejectReady(new Error(`${host}:${port} did not become ready in ${String(timeoutMs)} ms`));
        }
      };

      socket.setTimeout(3_000);
      socket.once('connect', () => finish(undefined));
      socket.once('error', (error) => finish(error));
      socket.once('timeout', () => finish(new Error('connection timed out')));
    };

    attempt();
  });
}

function ensureEnvFile() {
  if (existsSync(join(ROOT, '.env'))) {
    console.log('.env already exists; keeping your local secrets.');
    return;
  }
  console.log('\nCreating .env with fresh local secrets …');
  run(PYTHON, [join('scripts', 'generate-env.py')]);
}

function ensureNodeDependencies() {
  console.log('\nInstalling workspace dependencies …');
  run('pnpm', ['install']);
}

function ensurePythonDependencies() {
  if (!existsSync(VENV_PYTHON)) {
    console.log(`\nCreating the analytics virtualenv with ${PYTHON} …`);
    run(PYTHON, ['-m', 'venv', join('services', 'analytics', '.venv')]);
  } else {
    console.log('\nAnalytics virtualenv already exists.');
  }
  run(VENV_PYTHON, [
    '-m',
    'pip',
    'install',
    '--disable-pip-version-check',
    '-q',
    '-e',
    'services/analytics[dev]',
  ]);
}

async function ensureDatabases() {
  console.log('\nStarting PostgreSQL and Redis with Docker Compose …');
  run('docker', ['compose', 'version'], { quiet: true });
  run('docker', ['compose', 'up', '-d', 'postgres', 'redis']);
  await waitForPort(5433);
  await waitForPort(6380);

  console.log('\nApplying migrations and loading synthetic demo data …');
  run('pnpm', ['db:migrate']);
  run('pnpm', ['db:seed']);
}

async function main() {
  console.log('FinCore setup');
  console.log('=============');
  ensureEnvFile();
  ensureNodeDependencies();
  ensurePythonDependencies();
  await ensureDatabases();

  console.log(`
Setup complete.

Start the whole application with:

  pnpm start

Then open http://127.0.0.1:3100 and sign in with customer@fincore.test / DemoPass!234.
`);
}

try {
  await main();
} catch (error) {
  console.error(`\nSetup failed: ${error instanceof Error ? error.message : String(error)}`);
  console.error('Check the messages above, fix the first failure, then run `pnpm setup` again.');
  process.exitCode = 1;
}
