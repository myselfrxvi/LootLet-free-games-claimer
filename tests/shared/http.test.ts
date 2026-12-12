import { describe, expect, it } from 'vitest';
import { fetchWithTimeout } from '../../src/shared/http';

describe('fetchWithTimeout', () => {
  it('passes through response when request resolves before timeout', async () => {
    const res = await fetchWithTimeout(
      async () => new Response('ok', { status: 200 }),
      'https://example.com',
      {},
      1000,
    );
    expect(res.status).toBe(200);
  });

  it('aborts request when timeout elapses', async () => {
    const slowFetch: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });

    await expect(fetchWithTimeout(slowFetch, 'https://example.com', {}, 15)).rejects.toThrow(
      /Aborted/i,
    );
  });
});
