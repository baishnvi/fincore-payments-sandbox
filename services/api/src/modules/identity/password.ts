import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';

/**
 * Password hashing with scrypt.
 *
 * scrypt is memory-hard and built into Node, so no native dependency is needed.
 * Each password gets its own 16-byte salt, and the cost parameters are stored
 * with the hash so they can be raised later without invalidating old passwords.
 *
 * Stored format: scrypt$N$r$p$saltBase64$hashBase64
 */

const COST = 16_384;
const BLOCK_SIZE = 8;
const PARALLELISM = 1;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

// Bounds for parameters read from the database. A corrupted row must be treated
// as a failed password match, never as a request to run an unbounded scrypt.
const MAX_COST = 1_048_576;
const MAX_BLOCK_SIZE = 32;
const MAX_PARALLELISM = 16;
const MAX_KEY_LENGTH = 1_024;
const STORED_HASH_PATTERN = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/;

function scryptAsync(
  password: string | Buffer,
  salt: Buffer,
  keyLength: number,
  options: { N: number; r: number; p: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, options, (error, derived) => {
      if (error !== null) reject(error);
      else resolve(derived);
    });
  });
}

export const MINIMUM_PASSWORD_LENGTH = 12;

export function assertPasswordStrength(password: string): void {
  if (password.length < MINIMUM_PASSWORD_LENGTH) {
    throw new Error(`Password must be at least ${String(MINIMUM_PASSWORD_LENGTH)} characters`);
  }
}

export async function hashPassword(password: string): Promise<string> {
  assertPasswordStrength(password);

  const salt = randomBytes(SALT_LENGTH);
  const derived = await derive(password, salt, {
    cost: COST,
    blockSize: BLOCK_SIZE,
    parallelism: PARALLELISM,
    keyLength: KEY_LENGTH,
  });

  return [
    'scrypt',
    String(COST),
    String(BLOCK_SIZE),
    String(PARALLELISM),
    salt.toString('base64'),
    derived.toString('base64'),
  ].join('$');
}

/**
 * Constant-time verification. A malformed stored hash is treated as a failed
 * match rather than an exception, so a corrupted row cannot crash a login.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const match = STORED_HASH_PATTERN.exec(storedHash);
  if (match === null) return false;

  const [, cost = '', blockSize = '', parallelism = '', saltBase64 = '', hashBase64 = ''] = match;
  const expected = Buffer.from(hashBase64, 'base64');
  const salt = Buffer.from(saltBase64, 'base64');
  const parameters = readScryptParameters(cost, blockSize, parallelism, expected.length);
  if (!canDerive(parameters, salt.length)) return false;

  try {
    const derived = await derive(password, salt, parameters);
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    // The stored hash is data, not trusted configuration. A malformed row is a
    // failed match rather than a 500 on the login endpoint.
    return false;
  }
}

/**
 * A syntactically valid hash used when the email does not exist. Verifying
 * against it keeps the response time similar for known and unknown accounts.
 */
export const DUMMY_PASSWORD_HASH = [
  'scrypt',
  String(COST),
  String(BLOCK_SIZE),
  String(PARALLELISM),
  Buffer.alloc(SALT_LENGTH).toString('base64'),
  Buffer.alloc(KEY_LENGTH).toString('base64'),
].join('$');

interface ScryptParameters {
  readonly cost: number;
  readonly blockSize: number;
  readonly parallelism: number;
  readonly keyLength: number;
}

function readScryptParameters(
  cost: string,
  blockSize: string,
  parallelism: string,
  keyLength: number,
): ScryptParameters | null {
  const parsedCost = parseStoredInteger(cost);
  const parsedBlockSize = parseStoredInteger(blockSize);
  const parsedParallelism = parseStoredInteger(parallelism);

  if (parsedCost === null || parsedBlockSize === null || parsedParallelism === null) return null;
  if (!isValidCost(parsedCost) || !isValidBlockSize(parsedBlockSize)) return null;
  if (!isValidParallelism(parsedParallelism) || !isValidKeyLength(keyLength)) return null;

  return {
    cost: parsedCost,
    blockSize: parsedBlockSize,
    parallelism: parsedParallelism,
    keyLength,
  };
}

function isValidCost(value: number): boolean {
  return value >= 2 && value <= MAX_COST && isPowerOfTwo(value);
}

function isValidBlockSize(value: number): boolean {
  return value >= 1 && value <= MAX_BLOCK_SIZE;
}

function isValidParallelism(value: number): boolean {
  return value >= 1 && value <= MAX_PARALLELISM;
}

function isValidKeyLength(value: number): boolean {
  return value >= 1 && value <= MAX_KEY_LENGTH;
}

function canDerive(
  parameters: ScryptParameters | null,
  saltLength: number,
): parameters is ScryptParameters {
  return parameters !== null && saltLength > 0;
}

function parseStoredInteger(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
}

function isPowerOfTwo(value: number): boolean {
  return (value & (value - 1)) === 0;
}

async function derive(
  password: string,
  salt: Buffer,
  parameters: ScryptParameters,
): Promise<Buffer> {
  const result = await scryptAsync(password.normalize('NFKC'), salt, parameters.keyLength, {
    N: parameters.cost,
    r: parameters.blockSize,
    p: parameters.parallelism,
  });

  return result;
}
