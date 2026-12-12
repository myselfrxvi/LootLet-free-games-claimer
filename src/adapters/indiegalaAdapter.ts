import type { AdapterDeps, ClaimResult, FreeGameItem, SessionStatus, StoreAdapter } from '../shared/types';
import { findCookie, readStoreCookies } from './base';

const INDIEGALA_LOGIN_URL = 'https://www.indiegala.com/login';

function hasIndieGalaSession(cookies: Array<{ name: string; value: string }>): boolean {
  return Boolean(findCookie(cookies, 'auth') || findCookie(cookies, 'indiegala_session'));
}

export const indiegalaAdapter: StoreAdapter = {
  store: 'indiegala',
  loginUrl: INDIEGALA_LOGIN_URL,
  supportsDirectClaim: true,

  async checkSession(deps?: AdapterDeps): Promise<SessionStatus> {
    const cookies = await readStoreCookies(
      [{ url: 'https://www.indiegala.com/' }, { url: 'https://freebies.indiegala.com/' }],
      deps,
    );
    return {
      store: 'indiegala',
      loggedIn: hasIndieGalaSession(cookies),
      loginUrl: INDIEGALA_LOGIN_URL,
    };
  },

  async claimDirect(item: FreeGameItem, deps?: AdapterDeps): Promise<ClaimResult> {
    const fetchFn = deps?.fetchFn ?? fetch;
    const cookies = await readStoreCookies(
      [{ url: 'https://www.indiegala.com/' }, { url: 'https://freebies.indiegala.com/' }],
      deps,
    );

    if (!hasIndieGalaSession(cookies)) {
      return {
        status: 'needs_action',
        actionReason: 'Sign in required on IndieGala',
      };
    }

    try {
      const res = await fetchFn(item.claimUrl, { credentials: 'include' });
      if (res.ok) {
        const html = await res.text();
        const lower = html.toLowerCase();
        if (lower.includes('already in your showcase') || lower.includes('in your library')) {
          return { status: 'already_owned', message: 'Already in IndieGala library' };
        }

        const prodIdMatch = html.match(/addToLibrary\s*\(\s*['"]?([a-zA-Z0-9_-]+)['"]?/i);
        if (prodIdMatch?.[1]) {
          const addRes = await fetchFn('https://freebies.indiegala.com/api/add_to_library', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ product_id: prodIdMatch[1] }),
          });
          if (addRes.ok) {
            const addText = (await addRes.text()).toLowerCase();
            if (addText.includes('"status":"ok"') || addText.includes('success') || addText.includes('added')) {
              // Opportunistically spin IndieGala's daily Wheel of Fortune while session is active
              await fetchFn('https://www.indiegala.com/api/wheel/spin', {
                method: 'POST',
                credentials: 'include',
              }).catch(() => {});
              return { status: 'claimed', message: 'Claimed on IndieGala' };
            }
          }
        }
      }
    } catch {
      // Fallback to visible tab
    }

    return {
      status: 'needs_action',
      actionReason: 'Complete claim on IndieGala page',
    };
  },
};
