import type { WorkerLogLevel } from './config.js';

export interface WorkerLogger {
  info(message: string, fields?: object): void;
  warn(message: string, fields?: object): void;
  error(message: string, fields?: object): void;
}

const ORDER: Record<WorkerLogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export function createWorkerLogger(level: WorkerLogLevel): WorkerLogger {
  const write = (entryLevel: WorkerLogLevel, message: string, fields: object = {}): void => {
    if (ORDER[entryLevel] < ORDER[level]) return;
    const line = JSON.stringify({
      time: new Date().toISOString(),
      level: entryLevel,
      service: 'worker',
      message,
      ...fields,
    });
    const stream =
      entryLevel === 'error' || entryLevel === 'warn' ? process.stderr : process.stdout;
    stream.write(`${line}\n`);
  };

  return {
    info: (message, fields) => {
      write('info', message, fields);
    },
    warn: (message, fields) => {
      write('warn', message, fields);
    },
    error: (message, fields) => {
      write('error', message, fields);
    },
  };
}

/** Silent logger for unit tests that do not care about output. */
export const silentLogger: WorkerLogger = {
  info: () => {
    // No output in tests.
  },
  warn: () => {
    // No output in tests.
  },
  error: () => {
    // No output in tests.
  },
};
