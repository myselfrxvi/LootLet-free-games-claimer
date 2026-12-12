import type { FreeGameItem } from '../shared/types';
import { fetchWithTimeout } from '../shared/http';

const EPIC_FREE_PROMOS_URL =
  'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US';

interface EpicPromotionalOffer {
  startDate?: string;
  endDate?: string;
  discountSetting?: {
    discountType?: string;
    discountPercentage?: number;
  };
}

interface EpicCatalogElement {
  id?: string;
  title?: string;
  offerType?: string;
  productSlug?: string;
  urlSlug?: string;
  catalogNs?: {
    mappings?: Array<{ pageSlug?: string; pageType?: string }>;
  };
  offerMappings?: Array<{ pageSlug?: string; pageType?: string }>;
  keyImages?: Array<{ type?: string; url?: string }>;
  price?: {
    totalPrice?: {
      discountPrice?: number;
      fmtPrice?: { originalPrice?: string };
    };
  };
  promotions?: {
    promotionalOffers?: Array<{ promotionalOffers?: EpicPromotionalOffer[] }>;
  };
}

function pickEpicImage(images?: Array<{ type?: string; url?: string }>): string {
  if (!images?.length) return '';
  const preferredTypes = ['OfferImageWide', 'DieselStoreFrontWide', 'Thumbnail', 'OfferImageTall'];
  for (const type of preferredTypes) {
    const match = images.find((img) => img.type === type && img.url);
    if (match?.url) return match.url;
  }
  return images[0]?.url ?? '';
}

function pickEpicSlug(el: EpicCatalogElement): string {
  const nsSlug = el.catalogNs?.mappings?.find((m) => m.pageType === 'productHome' && m.pageSlug)?.pageSlug;
  const offerSlug = el.offerMappings?.find((m) => m.pageSlug)?.pageSlug;
  const raw = nsSlug || offerSlug || el.productSlug || el.urlSlug || '';
  return raw.replace(/^\/+|\/+$/g, '').split('/')[0] ?? '';
}

export async function fetchEpicFreePromotions(
  fetchFn: typeof fetch = fetch,
  now: Date = new Date(),
): Promise<FreeGameItem[]> {
  const res = await fetchWithTimeout(fetchFn, EPIC_FREE_PROMOS_URL);
  if (!res.ok) {
    throw new Error(`Epic feed failed with HTTP ${res.status}`);
  }

  const json = (await res.json()) as {
    data?: { Catalog?: { searchStore?: { elements?: EpicCatalogElement[] } } };
  };
  const elements = json.data?.Catalog?.searchStore?.elements ?? [];
  const nowMs = now.getTime();
  const items: FreeGameItem[] = [];

  for (const el of elements) {
    if (!el.id || !el.title) continue;
    const discountPrice = el.price?.totalPrice?.discountPrice;
    if (discountPrice !== 0) continue;

    const groups = el.promotions?.promotionalOffers ?? [];
    let activeOffer: EpicPromotionalOffer | undefined;
    for (const group of groups) {
      for (const offer of group.promotionalOffers ?? []) {
        if (offer.discountSetting?.discountPercentage !== 0) continue;
        const startMs = offer.startDate ? Date.parse(offer.startDate) : NaN;
        const endMs = offer.endDate ? Date.parse(offer.endDate) : NaN;
        if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && startMs <= nowMs && endMs > nowMs) {
          activeOffer = offer;
          break;
        }
      }
      if (activeOffer) break;
    }

    if (!activeOffer) continue;

    const slug = pickEpicSlug(el);
    const url = slug
      ? `https://store.epicgames.com/en-US/p/${slug}`
      : 'https://store.epicgames.com/en-US/free-games';

    items.push({
      id: `epic:${slug || el.id}`,
      store: 'epic',
      title: el.title.trim(),
      url,
      claimUrl: url,
      imageUrl: pickEpicImage(el.keyImages),
      kind: 'giveaway',
      isDlc: el.offerType === 'ADD_ON',
      endsAt: activeOffer.endDate ?? null,
      worth: el.price?.totalPrice?.fmtPrice?.originalPrice || 'Free',
      offerId: el.id,
      status: 'unclaimed',
    });
  }

  return items;
}
