#!/usr/bin/env node
/**
 * Start the complete FinCore stack with one command on Windows, macOS or Linux.
 *
 * Run `pnpm start`. PostgreSQL and Redis come from Docker Compose; the API,
 * analytics service, Next.js front end and outbox worker run as local child
 * processes. Press Ctrl+C to stop everything.
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const IS_WINDOWS = process.platform === 'win32';
const PYTHON = process.env.PYTHON ?? (IS_WINDOWS ? 'python' : 'python3');
const VENV_PYTHON = IS_WINDOWS
  ? join(ROOT, 'services', 'analytics', '.venv', 'Scripts', 'python.exe')
  : join(ROOT, 'services', 'analytics', '.venv', 'bin', 'python');

const envFile = join(ROOT, '.env');
if (!existsSync(envFile)) {
  console.error('.env is missing. Run `pnpm setup` first.');
  process.exit(1);
}

const dotenv = readDotEnv(envFile);
const apiPort = positiveInteger(dotenv.PORT, 4100);
const webPort = positiveInteger(dotenv.WEB_PORT, 3100);
const analyticsPort = positiveInteger(dotenv.ANALYTICS_PORT, 8100);
const apiBaseUrl = `http://127.0.0.1:${String(apiPort)}`;
const webBaseUrl = `http://127.0.0.1:${String(webPort)}`;
const analyticsBaseUrl = `http://127.0.0.1:${String(analyticsPort)}`;

const children = [];
let shuttingDown = false;
let ready = false;
let failStartup = () => undefined;

const startupFailure = new Promise((_, reject) => {
  failStartup = reject;
});

function windowsQuote(value) {
  const text = String(value);
  if (/^[\w./^:{}=+-]+$/.test(text)) return text;
  return `"${text.replace(/"/g, '')}"`;
}

function positiveInteger(raw, fallback) {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function readDotEnv(path) {
  const values = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const separator = trimmed.indexOf('=');
    if (separator <= 0) continue;
    const key = trimmed.slice(0, separator).trim();
    const value = trimmed
      .slice(separator + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    values[key] = value;
  }
  return values;
}

function runOnce(command, args = [], env = {}) {
  const label = [command, ...args].join(' ');
  console.log(`\n> ${label}`);
  const common = {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, ...env },
    windowsHide: true,
  };
  const result = IS_WINDOWS
    ? spawnSync([command, ...args].map(windowsQuote).join(' '), { ...common, shell: true })
    : spawnSync(command, args, { ...common, shell: false });

  if (result.error) throw new Error(`Could not start ${command}: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`Command failed (exit ${String(result.status)}): ${label}`);
}

function startProcess(name, command, args, env = {}) {
  console.log(`> ${[command, ...args].join(' ')}  [${name}]`);

  const common = {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, ...env },
    windowsHide: true,
  };
  const child = IS_WINDOWS
    ? spawn([command, ...args].map(windowsQuote).join(' '), { ...common, shell: true })
    : spawn(command, args, { ...common, shell: false, detached: true });

  children.push(child);
  child.once('error', (error) => {
    reportFailure(`${name} could not start: ${error.message}`);
  });
  child.once('exit', (code, signal) => {
    if (shuttingDown) return;
    if (name === 'worker' && code === 0) {
      console.log('[worker] finished one outbox cycle');
      return;
    }
    reportFailure(`${name} exited unexpectedly (code ${String(code)}, signal ${String(signal)})`);
  });
  return child;
}

function reportFailure(message) {
  console.error(`\n${message}`);
  if (!ready) failStartup(new Error(message));
  void stopAll();
}

function waitForPort(port, host = '127.0.0.1', timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolveReady, rejectReady) => {
    const attempt = () => {
      const socket = createConnection({ host, port });
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        if (error === undefined) resolveReady();
        else if (Date.now() < deadline) setTimeout(attempt, 1_000);
        else rejectReady(new Error(`${host}:${port} did not open in ${String(timeoutMs)} ms`));
      };
      socket.setTimeout(3_000);
      socket.once('connect', () => finish(undefined));
      socket.once('error', finish);
      socket.once('timeout', () => finish(new Error('timed out')));
    };
    attempt();
  });
}

async function waitForHttp(url, predicate, label, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'no response yet';
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3_000) });
      const body = await response.text();
      if (response.ok && predicate(body)) {
        console.log(`  ${label} is ready`);
        return;
      }
      lastError = `HTTP ${String(response.status)}: ${body.slice(0, 160)}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 1_000));
  }
  throw new Error(`${label} did not become ready: ${lastError}`);
}

async function stopAll() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\nStopping FinCore …');

  for (const child of children) {
    if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) continue;
    if (IS_WINDOWS) {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
    } else {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        child.kill('SIGTERM');
      }
    }
  }
}

async function main() {
  console.log('FinCore development stack');
  console.log('==========================');

  runOnce('docker', ['compose', 'version'], {});
  runOnce('docker', ['compose', 'up', '-d', 'postgres', 'redis']);
  await waitForPort(5433);
  await waitForPort(6380);

  // Both commands are idempotent, so this also repairs a partially seeded DB.
  runOnce('pnpm', ['db:migrate']);
  runOnce('pnpm', ['db:seed']);

  const webEnv = {
    NEXT_PUBLIC_API_BASE_URL: dotenv.NEXT_PUBLIC_API_BASE_URL ?? apiBaseUrl,
    NEXT_PUBLIC_ANALYTICS_BASE_URL: dotenv.NEXT_PUBLIC_ANALYTICS_BASE_URL ?? analyticsBaseUrl,
  };

  startProcess('api', 'pnpm', ['--filter', '@fincore/api', 'exec', 'tsx', 'src/server.ts']);
  startProcess('analytics', PYTHON, [
    join('scripts', 'run-python.py'),
    '-m',
    'uvicorn',
    'fincore_analytics.app:app',
    '--host',
    '127.0.0.1',
    '--port',
    String(analyticsPort),
  ]);
  startProcess('web', 'pnpm', ['--filter', '@fincore/web', 'exec', 'next', 'dev', '-p', String(webPort)], webEnv);
  startProcess('worker', 'pnpm', ['dev:worker']);

  console.log('\nWaiting for services …');
  await Promise.race([
    Promise.all([
      waitForHttp(`${apiBaseUrl}/health`, (body) => body.includes('"ok"'), 'API health'),
      waitForHttp(`${apiBaseUrl}/ready`, (body) => body.includes('"ready"'), 'API readiness'),
      waitForHttp(`${analyticsBaseUrl}/health`, () => true, 'analytics health'),
      waitForHttp(webBaseUrl, () => true, 'web'),
    ]),
    startupFailure,
  ]);

  ready = true;
  console.log(`
All services are running:

  Web        ${webBaseUrl}
  API        ${apiBaseUrl}
  Analytics  ${analyticsBaseUrl}

Sign in with customer@fincore.test / DemoPass!234. Press Ctrl+C to stop.
`);

  await new Promise((resolveExit) => {
    process.once('SIGINT', resolveExit);
    process.once('SIGTERM', resolveExit);
  });
  await stopAll();
}

try {
  await main();
} catch (error) {
  console.error(`\nStartup failed: ${error instanceof Error ? error.message : String(error)}`);
  console.error('Check the messages above, fix the first failure, then run `pnpm start` again.');
  await stopAll();
  process.exitCode = 1;
}
