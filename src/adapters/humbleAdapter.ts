import type { AdapterDeps, ClaimResult, FreeGameItem, SessionStatus, StoreAdapter } from '../shared/types';
import { findCookie, readStoreCookies } from './base';

const HUMBLE_LOGIN_URL = 'https://www.humblebundle.com/login';

export const humbleAdapter: StoreAdapter = {
  store: 'humble',
  loginUrl: HUMBLE_LOGIN_URL,
  supportsDirectClaim: false,

  async checkSession(deps?: AdapterDeps): Promise<SessionStatus> {
    const cookies = await readStoreCookies([{ url: 'https://www.humblebundle.com/' }], deps);
    return {
      store: 'humble',
      loggedIn: Boolean(findCookie(cookies, '_simpleauth_sess')),
      loginUrl: HUMBLE_LOGIN_URL,
    };
  },

  async claimDirect(item: FreeGameItem, deps?: AdapterDeps): Promise<ClaimResult> {
    const fetchFn = deps?.fetchFn ?? fetch;
    const cookies = await readStoreCookies([{ url: 'https://www.humblebundle.com/' }], deps);
    if (!findCookie(cookies, '_simpleauth_sess')) {
      return {
        status: 'needs_action',
        actionReason: 'Sign in required on Humble Bundle',
      };
    }

    try {
      const res = await fetchFn(item.claimUrl, { credentials: 'include' });
      if (res.ok) {
        const html = (await res.text()).toLowerCase();
        if (html.includes('product is already in your account') || html.includes('you already own this')) {
          return { status: 'already_owned', message: 'Already claimed on Humble Bundle' };
        }
      }
    } catch {
      // Fallback to visible tab
    }

    return {
      status: 'needs_action',
      actionReason: 'Complete checkout on Humble Bundle',
    };
  },
};
