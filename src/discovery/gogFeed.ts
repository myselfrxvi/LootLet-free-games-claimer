import type { FreeGameItem } from '../shared/types';
import { fetchWithTimeout } from '../shared/http';

const GOG_HOME_URL = 'https://www.gog.com/en/';
const GOG_DISCOUNTED_CATALOG_URL =
  'https://catalog.gog.com/v1/catalog?limit=20&order=desc:bestselling&price=between:0,0&discounted=true&productType=in:game,pack';
const GOG_FREE_GAMES_CATALOG_URL =
  'https://catalog.gog.com/v1/catalog?limit=12&order=desc:bestselling&price=between:0,0&productType=in:game&tags=in:freegame';
const STORE_STATE_PATTERN = /<script id="gogcom-store-state" type="application\/json">([\s\S]*?)<\/script>/;

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, unknown>) : null;
}

export function parseGogStoreStateGiveaway(html: string, now: Date = new Date()): FreeGameItem | null {
  const match = STORE_STATE_PATTERN.exec(html);
  if (!match?.[1]) return null;

  try {
    const state = asRecord(JSON.parse(match[1]));
    if (!state) return null;

    let sections: Record<string, unknown>[] | null = null;
    for (const [key, entry] of Object.entries(state)) {
      if (!/\/v1\/pages\/[^/]+$/.test(key.split('?')[0])) continue;
      const body = asRecord(asRecord(entry)?.body);
      if (Array.isArray(body?.sections)) {
        sections = body.sections.map(asRecord).filter((s): s is Record<string, unknown> => s !== null);
        break;
      }
    }
    if (!sections) return null;

    const sectionId = sections.find((s) => s.sectionType === 'GIVEAWAY_SECTION')?.sectionId;
    if (typeof sectionId !== 'string') return null;

    const sectionKey = Object.keys(state).find((k) => k.split('?')[0].endsWith(`/sections/${sectionId}`));
    const properties = sectionKey ? asRecord(asRecord(asRecord(state[sectionKey])?.body)?.properties) : null;
    const product = properties ? asRecord(properties.product) : null;
    if (!product) return null;

    const rawEnd = typeof properties?.endDate === 'string' ? properties.endDate.trim() : '';
    const endMs = rawEnd ? Date.parse(rawEnd) : NaN;
    if (!Number.isNaN(endMs) && endMs <= now.getTime()) return null;

    const slug = typeof product.slug === 'string' ? product.slug.trim() : '';
    const title =
      (typeof product.title === 'string' && product.title.trim()) ||
      slug
        .split(/[_-]+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    if (!title) return null;

    const imageUrl =
      (typeof product.coverHorizontal === 'string' && product.coverHorizontal.trim()) ||
      (typeof product.image === 'string' && product.image.trim()) ||
      '';

    return {
      id: `gog:${slug || 'giveaway'}`,
      store: 'gog',
      title,
      url: slug ? `https://www.gog.com/en/game/${slug}` : GOG_HOME_URL,
      claimUrl: 'https://www.gog.com/giveaway/claim',
      imageUrl,
      kind: 'giveaway',
      isDlc: false,
      endsAt: Number.isNaN(endMs) ? null : new Date(endMs).toISOString(),
      worth: 'Giveaway',
      status: 'unclaimed',
    };
  } catch {
    return null;
  }
}

export async function fetchGogFreePromotions(
  fetchFn: typeof fetch = fetch,
  now: Date = new Date(),
): Promise<FreeGameItem[]> {
  const items: FreeGameItem[] = [];
  const seenIds = new Set<string>();

  const res = await fetchWithTimeout(fetchFn, GOG_HOME_URL);
  if (!res.ok) {
    throw new Error(`GOG feed failed with HTTP ${res.status}`);
  }

  const html = await res.text();
  const stateGiveaway = parseGogStoreStateGiveaway(html, now);
  if (stateGiveaway) {
    seenIds.add(stateGiveaway.id);
    items.push(stateGiveaway);
  } else if (html.includes('giveaway') || html.includes('Giveaway')) {
    const bannerMatch = html.match(
      /giveaway__title[^>]*>([^<]+)<[\s\S]{0,600}?href="(https:\/\/www\.gog\.com[^"]*\/game\/[^"]+)"/i,
    );
    if (bannerMatch) {
      const title = bannerMatch[1].trim();
      const url = bannerMatch[2].trim();
      const slug = (url.split('/game/')[1]?.split(/[?#]/)[0] ?? '').replace(/\/+$/, '') || 'giveaway';
      const id = `gog:${slug}`;
      seenIds.add(id);
      items.push({
        id,
        store: 'gog',
        title,
        url,
        claimUrl: 'https://www.gog.com/giveaway/claim',
        imageUrl: '',
        kind: 'giveaway',
        isDlc: false,
        endsAt: null,
        worth: 'Giveaway',
        status: 'unclaimed',
      });
    }
  }

  // Also check GOG's 100%-discounted catalog endpoint for active freebies
  try {
    const catalogRes = await fetchWithTimeout(fetchFn, GOG_DISCOUNTED_CATALOG_URL);
    if (catalogRes.ok) {
      const data = (await catalogRes.json()) as {
        products?: Array<{
          slug?: string;
          title?: string;
          coverHorizontal?: string;
          productType?: string;
          storeLink?: string;
          price?: { discountPercentage?: number; base?: string; final?: string };
        }>;
      };
      for (const prod of data.products ?? []) {
        if (!prod.slug || !prod.title) continue;
        if ((prod.price?.discountPercentage ?? 0) < 100) continue;
        const id = `gog:${prod.slug}`;
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        const url = prod.storeLink?.startsWith('http')
          ? prod.storeLink
          : `https://www.gog.com/en/game/${prod.slug}`;
        items.push({
          id,
          store: 'gog',
          title: prod.title,
          url,
          claimUrl: url,
          imageUrl: prod.coverHorizontal ?? '',
          kind: 'giveaway',
          isDlc: prod.productType === 'dlc',
          endsAt: null,
          worth: prod.price?.base ?? '100% Off',
          status: 'unclaimed',
        });
      }
    }
  } catch {
    // Catalog endpoint is supplemental; homepage giveaway remains primary
  }

  // Also include permanently free GOG games (as notable_free) so the GOG tab is populated between flash giveaways
  try {
    const freeRes = await fetchWithTimeout(fetchFn, GOG_FREE_GAMES_CATALOG_URL);
    if (freeRes.ok) {
      const freeData = (await freeRes.json()) as {
        products?: Array<{
          id?: string;
          slug?: string;
          title?: string;
          coverHorizontal?: string;
          storeLink?: string;
        }>;
      };
      for (const prod of freeData.products ?? []) {
        if (!prod.slug || !prod.title) continue;
        const lowerTitle = prod.title.trim().toLowerCase();
        if (lowerTitle.includes('test test') || lowerTitle.endsWith(' demo')) continue;
        const id = `gog:${prod.slug}`;
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        const url = prod.storeLink?.startsWith('http')
          ? prod.storeLink
          : `https://www.gog.com/en/game/${prod.slug}`;
        items.push({
          id,
          store: 'gog',
          title: prod.title.trim(),
          url,
          claimUrl: url,
          imageUrl: prod.coverHorizontal ?? '',
          kind: 'notable_free',
          isDlc: false,
          endsAt: null,
          worth: 'Free',
          offerId: prod.id,
          status: 'unclaimed',
        });
      }
    }
  } catch {
    // Supplemental free catalog is best-effort
  }

  return items;
}
