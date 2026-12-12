import type { AdapterDeps, CookieReader, CookieValue } from '../shared/types';

export const defaultCookieReader: CookieReader = async (details) => {
  if (typeof chrome === 'undefined' || !chrome.cookies?.getAll) {
    return [];
  }
  const cookies = await chrome.cookies.getAll(details);
  return cookies.map((c) => ({
    name: c.name,
    value: c.value,
    domain: c.domain,
  }));
};

export async function readStoreCookies(
  urlsOrDomains: Array<{ url?: string; domain?: string }>,
  deps?: AdapterDeps,
): Promise<CookieValue[]> {
  const reader = deps?.cookieReader ?? defaultCookieReader;
  const all: CookieValue[] = [];
  for (const query of urlsOrDomains) {
    const found = await reader(query);
    all.push(...found);
  }
  return all;
}

export function findCookie(cookies: CookieValue[], name: string): CookieValue | undefined {
  return cookies.find((c) => c.name === name && c.value.length > 0);
}
