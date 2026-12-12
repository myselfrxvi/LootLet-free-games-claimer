import type { AdapterDeps, ClaimResult, FreeGameItem, SessionStatus, StoreAdapter } from '../shared/types';
import { findCookie, readStoreCookies } from './base';

const ITCH_LOGIN_URL = 'https://itch.io/login';

export const itchAdapter: StoreAdapter = {
  store: 'itch',
  loginUrl: ITCH_LOGIN_URL,
  supportsDirectClaim: true,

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
        const html = await res.text();
        const lower = html.toLowerCase();
        if (lower.includes('you own this game') || lower.includes('already in your library')) {
          return { status: 'already_owned', message: 'Already in itch.io library' };
        }

        // Look for direct 100%-off sale claim form (csrf_token + /claim or /add-to-collection)
        const formMatch = html.match(
          /<form[^>]*action="([^"]*\/(?:claim|add-to-collection)[^"]*)"[^>]*>([\s\S]*?)<\/form>/i,
        );
        if (formMatch) {
          const actionUrl = new URL(formMatch[1], item.claimUrl).toString();
          const csrfMatch = formMatch[2].match(/name="csrf_token"[^>]*value="([^"]+)"/i);
          if (csrfMatch?.[1]) {
            const postRes = await fetchFn(actionUrl, {
              method: 'POST',
              credentials: 'include',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({ csrf_token: csrfMatch[1] }).toString(),
            });
            if (postRes.ok) {
              const postText = (await postRes.text()).toLowerCase();
              if (
                postText.includes('you own this') ||
                postText.includes('added to your library') ||
                postText.includes('download')
              ) {
                return { status: 'claimed', message: 'Claimed on itch.io' };
              }
            }
          }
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
