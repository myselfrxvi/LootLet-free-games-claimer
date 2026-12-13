import { describe, expect, it } from 'vitest';
import {
  isSteamAgeCheckPage,
  markSteamAgeCheckPassed,
  takeSteamAgeCheckMark,
} from '../../src/content/steamHelpers';
import { inspectPageState } from '../../src/content/pageInspector';
import { primeAdapter } from '../../src/adapters/primeAdapter';
import { gogAdapter } from '../../src/adapters/gogAdapter';
import { parseGogStoreStateGiveaway } from '../../src/discovery/gogFeed';
import { withEpicEnglishLocale } from '../../src/content/epicClaimer';

describe('spin311 parity upgrades', () => {
  it('detects Steam age-check URLs and consumes sessionStorage marks once', () => {
    expect(isSteamAgeCheckPage('https://store.steampowered.com/agecheck/app/12345/')).toBe(true);
    expect(isSteamAgeCheckPage('https://store.steampowered.com/app/12345/Game/')).toBe(false);

    const store = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    } as unknown as Storage;

    markSteamAgeCheckPassed(fakeStorage, 'https://store.steampowered.com/agecheck/app/12345/', 1000);
    expect(takeSteamAgeCheckMark(fakeStorage, 'https://store.steampowered.com/app/12345/', 2000)).toBe(true);
    expect(takeSteamAgeCheckMark(fakeStorage, 'https://store.steampowered.com/app/12345/', 3000)).toBe(false);
  });

  it('detects region-locked Epic/store pages as unavailable_region', () => {
    const res = inspectPageState({
      hasCaptcha: false,
      hasLoginForm: false,
      bodyText: 'Sorry, this product is currently unavailable in your region.',
      candidateButtons: [],
    });
    expect(res).toEqual({
      kind: 'unavailable_region',
      reason: 'Not available in your region or platform',
    });
  });

  it('routes Prime Gaming Steam keys to Steam registerkey URL', async () => {
    const res = await primeAdapter.claimDirect(
      {
        id: 'prime:1',
        store: 'prime',
        title: 'Test Prime Steam Game',
        url: 'https://gaming.amazon.com/claims/test-offer',
        claimUrl: 'https://gaming.amazon.com/claims/test-offer',
        imageUrl: '',
        kind: 'giveaway',
        isDlc: false,
        endsAt: null,
        worth: '$19.99',
        offerId: 'offer-123',
        status: 'unclaimed',
      },
      {
        cookieReader: async () => [
          { name: 'session-id', value: 'abc' },
          { name: 'csrf-token', value: 'tok' },
        ],
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              data: {
                claimOffer: {
                  claimCode: 'AAAAA-BBBBB-CCCCC',
                  redemptionInstructions: 'Redeem this key on Steam',
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
      },
    );

    expect(res.status).toBe('claimed');
    expect(res.redeemStore).toBe('steam');
    expect(res.redeemUrl).toBe('https://store.steampowered.com/account/registerkey?key=AAAAA-BBBBB-CCCCC');
  });

  it('parses GOG gogcom-store-state GIVEAWAY_SECTION JSON', () => {
    const state = {
      '/v1/pages/homepage': {
        body: {
          sections: [{ sectionType: 'GIVEAWAY_SECTION', sectionId: 'sec-1' }],
        },
      },
      '/v1/sections/sec-1': {
        body: {
          properties: {
            endDate: '2099-01-01T00:00:00Z',
            product: {
              slug: 'dead_age_2',
              title: 'Dead Age 2',
              coverHorizontal: 'https://images.gog.com/dead-age-2.jpg',
            },
          },
        },
      },
    };
    const html = `<html><body><script id="gogcom-store-state" type="application/json">${JSON.stringify(state)}</script></body></html>`;
    const parsed = parseGogStoreStateGiveaway(html, new Date('2026-12-12T00:00:00Z'));
    expect(parsed).not.toBeNull();
    expect(parsed?.id).toBe('gog:dead_age_2');
    expect(parsed?.title).toBe('Dead Age 2');
    expect(parsed?.url).toBe('https://www.gog.com/en/game/dead_age_2');
  });

  it('adds unowned GOG catalog free games to cart and points to checkout', async () => {
    const res = await gogAdapter.claimDirect(
      {
        id: 'gog:bloody_hell',
        store: 'gog',
        title: 'Bloody Hell',
        url: 'https://www.gog.com/en/game/bloody_hell',
        claimUrl: 'https://www.gog.com/en/game/bloody_hell',
        imageUrl: '',
        kind: 'notable_free',
        isDlc: false,
        endsAt: null,
        worth: 'Free',
        offerId: '1456389098',
        status: 'unclaimed',
      },
      {
        cookieReader: async () => [{ name: 'gog-al', value: 'session-ok' }],
        fetchFn: async (input) => {
          const url = String(input);
          if (url.includes('/user/data/games')) {
            return new Response(JSON.stringify({ owned: [] }), { status: 200 });
          }
          if (url.includes('/cart/add/1456389098')) {
            return new Response('ok', { status: 200 });
          }
          return new Response('not found', { status: 404 });
        },
      },
    );
    expect(res.status).toBe('needs_action');
    expect(res.redeemUrl).toBe('https://www.gog.com/en/checkout');
  });

  it('normalizes Epic product URLs to en-US locale for checkout matching', () => {
    expect(withEpicEnglishLocale('https://store.epicgames.com/de/p/julai-123')).toBe(
      'https://store.epicgames.com/en-US/p/julai-123',
    );
    expect(withEpicEnglishLocale('https://store.epicgames.com/p/julai-123')).toBe(
      'https://store.epicgames.com/en-US/p/julai-123',
    );
    expect(withEpicEnglishLocale('https://store.steampowered.com/app/123')).toBe(
      'https://store.steampowered.com/app/123',
    );
  });
});
