import { describe, expect, it } from 'vitest';
import { epicAdapter } from '../../src/adapters/epicAdapter';
import { itchAdapter } from '../../src/adapters/itchAdapter';
import { humbleAdapter } from '../../src/adapters/humbleAdapter';
import { getAdapter } from '../../src/adapters/registry';
import { inspectPageState } from '../../src/content/pageInspector';
import type { CookieReader, CookieValue, FreeGameItem } from '../../src/shared/types';

function makeCookieReader(map: Record<string, CookieValue[]>): CookieReader {
  return async ({ url, domain }) => {
    const key = url || domain || '';
    return Object.entries(map).find(([k]) => key.includes(k))?.[1] ?? [];
  };
}

function makeItem(store: FreeGameItem['store'], claimUrl: string): FreeGameItem {
  return {
    id: `${store}:test-1`,
    store,
    title: 'Test Giveaway',
    url: claimUrl,
    claimUrl,
    imageUrl: '',
    kind: 'giveaway',
    isDlc: false,
    endsAt: null,
    worth: '$19.99',
    status: 'unclaimed',
  };
}

describe('hybrid store adapters and page inspector', () => {
  it('registers all 6 store adapters', () => {
    for (const store of ['epic', 'steam', 'gog', 'prime', 'itch', 'humble'] as const) {
      expect(getAdapter(store).store).toBe(store);
    }
  });

  it('epicAdapter detects missing session vs interactive checkout fallback', async () => {
    const item = makeItem('epic', 'https://store.epicgames.com/en-US/p/celeste');

    const signedOut = await epicAdapter.claimDirect(item, {
      cookieReader: makeCookieReader({}),
      fetchFn: async () => new Response(''),
    });
    expect(signedOut.status).toBe('needs_action');
    expect(signedOut.actionReason).toMatch(/sign in/i);

    const signedInNeedsCheckout = await epicAdapter.claimDirect(item, {
      cookieReader: makeCookieReader({
        'epicgames.com': [{ name: 'EPIC_SSO', value: 'sso-val' }],
      }),
      fetchFn: async () => new Response('<html><button>Get</button></html>', { status: 200 }),
    });
    expect(signedInNeedsCheckout.status).toBe('needs_action');
    expect(signedInNeedsCheckout.actionReason).toMatch(/epic/i);
  });

  it('itchAdapter and humbleAdapter check sessions and detect ownership or interactive fallback', async () => {
    const itchOwned = await itchAdapter.claimDirect(
      makeItem('itch', 'https://creator.itch.io/indie-gem'),
      {
        cookieReader: makeCookieReader({
          'itch.io': [{ name: 'itchio', value: 'sess' }],
        }),
        fetchFn: async () => new Response('<div>You own this game</div>', { status: 200 }),
      },
    );
    expect(itchOwned.status).toBe('already_owned');

    const humbleSignedOut = await humbleAdapter.claimDirect(
      makeItem('humble', 'https://www.humblebundle.com/store/free-game'),
      {
        cookieReader: makeCookieReader({}),
        fetchFn: async () => new Response(''),
      },
    );
    expect(humbleSignedOut.status).toBe('needs_action');
    expect(humbleSignedOut.actionReason).toMatch(/sign in/i);
  });

  it('inspectPageState immediately halts on CAPTCHA or login without suggesting a click', () => {
    const captchaState = inspectPageState({
      hasCaptcha: true,
      hasLoginForm: false,
      bodyText: 'Complete challenge',
      candidateButtons: ['Place Order'],
    });
    expect(captchaState.kind).toBe('captcha_or_login');

    const loginState = inspectPageState({
      hasCaptcha: false,
      hasLoginForm: true,
      bodyText: 'Sign in to Epic Games',
      candidateButtons: ['Sign in'],
    });
    expect(loginState.kind).toBe('captcha_or_login');
  });

  it('inspectPageState detects claimed confirmation and safe claim buttons', () => {
    expect(
      inspectPageState({
        hasCaptcha: false,
        hasLoginForm: false,
        bodyText: 'Thank you for your order! This game is now In Library.',
        candidateButtons: [],
      }).kind,
    ).toBe('claimed');

    expect(
      inspectPageState({
        hasCaptcha: false,
        hasLoginForm: false,
        bodyText: 'Base game is In Library. Complete purchase below.',
        candidateButtons: ['Get'],
      }),
    ).toEqual({
      kind: 'ready_to_click',
      buttonText: 'Get',
    });

    expect(
      inspectPageState({
        hasCaptcha: false,
        hasLoginForm: false,
        bodyText: 'Free 100% off',
        candidateButtons: ['Get', 'Add to Wishlist'],
      }),
    ).toEqual({
      kind: 'ready_to_click',
      buttonText: 'Get',
    });
  });
});
