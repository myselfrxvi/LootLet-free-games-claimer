import type { AdapterDeps, ClaimResult, FreeGameItem, SessionStatus, StoreAdapter } from '../shared/types';
import { findCookie, readStoreCookies } from './base';

const GOG_LOGIN_URL = 'https://www.gog.com/';
const GOG_GIVEAWAY_CLAIM_URL = 'https://www.gog.com/giveaway/claim';

function hasGogSession(cookies: Array<{ name: string; value: string }>): boolean {
  // gog_lc is an anonymous locale/currency cookie; gog-al is the authenticated session token
  return Boolean(findCookie(cookies, 'gog-al'));
}

export async function redeemGogKey(code: string, deps?: AdapterDeps): Promise<ClaimResult> {
  const cleanCode = code.trim();
  const redeemUrl = `https://www.gog.com/redeem/${encodeURIComponent(cleanCode)}`;
  const fetchFn = deps?.fetchFn ?? fetch;
  const cookies = await readStoreCookies([{ url: 'https://www.gog.com/' }], deps);

  if (!hasGogSession(cookies)) {
    return {
      status: 'needs_action',
      actionReason: 'Sign in to GOG to redeem key',
      redeemCode: cleanCode,
      redeemStore: 'gog',
      redeemUrl,
    };
  }

  try {
    const res = await fetchFn(`https://www.gog.com/redeem/check/${encodeURIComponent(cleanCode)}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });

    if (res.ok) {
      const body = await res.text();
      const lower = body.toLowerCase();
      if (lower.includes('already') && lower.includes('owned')) {
        return {
          status: 'already_owned',
          redeemCode: cleanCode,
          redeemStore: 'gog',
          redeemUrl,
        };
      }
      if (
        !lower.includes('captcha') &&
        !lower.includes('login') &&
        !lower.includes('sign in') &&
        !lower.includes('invalid') &&
        !lower.includes('error') &&
        (lower.includes('"success":true') || lower.includes('redeemed'))
      ) {
        return {
          status: 'claimed',
          message: 'Redeemed on GOG',
          redeemCode: cleanCode,
          redeemStore: 'gog',
          redeemUrl,
        };
      }
    }
  } catch {
    // Fall through to visible redeem link
  }

  return {
    status: 'needs_action',
    actionReason: 'Confirm key redemption on GOG',
    redeemCode: cleanCode,
    redeemStore: 'gog',
    redeemUrl,
  };
}

export const gogAdapter: StoreAdapter = {
  store: 'gog',
  loginUrl: GOG_LOGIN_URL,
  supportsDirectClaim: true,

  async checkSession(deps?: AdapterDeps): Promise<SessionStatus> {
    const cookies = await readStoreCookies([{ url: 'https://www.gog.com/' }], deps);
    return {
      store: 'gog',
      loggedIn: hasGogSession(cookies),
      loginUrl: GOG_LOGIN_URL,
    };
  },

  async claimDirect(item: FreeGameItem, deps?: AdapterDeps): Promise<ClaimResult> {
    const fetchFn = deps?.fetchFn ?? fetch;
    const cookies = await readStoreCookies([{ url: 'https://www.gog.com/' }], deps);

    if (!hasGogSession(cookies)) {
      return {
        status: 'needs_action',
        actionReason: 'Sign in required on GOG',
      };
    }

    // For GOG catalog free games (non-flash giveaway), check ownership and add to cart for 1-click checkout
    if (!item.claimUrl.includes('/giveaway/claim') && item.offerId) {
      try {
        const ownedRes = await fetchFn('https://www.gog.com/user/data/games', {
          method: 'GET',
          credentials: 'include',
        });
        if (ownedRes.ok) {
          const ownedData = (await ownedRes.json()) as { owned?: number[] };
          if (Array.isArray(ownedData.owned) && ownedData.owned.includes(Number(item.offerId))) {
            return { status: 'already_owned', message: 'Already in GOG library' };
          }
        }
      } catch {
        // Proceed to cart add
      }

      try {
        const cartRes = await fetchFn(`https://www.gog.com/cart/add/${encodeURIComponent(item.offerId)}`, {
          method: 'GET',
          credentials: 'include',
        });
        if (cartRes.ok) {
          return {
            status: 'needs_action',
            actionReason: 'Added to GOG cart — open checkout to complete free order',
            redeemUrl: 'https://www.gog.com/en/checkout',
          };
        }
      } catch {
        // Fall through to store page
      }

      return {
        status: 'needs_action',
        actionReason: 'Complete claim on GOG store page',
      };
    }

    const targetUrl = item.claimUrl.includes('/giveaway/claim') ? item.claimUrl : GOG_GIVEAWAY_CLAIM_URL;
    const res = await fetchFn(targetUrl, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });

    const rawText = await res.text();
    const text = rawText.toLowerCase();
    if (res.status === 409 || text.includes('already claimed') || text.includes('already owned')) {
      return { status: 'already_owned', message: 'Already claimed on GOG' };
    }

    const hasExplicitError =
      text.includes('no active giveaway') ||
      text.includes('login') ||
      text.includes('sign in') ||
      text.includes('log in') ||
      text.includes('captcha') ||
      text.includes('error');
    const hasPositiveClaim =
      text === '{}' ||
      text.includes('"status":"ok"') ||
      text.includes('"status": "ok"') ||
      text.includes('"claimed":true') ||
      text.includes('"claimed": true') ||
      text.includes('has been added');

    if (res.ok && !hasExplicitError && hasPositiveClaim) {
      return { status: 'claimed', message: 'Claimed on GOG' };
    }

    return {
      status: 'needs_action',
      actionReason: 'Complete claim on GOG store page',
    };
  },
};
