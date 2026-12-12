import type { AdapterDeps, ClaimResult, FreeGameItem, SessionStatus, StoreAdapter } from '../shared/types';
import { findCookie, readStoreCookies } from './base';

const ITCH_LOGIN_URL = 'https://itch.io/login';

export const itchAdapter: StoreAdapter = {
  store: 'itch',
  loginUrl: ITCH_LOGIN_URL,
  supportsDirectClaim: false,

  async checkSession(deps?: AdapterDeps): Promise<SessionStatus> {
    const cookies = await readStoreCookies([{ url: 'https://itch.io/' }], deps);
    return {
      store: 'itch',
      loggedIn: Boolean(findCookie(cookies, 'itchio')),
      loginUrl: ITCH_LOGIN_URL,
    };
  },

  async claimDirect(item: FreeGameItem, deps?: AdapterDeps): Promise<ClaimResult> {
    const fetchFn = deps?.fetchFn ?? fetch;
    const cookies = await readStoreCookies([{ url: 'https://itch.io/' }], deps);
    if (!findCookie(cookies, 'itchio')) {
      return {
        status: 'needs_action',
        actionReason: 'Sign in required on itch.io',
      };
    }

    try {
      const res = await fetchFn(item.claimUrl, { credentials: 'include' });
      if (res.ok) {
        const html = (await res.text()).toLowerCase();
        if (html.includes('you own this game') || html.includes('already in your library')) {
          return { status: 'already_owned', message: 'Already in itch.io library' };
        }
      }
    } catch {
      // Fallback to visible tab
    }

    return {
      status: 'needs_action',
      actionReason: 'Complete claim on itch.io page',
    };
  },
};
