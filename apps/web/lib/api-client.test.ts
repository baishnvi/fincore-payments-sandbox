import { money } from '@fincore/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTransfer, listAccounts } from './api-client';

function jsonResponse(payload: object): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('api-client', () => {
  it('sends transfer amounts as decimal strings and parses BigInt money back', async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> =>
      Promise.resolve(
        jsonResponse({
          data: {
            id: 'txn-1',
            status: 'pending',
            fromAccountId: 'acct-1',
            toAccountId: 'acct-2',
            amount: '10.5000',
            currency: 'INR',
            createdAt: '2026-11-25T00:00:00Z',
          },
          requestId: 'req-server',
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await createTransfer({
      fromAccountId: 'acct-1',
      toAccountId: 'acct-2',
      amount: '10.5000',
      currency: 'INR',
      idempotencyKey: 'idem-test',
    });

    const rawBody = fetchMock.mock.calls[0]?.[1]?.body;
    if (typeof rawBody !== 'string') throw new Error('Expected a JSON request body');
    const body: unknown = JSON.parse(rawBody);
    expect(body).toEqual({
      fromAccountId: 'acct-1',
      toAccountId: 'acct-2',
      amount: '10.5000',
      currency: 'INR',
      idempotencyKey: 'idem-test',
    });
    expect(response.requestId).toBe('req-server');
    expect(response.data.amount.units).toBe(money('10.5000', 'INR').units);
  });

  it('reads account balances as exact Money', async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> =>
      Promise.resolve(
        jsonResponse({
          data: [
            {
              id: 'acct-1',
              name: 'Aarav Demo Wallet',
              maskedNumber: '•••• 1042',
              balance: '1250.5000',
              currency: 'INR',
              status: 'active',
            },
          ],
          requestId: 'req-accounts',
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await listAccounts();
    expect(response.data[0]?.balance.units).toBe(money('1250.5000', 'INR').units);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('turns network failures into typed errors', async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> =>
      Promise.reject(new Error('offline')),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(listAccounts()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });
});
