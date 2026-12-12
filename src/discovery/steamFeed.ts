import type { FreeGameItem } from '../shared/types';
import { fetchWithTimeout } from '../shared/http';

const STEAM_FREE_PROMOS_URL =
  'https://store.steampowered.com/search/results/?maxprice=free&category1=998&specials=1&ndl=1&json=1';

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

export async function fetchSteamFreePromotions(
  fetchFn: typeof fetch = fetch,
): Promise<FreeGameItem[]> {
  const res = await fetchWithTimeout(fetchFn, STEAM_FREE_PROMOS_URL);
  if (!res.ok) {
    throw new Error(`Steam feed failed with HTTP ${res.status}`);
  }

  const json = (await res.json()) as { success?: number; results_html?: string };
  const html = json.results_html ?? '';
  if (!html.trim()) return [];

  const items: FreeGameItem[] = [];
  const rowRegex = /<a\b[^>]*data-ds-appid="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;

  for (const match of html.matchAll(rowRegex)) {
    const rawAppId = match[1]?.split(',')[0]?.trim();
    const block = match[2] ?? '';
    if (!rawAppId || !/^\d+$/.test(rawAppId)) continue;

    const titleMatch = block.match(/<span[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    const imgMatch = block.match(/<img[^>]*src="([^"]+)"/i);
    const priceMatch = block.match(/<div[^>]*class="[^"]*discount_original_price[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const reviewMatch = block.match(/data-tooltip-html="[^"]*?(\d+)%\s+of\s+the/i);

    const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '')) : '';
    if (!title) continue;

    const storeUrl = `https://store.steampowered.com/app/${rawAppId}/`;
    const subIdMatch = match[0].match(/data-ds-packageid="(\d+)"/i);
    const reviewPercent = reviewMatch?.[1] ? Number(reviewMatch[1]) : undefined;

    items.push({
      id: `steam:${rawAppId}`,
      store: 'steam',
      title,
      url: storeUrl,
      claimUrl: storeUrl,
      imageUrl: imgMatch?.[1] ?? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${rawAppId}/header.jpg`,
      kind: 'giveaway',
      isDlc: false,
      endsAt: null,
      worth: priceMatch ? decodeHtmlEntities(priceMatch[1].replace(/<[^>]+>/g, '')) : '100% Off',
      reviewPercent,
      subIds: subIdMatch?.[1] ? [subIdMatch[1]] : undefined,
      status: 'unclaimed',
    });
  }

  return items;
}
