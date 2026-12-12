import type { AdapterDeps, ClaimResult, FreeGameItem, SessionStatus, StoreAdapter } from '../shared/types';
import { findCookie, readStoreCookies } from './base';

const GOG_LOGIN_URL = 'https://www.gog.com/';
const GOG_GIVEAWAY_CLAIM_URL = 'https://www.gog.com/giveaway/claim';

function hasGogSession(cookies: Array<{ name: string; value: string }>): boolean {
  return Boolean(
    findCookie(cookies, 'gog-al') ||
      findCookie(cookies, 'gog_us') ||
      findCookie(cookies, 'gog_lc'),
  );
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
      if (!lower.includes('captcha') && !lower.includes('login')) {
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

    const targetUrl = item.claimUrl.includes('/giveaway/claim') ? item.claimUrl : GOG_GIVEAWAY_CLAIM_URL;
    const res = await fetchFn(targetUrl, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });

    const text = (await res.text()).toLowerCase();
    if (res.status === 409 || text.includes('already claimed') || text.includes('already owned')) {
      return { status: 'already_owned', message: 'Already claimed on GOG' };
    }
    if (res.ok && !text.includes('login') && !text.includes('captcha')) {
      return { status: 'claimed', message: 'Claimed on GOG' };
    }

    return {
      status: 'needs_action',
      actionReason: 'Complete claim on GOG store page',
    };
  },
};
