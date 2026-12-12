import { describe, expect, it } from 'vitest';
import { epicAdapter } from '../../src/adapters/epicAdapter';
import { itchAdapter } from '../../src/adapters/itchAdapter';
import { humbleAdapter } from '../../src/adapters/humbleAdapter';
import { getAdapter } from '../../src/adapters/registry';
import { inspectPageState, pickNextAutoClickLabel } from '../../src/content/pageInspector';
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
      fetchFn: async () => new Response('<html><nav>View in library</nav><button>Get</button></html>', { status: 200 }),
    });
    expect(signedInNeedsCheckout.status).toBe('needs_action');
    expect(signedInNeedsCheckout.actionReason).toMatch(/epic/i);
  });

  it('humbleAdapter does not falsely mark pages with "redeem your key" text as already_owned', async () => {
    const humbleItem = makeItem('humble', 'https://www.humblebundle.com/store/free-game');
    const result = await humbleAdapter.claimDirect(humbleItem, {
      cookieReader: makeCookieReader({
        'humblebundle.com': [{ name: '_simpleauth_sess', value: 'sess-val' }],
      }),
      fetchFn: async () => new Response('<html><footer>How to redeem your key on Steam</footer></html>', { status: 200 }),
    });
    expect(result.status).toBe('needs_action');
  });

  it('pickNextAutoClickLabel advances multi-step checkout once per button label without repeating', () => {
    const clicked = new Set<string>();
    const step1 = pickNextAutoClickLabel(
      { hasCaptcha: false, hasLoginForm: false, bodyText: 'Free', candidateButtons: ['Get'] },
      clicked,
    );
    expect(step1).toEqual({ kind: 'ready_to_click', buttonText: 'Get' });
    clicked.add('get');

    // Same page before navigation should NOT click "Get" again
    const repeatStep1 = pickNextAutoClickLabel(
      { hasCaptcha: false, hasLoginForm: false, bodyText: 'Free', candidateButtons: ['Get'] },
      clicked,
    );
    expect(repeatStep1.kind).toBe('idle');

    // Step 2 modal opens "Place Order" -> should advance once
    const step2 = pickNextAutoClickLabel(
      { hasCaptcha: false, hasLoginForm: false, bodyText: 'Checkout', candidateButtons: ['Place Order'] },
      clicked,
    );
    expect(step2).toEqual({ kind: 'ready_to_click', buttonText: 'Place Order' });
  });

  it('inspectPageState detects missing base game on DLC pages', () => {
    const res = inspectPageState({
      hasCaptcha: false,
      hasLoginForm: false,
      bodyText: 'This add-on requires the base game Dying Light before you can claim it.',
      candidateButtons: ['Buy Base Game'],
    });
    expect(res).toEqual({ kind: 'requires_base_game', reason: 'Requires base game' });
  });

  it('pickNextAutoClickLabel handles Epic age-gate Continue and itch.io free download skip', () => {
    const clicked = new Set<string>();
    expect(
      pickNextAutoClickLabel(
        {
          hasCaptcha: false,
          hasLoginForm: false,
          bodyText: 'Mature content warning',
          candidateButtons: ['Continue'],
        },
        clicked,
      ),
    ).toEqual({ kind: 'ready_to_click', buttonText: 'Continue' });

    expect(
      pickNextAutoClickLabel(
        {
          hasCaptcha: false,
          hasLoginForm: false,
          bodyText: 'Name your own price',
          candidateButtons: ['No thanks, just take me to the downloads'],
        },
        clicked,
      ),
    ).toEqual({
      kind: 'ready_to_click',
      buttonText: 'No thanks, just take me to the downloads',
    });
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
