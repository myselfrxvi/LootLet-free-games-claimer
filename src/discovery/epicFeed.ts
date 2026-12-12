import type { FreeGameItem } from '../shared/types';
import { fetchWithTimeout } from '../shared/http';

const EPIC_FREE_PROMOS_URL =
  'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US';
const EPIC_MOBILE_FREE_URL =
  'https://egs-platform-service.store.epicgames.com/api/v2/public/discover/home?count=10&country=US&locale=en-US&platform=android&store=EGS';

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
    upcomingPromotionalOffers?: Array<{ promotionalOffers?: EpicPromotionalOffer[] }>;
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

    const groups = el.promotions?.promotionalOffers ?? [];
    let activeOffer: EpicPromotionalOffer | undefined;
    if (discountPrice === 0) {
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
    }

    const slug = pickEpicSlug(el);
    const url = slug
      ? `https://store.epicgames.com/en-US/p/${slug}`
      : 'https://store.epicgames.com/en-US/free-games';

    if (activeOffer) {
      items.push({
        id: `epic:${slug || el.id}`,
        store: 'epic',
        title: el.title.trim(),
        url,
        claimUrl: url,
        imageUrl: pickEpicImage(el.keyImages),
        kind: 'giveaway',
        isDlc: el.offerType === 'ADD_ON',
        platform: 'pc',
        endsAt: activeOffer.endDate ?? null,
        worth: el.price?.totalPrice?.fmtPrice?.originalPrice || 'Free',
        offerId: el.id,
        status: 'unclaimed',
      });
      continue;
    }

    // Also surface upcoming 100%-off Epic promotions
    const upcomingGroups = el.promotions?.upcomingPromotionalOffers ?? [];
    let upcomingOffer: EpicPromotionalOffer | undefined;
    for (const group of upcomingGroups) {
      for (const offer of group.promotionalOffers ?? []) {
        if (offer.discountSetting?.discountPercentage !== 0) continue;
        const startMs = offer.startDate ? Date.parse(offer.startDate) : NaN;
        if (!Number.isNaN(startMs) && startMs > nowMs) {
          upcomingOffer = offer;
          break;
        }
      }
      if (upcomingOffer) break;
    }

    if (upcomingOffer) {
      items.push({
        id: `epic:upcoming:${slug || el.id}`,
        store: 'epic',
        title: el.title.trim(),
        url,
        claimUrl: url,
        imageUrl: pickEpicImage(el.keyImages),
        kind: 'upcoming',
        isDlc: el.offerType === 'ADD_ON',
        platform: 'pc',
        startsAt: upcomingOffer.startDate ?? null,
        endsAt: upcomingOffer.endDate ?? null,
        worth: el.price?.totalPrice?.fmtPrice?.originalPrice || 'Free',
        offerId: el.id,
        status: 'unclaimed',
      });
    }
  }

  return items;
}

export async function fetchEpicMobileFreeGames(
  fetchFn: typeof fetch = fetch,
): Promise<FreeGameItem[]> {
  try {
    const res = await fetchWithTimeout(fetchFn, EPIC_MOBILE_FREE_URL, {}, 8000);
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Array<{
        type?: string;
        offers?: Array<{
          id?: string;
          content?: {
            title?: string;
            purchase?: Array<{
              discount?: { discountPercentage?: number };
              priceDisplay?: string;
            }>;
            media?: { card16x9?: { imageSrc?: string } };
          };
        }>;
      }>;
    };

    const items: FreeGameItem[] = [];
    for (const section of json.data ?? []) {
      const titleLower = (section.type ?? '').toLowerCase();
      if (!titleLower.includes('free')) continue;
      for (const offer of section.offers ?? []) {
        const title = offer.content?.title?.trim();
        if (!offer.id || !title) continue;
        items.push({
          id: `epic:mobile-${offer.id}`,
          store: 'epic',
          title: `${title} (Mobile)`,
          url: 'https://store.epicgames.com/en-US/mobile',
          claimUrl: 'https://store.epicgames.com/en-US/mobile',
          imageUrl: offer.content?.media?.card16x9?.imageSrc ?? '',
          kind: 'giveaway',
          isDlc: false,
          platform: 'mobile',
          endsAt: null,
          worth: 'Free Mobile',
          offerId: offer.id,
          status: 'unclaimed',
        });
      }
    }
    return items;
  } catch {
    return [];
  }
}
