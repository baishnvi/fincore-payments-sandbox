/** Correlates a browser action with a server log line; never used for money. */
export function createRequestId(prefix: string): string {
  const cryptoObject = maybeCrypto();
  if (cryptoObject !== undefined && typeof cryptoObject.randomUUID === 'function') {
    return `${prefix}-${cryptoObject.randomUUID()}`;
  }

  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function maybeCrypto(): Crypto | undefined {
  return globalThis.crypto;
}
