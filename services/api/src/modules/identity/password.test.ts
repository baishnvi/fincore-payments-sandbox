import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password.js';

const SALT = Buffer.alloc(16, 1).toString('base64');
const HASH = Buffer.alloc(64, 2).toString('base64');

function storedHash(cost: string, blockSize: string, parallelism: string): string {
  return ['scrypt', cost, blockSize, parallelism, SALT, HASH].join('$');
}

describe('identity · password hashing', () => {
  it('verifies a freshly hashed password and rejects a different one', async () => {
    const hash = await hashPassword('DemoPass!234');

    expect(await verifyPassword('DemoPass!234', hash)).toBe(true);
    expect(await verifyPassword('WrongPass!234', hash)).toBe(false);
  });

  it.each([
    'not-a-hash',
    storedHash('abc', '8', '1'),
    storedHash('1', '8', '1'),
    storedHash('16384', '0', '1'),
    storedHash('16384', '8', 'none'),
  ])('treats a malformed stored hash as a failed match: %s', async (hash) => {
    expect(await verifyPassword('DemoPass!234', hash)).toBe(false);
  });
});
