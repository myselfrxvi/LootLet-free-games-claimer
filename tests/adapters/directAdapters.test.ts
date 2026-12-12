import { describe, expect, it } from 'vitest';
import { steamAdapter } from '../../src/adapters/steamAdapter';
import { gogAdapter, redeemGogKey } from '../../src/adapters/gogAdapter';
import { primeAdapter } from '../../src/adapters/primeAdapter';
import type { CookieReader, CookieValue, FreeGameItem } from '../../src/shared/types';

function makeCookieReader(map: Record<string, CookieValue[]>): CookieReader {
  return async ({ url, domain, name }) => {
    const key = url || domain || '';
    const found = Object.entries(map).find(([k]) => key.includes(k))?.[1] ?? [];
    return name ? found.filter((c) => c.name === name) : found;
  };
}

function makeItem(overrides: Partial<FreeGameItem> = {}): FreeGameItem {
  return {
    id: 'steam:440120',
    store: 'steam',
    title: 'Test Game',
    url: 'https://store.steampowered.com/app/440120/',
    claimUrl: 'https://store.steampowered.com/app/440120/',
    imageUrl: '',
    kind: 'giveaway',
    isDlc: false,
    endsAt: null,
    worth: '$9.99',
    status: 'unclaimed',
    ...overrides,
  };
}

describe('direct-capable store adapters', () => {
  describe('steamAdapter', () => {
    it('returns needs_action when Steam session cookies are missing', async () => {
      const result = await steamAdapter.claimDirect(makeItem({ subIds: ['99001'] }), {
        cookieReader: makeCookieReader({}),
        fetchFn: async () => new Response('ok'),
      });

      expect(result.status).toBe('needs_action');
      expect(result.actionReason).toMatch(/sign in/i);
    });

    it('resolves subId from store page HTML and claims via addfreelicense', async () => {
      const calls: Array<{ url: string; body?: string }> = [];
      const result = await steamAdapter.claimDirect(makeItem(), {
        cookieReader: makeCookieReader({
          'store.steampowered.com': [
            { name: 'steamLoginSecure', value: 'token-123' },
            { name: 'sessionid', value: 'sess-abc' },
          ],
        }),
        fetchFn: async (input, init) => {
          const url = typeof input === 'string' ? input : input.toString();
          calls.push({ url, body: typeof init?.body === 'string' ? init.body : undefined });
          if (url.includes('/app/440120/')) {
            return new Response('<a onclick="AddFreeLicense( 555666, \'Free Game\' )">Add</a>', {
              status: 200,
            });
          }
          if (url.includes('/checkout/addfreelicense')) {
            return new Response('<div class="add_free_content_success">Success!</div>', {
              status: 200,
            });
          }
          return new Response('', { status: 404 });
        },
      });

      expect(result.status).toBe('claimed');
      const postCall = calls.find((c) => c.url.includes('/checkout/addfreelicense'));
      expect(postCall?.body).toContain('subid=555666');
      expect(postCall?.body).toContain('sessionid=sess-abc');
    });

    it('returns skipped when DLC requires unowned base game (HTML or Steam JSON purchaseresultdetail 24)', async () => {
      const htmlResult = await steamAdapter.claimDirect(
        makeItem({ isDlc: true, subIds: ['888111'] }),
        {
          cookieReader: makeCookieReader({
            'store.steampowered.com': [
              { name: 'steamLoginSecure', value: 'token-123' },
              { name: 'sessionid', value: 'sess-abc' },
            ],
          }),
          fetchFn: async () =>
            new Response('There was a problem: requires ownership of another product.', {
              status: 200,
            }),
        },
      );

      expect(htmlResult.status).toBe('skipped');
      expect(htmlResult.actionReason).toBe('Requires base game');

      const jsonResult = await steamAdapter.claimDirect(
        makeItem({ isDlc: true, subIds: ['888112'] }),
        {
          cookieReader: makeCookieReader({
            'store.steampowered.com': [
              { name: 'steamLoginSecure', value: 'token-123' },
              { name: 'sessionid', value: 'sess-abc' },
            ],
          }),
          fetchFn: async () =>
            new Response(JSON.stringify({ success: 2, purchaseresultdetail: 24 }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
        },
      );

      expect(jsonResult.status).toBe('skipped');
      expect(jsonResult.actionReason).toBe('Requires base game');

      const rateLimited = await steamAdapter.claimDirect(
        makeItem({ subIds: ['888113'] }),
        {
          cookieReader: makeCookieReader({
            'store.steampowered.com': [
              { name: 'steamLoginSecure', value: 'token-123' },
              { name: 'sessionid', value: 'sess-abc' },
            ],
          }),
          fetchFn: async () =>
            new Response(JSON.stringify({ success: 2, purchaseresultdetail: 53 }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
        },
      );

      expect(rateLimited.status).toBe('failed');
    });

    it('falls back to Steam appdetails API when store HTML is age-gated', async () => {
      const calls: string[] = [];
      const result = await steamAdapter.claimDirect(makeItem({ id: 'steam:271590', url: 'https://store.steampowered.com/app/271590/' }), {
        cookieReader: makeCookieReader({
          'store.steampowered.com': [
            { name: 'steamLoginSecure', value: 'token-123' },
            { name: 'sessionid', value: 'sess-abc' },
          ],
        }),
        fetchFn: async (input) => {
          const url = typeof input === 'string' ? input : input.toString();
          calls.push(url);
          if (url.includes('/app/271590/')) {
            return new Response('<html>Please enter your birth date (agecheck)</html>', { status: 200 });
          }
          if (url.includes('/api/appdetails?appids=271590')) {
            return new Response(
              JSON.stringify({
                '271590': {
                  success: true,
                  data: { is_free: true, packages: [778899] },
                },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            );
          }
          if (url.includes('/checkout/addfreelicense')) {
            return new Response(JSON.stringify({ success: 1, purchaseresultdetail: 0 }), { status: 200 });
          }
          return new Response('', { status: 404 });
        },
      });

      expect(result.status).toBe('claimed');
      expect(calls.some((u) => u.includes('/api/appdetails?appids=271590'))).toBe(true);
    });

    it('resolves subId from GamerPower redirect URL, addToCart(), or package_groups subs', async () => {
      const gpSteamDlc = makeItem({
        id: 'steam:gp-999',
        isDlc: true,
        url: 'https://www.gamerpower.com/open/godzilla-dlc',
        claimUrl: 'https://www.gamerpower.com/open/godzilla-dlc',
      });

      const result = await steamAdapter.claimDirect(gpSteamDlc, {
        cookieReader: makeCookieReader({
          'store.steampowered.com': [
            { name: 'steamLoginSecure', value: 'token-123' },
            { name: 'sessionid', value: 'sess-abc' },
          ],
        }),
        fetchFn: async (input) => {
          const url = typeof input === 'string' ? input : input.toString();
          if (url.includes('gamerpower.com/open/godzilla-dlc')) {
            const resp = new Response(
              '<html><a href="javascript:addToCart(1043045)">Add</a></html>',
              { status: 200 },
            );
            Object.defineProperty(resp, 'url', {
              value: 'https://store.steampowered.com/app/2841140/DAVE_THE_DIVER_Godzilla/',
            });
            return resp;
          }
          if (url.includes('/checkout/addfreelicense')) {
            return new Response(JSON.stringify({ success: 1, purchaseresultdetail: 0 }), { status: 200 });
          }
          return new Response('', { status: 404 });
        },
      });

      expect(result.status).toBe('claimed');

      const pkgGroupResult = await steamAdapter.claimDirect(
        makeItem({ id: 'steam:333444', url: 'https://store.steampowered.com/app/333444/' }),
        {
          cookieReader: makeCookieReader({
            'store.steampowered.com': [
              { name: 'steamLoginSecure', value: 'token-123' },
              { name: 'sessionid', value: 'sess-abc' },
            ],
          }),
          fetchFn: async (input) => {
            const url = typeof input === 'string' ? input : input.toString();
            if (url.includes('/app/333444/')) {
              return new Response('<html>No inline subid</html>', { status: 200 });
            }
            if (url.includes('/api/appdetails?appids=333444')) {
              return new Response(
                JSON.stringify({
                  '333444': {
                    success: true,
                    data: {
                      package_groups: [
                        {
                          subs: [{ packageid: 987654, price_in_cents_with_discount: 0 }],
                        },
                      ],
                    },
                  },
                }),
                { status: 200 },
              );
            }
            if (url.includes('/checkout/addfreelicense')) {
              return new Response(JSON.stringify({ success: 1, purchaseresultdetail: 0 }), { status: 200 });
            }
            return new Response('', { status: 404 });
          },
        },
      );

      expect(pkgGroupResult.status).toBe('claimed');
    });

    it('falls back to needs_action instead of throwing when Steam POST throws Failed to fetch', async () => {
      const result = await steamAdapter.claimDirect(makeItem({ subIds: ['73000'] }), {
        cookieReader: makeCookieReader({
          'store.steampowered.com': [
            { name: 'steamLoginSecure', value: 'token-123' },
            { name: 'sessionid', value: 'sess-abc' },
          ],
        }),
        fetchFn: async () => {
          throw new TypeError('Failed to fetch');
        },
      });

      expect(result.status).toBe('needs_action');
      expect(result.actionReason).toMatch(/steam/i);
    });

    it('detects already owned packages cleanly', async () => {
      const result = await steamAdapter.claimDirect(makeItem({ subIds: ['888222'] }), {
        cookieReader: makeCookieReader({
          'store.steampowered.com': [
            { name: 'steamLoginSecure', value: 'token-123' },
            { name: 'sessionid', value: 'sess-abc' },
          ],
        }),
        fetchFn: async () =>
          new Response(JSON.stringify({ success: 1, purchaseresultdetail: 9 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      });

      expect(result.status).toBe('already_owned');
    });
  });

  describe('gogAdapter', () => {
    it('requires gog-al cookie for session and rejects anonymous gog_lc or false-positive text', async () => {
      const anonSession = await gogAdapter.checkSession({
        cookieReader: makeCookieReader({
          'gog.com': [{ name: 'gog_lc', value: 'US_USD_en-US' }],
        }),
      });
      expect(anonSession.loggedIn).toBe(false);

      const errorClaim = await gogAdapter.claimDirect(
        makeItem({ id: 'gog:freebie', store: 'gog', claimUrl: 'https://www.gog.com/giveaway/claim' }),
        {
          cookieReader: makeCookieReader({
            'gog.com': [{ name: 'gog-al', value: 'auth-cookie' }],
          }),
          fetchFn: async () => new Response(JSON.stringify({ message: 'No active giveaway' }), { status: 200 }),
        },
      );
      expect(errorClaim.status).toBe('needs_action');
    });

    it('claims active GOG giveaway via /giveaway/claim when authenticated', async () => {
      const result = await gogAdapter.claimDirect(
        makeItem({ id: 'gog:freebie', store: 'gog', claimUrl: 'https://www.gog.com/giveaway/claim' }),
        {
          cookieReader: makeCookieReader({
            'gog.com': [{ name: 'gog-al', value: 'auth-cookie' }],
          }),
          fetchFn: async () => new Response(JSON.stringify({ status: 'ok' }), { status: 200 }),
        },
      );

      expect(result.status).toBe('claimed');
    });

    it('auto-redeems GOG key when signed in and falls back to redeem URL when not signed in', async () => {
      const signedInRes = await redeemGogKey('ABCD-1234', {
        cookieReader: makeCookieReader({
          'gog.com': [{ name: 'gog-al', value: 'auth-cookie' }],
        }),
        fetchFn: async () => new Response(JSON.stringify({ success: true }), { status: 200 }),
      });
      expect(signedInRes.status).toBe('claimed');
      expect(signedInRes.redeemCode).toBe('ABCD-1234');

      const signedOutRes = await redeemGogKey('ABCD-1234', {
        cookieReader: makeCookieReader({}),
        fetchFn: async () => new Response('', { status: 401 }),
      });
      expect(signedOutRes.status).toBe('needs_action');
      expect(signedOutRes.redeemCode).toBe('ABCD-1234');
      expect(signedOutRes.redeemUrl).toBe('https://www.gog.com/redeem/ABCD-1234');
    });
  });

  describe('primeAdapter', () => {
    it('claims Prime offer, captures GOG key, and preserves fallback redeemUrl if GOG is not signed in', async () => {
      const item = makeItem({
        id: 'prime:offer-xyz',
        store: 'prime',
        offerId: 'offer-xyz',
        claimUrl: 'https://gaming.amazon.com/claims/offer-xyz',
      });

      const result = await primeAdapter.claimDirect(item, {
        cookieReader: makeCookieReader({
          'gaming.amazon.com': [
            { name: 'session-id', value: 'amz-sess' },
            { name: 'csrf-token', value: 'csrf-999' },
          ],
        }),
        fetchFn: async (input) => {
          const url = typeof input === 'string' ? input : input.toString();
          if (url.includes('gaming.amazon.com/graphql')) {
            return new Response(
              JSON.stringify({
                data: {
                  claimOffer: {
                    claimCode: 'GOG-KEY-777',
                    redemptionInstructions: 'Redeem at gog.com/redeem',
                  },
                },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            );
          }
          return new Response('', { status: 404 });
        },
      });

      expect(result.status).toBe('claimed');
      expect(result.redeemCode).toBe('GOG-KEY-777');
      expect(result.redeemStore).toBe('gog');
      expect(result.redeemUrl).toBe('https://www.gog.com/redeem/GOG-KEY-777');
    });

    it('detects Microsoft Store and Epic redemption links for Prime keys', async () => {
      const msItem = makeItem({
        id: 'prime:ms-1',
        store: 'prime',
        offerId: 'ms-1',
        claimUrl: 'https://gaming.amazon.com/claims/ms-1',
      });
      const msResult = await primeAdapter.claimDirect(msItem, {
        cookieReader: makeCookieReader({
          'gaming.amazon.com': [
            { name: 'session-id', value: 'amz-sess' },
            { name: 'csrf-token', value: 'csrf-999' },
          ],
        }),
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              data: {
                claimOffer: {
                  claimCode: 'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE',
                  redemptionInstructions: 'Redeem at Microsoft Store / Xbox',
                },
              },
            }),
            { status: 200 },
          ),
      });
      expect(msResult.redeemStore).toBe('microsoft');
      expect(msResult.redeemUrl).toContain('redeem.microsoft.com');
    });
  });
});
