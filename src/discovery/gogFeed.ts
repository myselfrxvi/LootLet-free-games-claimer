import type { FreeGameItem } from '../shared/types';
import { fetchWithTimeout } from '../shared/http';

const GOG_HOME_URL = 'https://www.gog.com/en';

export async function fetchGogFreePromotions(
  fetchFn: typeof fetch = fetch,
): Promise<FreeGameItem[]> {
  const res = await fetchWithTimeout(fetchFn, GOG_HOME_URL);
  if (!res.ok) {
    throw new Error(`GOG feed failed with HTTP ${res.status}`);
  }

  const html = await res.text();
  if (!html.includes('giveaway') && !html.includes('Giveaway')) {
    return [];
  }

  const bannerMatch = html.match(
    /giveaway__title[^>]*>([^<]+)<[\s\S]{0,600}?href="(https:\/\/www\.gog\.com[^"]*\/game\/[^"]+)"/i,
  );
  if (!bannerMatch) {
    return [];
  }

  const title = bannerMatch[1].trim();
  const url = bannerMatch[2].trim();
  const slug = (url.split('/game/')[1]?.split(/[?#]/)[0] ?? '').replace(/\/+$/, '') || 'giveaway';

  return [
    {
      id: `gog:${slug}`,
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
    },
  ];
}
