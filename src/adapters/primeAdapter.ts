import type { AdapterDeps, ClaimResult, FreeGameItem, SessionStatus, StoreAdapter } from '../shared/types';
import { findCookie, readStoreCookies } from './base';
import { redeemGogKey } from './gogAdapter';

const PRIME_LOGIN_URL = 'https://gaming.amazon.com/home';
const PRIME_GRAPHQL_URL = 'https://gaming.amazon.com/graphql';

const AMAZON_COOKIE_TARGETS = [
  { url: 'https://gaming.amazon.com/' },
  { url: 'https://luna.amazon.com/' },
  { url: 'https://www.amazon.com/' },
  { url: 'https://www.amazon.co.uk/' },
  { url: 'https://www.amazon.de/' },
  { url: 'https://www.amazon.ca/' },
  { url: 'https://www.amazon.fr/' },
  { url: 'https://www.amazon.co.jp/' },
  { url: 'https://www.amazon.in/' },
];

function extractOfferId(item: FreeGameItem): string | null {
  if (item.offerId) return item.offerId;
  const match = item.claimUrl.match(/\/claims\/([^/?#]+)/i);
  return match?.[1] ?? null;
}

function detectThirdPartyStore(instructions: string, code: string): {
  store: string;
  redeemUrl?: string;
} {
  const lower = instructions.toLowerCase();
  if (lower.includes('gog.com') || lower.includes('gog')) {
    return { store: 'gog', redeemUrl: `https://www.gog.com/redeem/${encodeURIComponent(code)}` };
  }
  if (lower.includes('legacygames') || lower.includes('legacy games')) {
    return { store: 'legacy', redeemUrl: 'https://legacygames.com/primeday/' };
  }
  if (lower.includes('microsoft') || lower.includes('xbox')) {
    return {
      store: 'microsoft',
      redeemUrl: `https://redeem.microsoft.com/?key=${encodeURIComponent(code)}`,
    };
  }
  if (lower.includes('steam')) {
    return {
      store: 'steam',
      redeemUrl: `https://store.steampowered.com/account/registerkey?key=${encodeURIComponent(code)}`,
    };
  }
  if (lower.includes('epic')) {
    return {
      store: 'epic',
      redeemUrl: `https://store.epicgames.com/redeem?code=${encodeURIComponent(code)}`,
    };
  }
  return { store: 'external' };
}

export const primeAdapter: StoreAdapter = {
  store: 'prime',
  loginUrl: PRIME_LOGIN_URL,
  supportsDirectClaim: true,

  async checkSession(deps?: AdapterDeps): Promise<SessionStatus> {
    const cookies = await readStoreCookies(AMAZON_COOKIE_TARGETS, deps);
    const loggedIn = Boolean(findCookie(cookies, 'session-id') || findCookie(cookies, 'at-main'));
    return {
      store: 'prime',
      loggedIn,
      loginUrl: PRIME_LOGIN_URL,
    };
  },

  async claimDirect(item: FreeGameItem, deps?: AdapterDeps): Promise<ClaimResult> {
    const fetchFn = deps?.fetchFn ?? fetch;
    const cookies = await readStoreCookies(AMAZON_COOKIE_TARGETS, deps);
    const hasSession = Boolean(findCookie(cookies, 'session-id') || findCookie(cookies, 'at-main'));

    if (!hasSession) {
      return {
        status: 'needs_action',
        actionReason: 'Sign in required on Prime Gaming',
      };
    }

    const offerId = extractOfferId(item);
    if (!offerId) {
      return {
        status: 'needs_action',
        actionReason: 'Open Prime Gaming page to claim offer',
      };
    }

    let csrfToken = findCookie(cookies, 'csrf-token')?.value ?? '';
    if (!csrfToken) {
      try {
        const homeRes = await fetchFn(PRIME_LOGIN_URL, { credentials: 'include' });
        if (homeRes.ok) {
          const html = await homeRes.text();
          csrfToken = html.match(/csrf-token["']?\s*[:=]\s*["']([^"']+)["']/i)?.[1] ?? '';
        }
      } catch {
        // Proceed to fallback if CSRF unavailable
      }
    }

    if (!csrfToken) {
      return {
        status: 'needs_action',
        actionReason: 'Open Prime Gaming to refresh session token',
      };
    }

    const res = await fetchFn(PRIME_GRAPHQL_URL, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'csrf-token': csrfToken,
      },
      body: JSON.stringify({
        operationName: 'ClaimOffer',
        variables: { input: { offerId } },
        query:
          'mutation ClaimOffer($input: ClaimOfferInput!) { claimOffer(input: $input) { claimCode redemptionInstructions } }',
      }),
    });

    if (!res.ok) {
      return {
        status: 'needs_action',
        actionReason: 'Complete claim on Prime Gaming page',
      };
    }

    const json = (await res.json()) as {
      data?: { claimOffer?: { claimCode?: string; redemptionInstructions?: string } };
      errors?: Array<{ message?: string }>;
    };

    if (json.errors?.length) {
      const msg = json.errors.map((e) => e.message ?? '').join(' ').toLowerCase();
      if (msg.includes('already')) {
        return { status: 'already_owned', message: 'Already claimed on Prime Gaming' };
      }
      return {
        status: 'needs_action',
        actionReason: 'Complete claim or account linking on Prime Gaming',
      };
    }

    const claimData = json.data?.claimOffer;
    if (!claimData) {
      return {
        status: 'needs_action',
        actionReason: 'Complete claim on Prime Gaming',
      };
    }

    const code = claimData.claimCode?.trim();
    if (!code) {
      return { status: 'claimed', message: 'Claimed on Prime Gaming' };
    }

    const target = detectThirdPartyStore(claimData.redemptionInstructions ?? '', code);
    if (target.store === 'gog') {
      const gogResult = await redeemGogKey(code, deps);
      const redeemed = gogResult.status === 'claimed' || gogResult.status === 'already_owned';
      // Offer was claimed on Prime regardless of whether GOG auto-redeem succeeded;
      // preserve redeemCode & redeemUrl so user has 1-click Redeem in popup.
      return {
        status: 'claimed',
        message: redeemed
          ? 'Claimed on Prime & auto-redeemed on GOG'
          : 'Claimed on Prime — click Redeem to claim key on GOG',
        actionReason: redeemed ? undefined : 'Key saved — click Redeem on GOG',
        redeemCode: code,
        redeemStore: 'gog',
        redeemUrl: target.redeemUrl,
        redeemStatus: redeemed ? 'redeemed' : 'pending_manual',
      };
    }

    return {
      status: 'claimed',
      message: 'Claimed on Prime Gaming — redemption key saved',
      actionReason: 'Key saved — click Redeem to activate',
      redeemCode: code,
      redeemStore: target.store,
      redeemUrl: target.redeemUrl,
      redeemStatus: 'pending_manual',
    };
  },
};
