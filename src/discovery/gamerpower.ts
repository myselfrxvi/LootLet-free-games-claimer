import type { FreeGameItem, StoreId } from '../shared/types';
import { fetchWithTimeout } from '../shared/http';

const GAMERPOWER_GIVEAWAYS_URL = 'https://www.gamerpower.com/api/giveaways';

interface GamerPowerRaw {
  id: number;
  title: string;
  worth?: string;
  thumbnail?: string;
  open_giveaway_url?: string;
  giveaway_url?: string;
  platforms?: string;
  type?: string;
  end_date?: string;
  status?: string;
}

function detectStoreFromUrl(urlStr?: string): StoreId | null {
  if (!urlStr) return null;
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    if (host.includes('gaming.amazon.com')) return 'prime';
    if (host.includes('epicgames.com')) return 'epic';
    if (host.includes('steampowered.com')) return 'steam';
    if (host.includes('gog.com')) return 'gog';
    if (host === 'itch.io' || host.endsWith('.itch.io')) return 'itch';
    if (host.includes('humblebundle.com')) return 'humble';
    if (host.includes('indiegala.com')) return 'indiegala';
  } catch {
    // Invalid URL falls back to platform string
  }
  return null;
}

function detectStore(raw: GamerPowerRaw): StoreId | null {
  const fromUrl = detectStoreFromUrl(raw.giveaway_url);
  if (fromUrl) return fromUrl;

  const platforms = (raw.platforms ?? '').toLowerCase();
  if (platforms.includes('prime gaming') || platforms.includes('amazon')) return 'prime';
  if (platforms.includes('epic games')) return 'epic';
  if (platforms.includes('steam')) return 'steam';
  if (platforms.includes('gog')) return 'gog';
  if (platforms.includes('itch.io') || platforms.includes('itchio')) return 'itch';
  if (platforms.includes('humble')) return 'humble';
  if (platforms.includes('indiegala')) return 'indiegala';
  return null;
}

function cleanTitle(rawTitle: string): string {
  return rawTitle
    .replace(/\s*\((?:Epic Games|Steam|GOG|itch\.io|Humble|Prime Gaming)[^)]*\)\s*(?:Giveaway)?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseEndDate(endDate?: string): string | null {
  if (!endDate || endDate.toUpperCase() === 'N/A') return null;
  const isoCandidate = endDate.includes('T') ? endDate : `${endDate.replace(' ', 'T')}Z`;
  const ms = Date.parse(isoCandidate);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString();
}

function extractSteamAppId(url: string): string | null {
  const match = url.match(/store\.steampowered\.com\/app\/(\d+)/i);
  return match?.[1] ?? null;
}

function buildDeterministicId(store: StoreId, raw: GamerPowerRaw, targetUrl: string): string {
  if (store === 'steam') {
    const appId = extractSteamAppId(targetUrl);
    if (appId) return `steam:${appId}`;
  }
  if (store === 'epic') {
    const slug = targetUrl.match(/store\.epicgames\.com\/[^/]+\/p\/([^/?#]+)/i)?.[1];
    if (slug) return `epic:${slug}`;
  }
  if (store === 'gog') {
    const slug = targetUrl.match(/gog\.com\/(?:en\/)?game\/([^/?#]+)/i)?.[1];
    if (slug) return `gog:${slug}`;
  }
  return `${store}:gp-${raw.id}`;
}

export async function fetchGamerPowerGiveaways(
  fetchFn: typeof fetch = fetch,
): Promise<FreeGameItem[]> {
  const res = await fetchWithTimeout(fetchFn, GAMERPOWER_GIVEAWAYS_URL);
  if (!res.ok) {
    throw new Error(`GamerPower feed failed with HTTP ${res.status}`);
  }

  const rawList = (await res.json()) as GamerPowerRaw[];
  if (!Array.isArray(rawList)) return [];

  const items: FreeGameItem[] = [];

  for (const raw of rawList) {
    if (raw.status && raw.status.toLowerCase() !== 'active') continue;
    const typeLower = (raw.type ?? '').trim().toLowerCase();
    // Strict constraint: full games and playable DLCs only (exclude Loot, Beta, Early Access keys)
    if (typeLower !== 'game' && typeLower !== 'dlc') continue;

    const store = detectStore(raw);
    if (!store) continue;

    const targetUrl = raw.giveaway_url || raw.open_giveaway_url || '';
    if (!targetUrl) continue;

    const endsAt = parseEndDate(raw.end_date);

    items.push({
      id: buildDeterministicId(store, raw, targetUrl),
      store,
      title: cleanTitle(raw.title),
      url: targetUrl,
      claimUrl: targetUrl,
      imageUrl: raw.thumbnail ?? '',
      kind: endsAt ? 'giveaway' : 'notable_free',
      isDlc: typeLower === 'dlc',
      endsAt,
      worth: raw.worth && raw.worth !== 'N/A' ? raw.worth : 'Free',
      status: 'unclaimed',
    });
  }

  return items;
}
