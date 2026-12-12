import type { AdapterDeps, ClaimResult, FreeGameItem, SessionStatus, StoreAdapter } from '../shared/types';
import { findCookie, readStoreCookies } from './base';

const STEAM_LOGIN_URL = 'https://store.steampowered.com/login/';
const STEAM_ADD_LICENSE_URL = 'https://store.steampowered.com/checkout/addfreelicense';

async function resolveSteamSubIds(item: FreeGameItem, fetchFn: typeof fetch): Promise<string[]> {
  if (item.subIds?.length) return item.subIds;

  const subFromUrl = item.url.match(/\/sub\/(\d+)/i)?.[1] ?? item.claimUrl.match(/\/sub\/(\d+)/i)?.[1];
  if (subFromUrl) return [subFromUrl];

  const appId = item.url.match(/\/app\/(\d+)/i)?.[1] ?? item.id.match(/^steam:(?:f2p-)?(\d+)$/)?.[1];
  if (!appId) return [];

  const res = await fetchFn(`https://store.steampowered.com/app/${appId}/`, {
    credentials: 'include',
  });
  const matches = new Set<string>();
  if (res.ok) {
    const html = await res.text();
    for (const m of html.matchAll(/AddFreeLicense\s*\(\s*(\d+)/gi)) {
      if (m[1]) matches.add(m[1]);
    }
    // Only inspect form subid inputs if AddFreeLicense didn't match AND page has a free action
    if (matches.size === 0 && /add_to_cart|free\s*to\s*play|free\s*promotion/i.test(html)) {
      for (const m of html.matchAll(/name="subid"\s+value="(\d+)"/gi)) {
        if (m[1]) matches.add(m[1]);
      }
    }
  }

  // Fallback to Steam appdetails JSON when HTML hits agecheck or hides package IDs
  if (matches.size === 0) {
    try {
      const apiRes = await fetchFn(
        `https://store.steampowered.com/api/appdetails?appids=${appId}`,
        { credentials: 'include' },
      );
      if (apiRes.ok) {
        const json = (await apiRes.json()) as Record<
          string,
          { success?: boolean; data?: { is_free?: boolean; packages?: number[] } }
        >;
        const entry = json[appId];
        if (entry?.success && entry.data?.packages?.length) {
          for (const pkgId of entry.data.packages) {
            matches.add(String(pkgId));
          }
        }
      }
    } catch {
      // Ignore appdetails fallback errors
    }
  }

  return Array.from(matches);
}

function classifySteamResponse(bodyText: string, status: number): ClaimResult {
  const lower = bodyText.toLowerCase();

  if (lower.includes('requires ownership of another product') || lower.includes('must own the base game')) {
    return {
      status: 'skipped',
      actionReason: 'Requires base game',
    };
  }

  let parsedJson: { success?: number; purchaseresultdetail?: number } | null = null;
  try {
    parsedJson = JSON.parse(bodyText) as { success?: number; purchaseresultdetail?: number };
  } catch {
    parsedJson = null;
  }

  if (parsedJson !== null && typeof parsedJson === 'object') {
    // Steam purchaseresultdetail: 9 = AlreadyOwned, 24 = DoesNotOwnRequiredApp, 53 = RateLimit, 0 = OK
    if (parsedJson.purchaseresultdetail === 9) {
      return { status: 'already_owned', message: 'Already in Steam library' };
    }
    if (parsedJson.purchaseresultdetail === 24) {
      return { status: 'skipped', actionReason: 'Requires base game' };
    }
    if (parsedJson.purchaseresultdetail === 53) {
      return { status: 'failed', actionReason: 'Steam rate limit — try again later' };
    }
    if (
      parsedJson.success === 1 &&
      (parsedJson.purchaseresultdetail === undefined || parsedJson.purchaseresultdetail === 0)
    ) {
      return { status: 'claimed', message: 'Added to Steam library' };
    }
    return {
      status: 'needs_action',
      actionReason: 'Complete claim on Steam store page',
    };
  }

  if (lower.includes('already in your steam library') || lower.includes('already owned')) {
    return { status: 'already_owned', message: 'Already in Steam library' };
  }

  if (
    status === 200 &&
    (lower.includes('add_free_content_success') ||
      lower.includes('has been added to your account'))
  ) {
    return { status: 'claimed', message: 'Added to Steam library' };
  }

  if (status === 401 || status === 403 || lower.includes('please sign in') || lower.includes('login')) {
    return {
      status: 'needs_action',
      actionReason: 'Sign in required on Steam',
    };
  }

  return {
    status: 'needs_action',
    actionReason: 'Complete claim on Steam store page',
  };
}

export const steamAdapter: StoreAdapter = {
  store: 'steam',
  loginUrl: STEAM_LOGIN_URL,
  supportsDirectClaim: true,

  async checkSession(deps?: AdapterDeps): Promise<SessionStatus> {
    const cookies = await readStoreCookies([{ url: 'https://store.steampowered.com/' }], deps);
    const hasLogin = Boolean(findCookie(cookies, 'steamLoginSecure') && findCookie(cookies, 'sessionid'));
    return {
      store: 'steam',
      loggedIn: hasLogin,
      loginUrl: STEAM_LOGIN_URL,
    };
  },

  async claimDirect(item: FreeGameItem, deps?: AdapterDeps): Promise<ClaimResult> {
    const fetchFn = deps?.fetchFn ?? fetch;
    const cookies = await readStoreCookies([{ url: 'https://store.steampowered.com/' }], deps);
    const loginCookie = findCookie(cookies, 'steamLoginSecure');
    const sessionCookie = findCookie(cookies, 'sessionid');

    if (!loginCookie || !sessionCookie) {
      return {
        status: 'needs_action',
        actionReason: 'Sign in required on Steam',
      };
    }

    const subIds = await resolveSteamSubIds(item, fetchFn);
    if (!subIds.length) {
      return {
        status: 'needs_action',
        actionReason: 'Could not resolve free package ID — open Steam page to claim',
      };
    }

    let lastResult: ClaimResult = { status: 'needs_action', actionReason: 'Steam checkout required' };
    for (const subId of subIds) {
      const formBody = new URLSearchParams({
        action: 'add_to_cart',
        sessionid: sessionCookie.value,
        subid: subId,
      }).toString();

      const res = await fetchFn(STEAM_ADD_LICENSE_URL, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: formBody,
      });

      const text = await res.text();
      lastResult = classifySteamResponse(text, res.status);
      if (
        lastResult.status === 'claimed' ||
        lastResult.status === 'already_owned' ||
        lastResult.status === 'skipped'
      ) {
        return lastResult;
      }
    }

    return lastResult;
  },
};
