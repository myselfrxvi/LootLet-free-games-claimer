import type { AdapterDeps, ClaimResult, FreeGameItem, SessionStatus, StoreAdapter } from '../shared/types';
import { findCookie, readStoreCookies } from './base';

const EPIC_LOGIN_URL = 'https://www.epicgames.com/id/login';

function hasEpicSession(cookies: Array<{ name: string; value: string }>): boolean {
  return Boolean(
    findCookie(cookies, 'EPIC_SSO') ||
      findCookie(cookies, 'EPIC_BEARER_TOKEN') ||
      findCookie(cookies, 'EPIC_SESSION_AP'),
  );
}

export const epicAdapter: StoreAdapter = {
  store: 'epic',
  loginUrl: EPIC_LOGIN_URL,
  supportsDirectClaim: false,

  async checkSession(deps?: AdapterDeps): Promise<SessionStatus> {
    const cookies = await readStoreCookies(
      [{ url: 'https://www.epicgames.com/' }, { url: 'https://store.epicgames.com/' }],
      deps,
    );
    return {
      store: 'epic',
      loggedIn: hasEpicSession(cookies),
      loginUrl: EPIC_LOGIN_URL,
    };
  },

  async claimDirect(item: FreeGameItem, deps?: AdapterDeps): Promise<ClaimResult> {
    const fetchFn = deps?.fetchFn ?? fetch;
    const cookies = await readStoreCookies(
      [{ url: 'https://www.epicgames.com/' }, { url: 'https://store.epicgames.com/' }],
      deps,
    );

    if (!hasEpicSession(cookies)) {
      return {
        status: 'needs_action',
        actionReason: 'Sign in required on Epic Games Store',
      };
    }

    try {
      const res = await fetchFn(item.claimUrl, { credentials: 'include' });
      if (res.ok) {
        const html = (await res.text()).toLowerCase();
        if (html.includes('"in library"') || html.includes('in library') && !html.includes('>get<')) {
          return { status: 'already_owned', message: 'Already in Epic library' };
        }
      }
    } catch {
      // Proceed to interactive checkout fallback
    }

    return {
      status: 'needs_action',
      actionReason: 'Complete checkout or verification on Epic Games Store',
    };
  },
};
