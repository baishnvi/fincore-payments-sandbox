import type { LogLevel } from '../config/env.js';

/**
 * Structured logs: one JSON object per line, written to stdout/stderr so any
 * log collector can read them. No secrets, no request bodies, no SQL values.
 */

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export type LogFields = Readonly<Record<string, unknown>>;

export interface Logger {
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
  child(fields: LogFields): Logger;
}

export interface LoggerOptions {
  readonly level: LogLevel;
  readonly service: string;
}

export function createLogger(options: LoggerOptions): Logger {
  return buildLogger(options.level, { service: options.service });
}

function buildLogger(level: LogLevel, context: LogFields): Logger {
  const write = (entryLevel: LogLevel, message: string, fields: LogFields = {}): void => {
    if (LEVEL_ORDER[entryLevel] < LEVEL_ORDER[level]) return;

    const line = JSON.stringify({
      time: new Date().toISOString(),
      level: entryLevel,
      message,
      ...context,
      ...fields,
    });

    const stream =
      entryLevel === 'error' || entryLevel === 'warn' ? process.stderr : process.stdout;
    stream.write(`${line}\n`);
  };

  return {
    debug: (message, fields) => {
      write('debug', message, fields);
    },
    info: (message, fields) => {
      write('info', message, fields);
    },
    warn: (message, fields) => {
      write('warn', message, fields);
    },
    error: (message, fields) => {
      write('error', message, fields);
    },
    child: (fields) => buildLogger(level, { ...context, ...fields }),
  };
}
