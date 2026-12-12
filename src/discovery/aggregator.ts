import type { FreeGameItem, StoreId } from '../shared/types';
import { fetchEpicFreePromotions, fetchEpicMobileFreeGames } from './epicFeed';
import { getF2PVaultCatalog } from './f2pCatalog';
import { fetchGamerPowerGiveaways } from './gamerpower';
import { fetchGogFreePromotions } from './gogFeed';
import { fetchSteamFreePromotions } from './steamFeed';

export interface DiscoveryRefreshOptions {
  enabledStores: StoreId[];
  includeNotableFree: boolean;
  skipDlcs?: boolean;
  minSteamReviewPercent?: number;
  includeEpicMobile?: boolean;
  fetchFn?: typeof fetch;
  now?: Date;
}

export interface DiscoveryRefreshResult {
  primary: FreeGameItem[];
  f2p: FreeGameItem[];
  errors: string[];
}

function normalizeTitleKey(item: FreeGameItem): string {
  const titleSlug = item.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return `${item.store}::${titleSlug}`;
}

export async function refreshDiscoveryFeeds(
  options: DiscoveryRefreshOptions,
): Promise<DiscoveryRefreshResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const enabledSet = new Set<StoreId>(options.enabledStores);
  const errors: string[] = [];

  const nativeTasks: Array<Promise<FreeGameItem[]>> = [];
  if (enabledSet.has('epic')) {
    nativeTasks.push(
      fetchEpicFreePromotions(fetchFn, now).catch((err) => {
        errors.push(`Epic: ${err instanceof Error ? err.message : String(err)}`);
        return [];
      }),
    );
    if (options.includeEpicMobile) {
      nativeTasks.push(fetchEpicMobileFreeGames(fetchFn).catch(() => []));
    }
  }
  if (enabledSet.has('steam')) {
    nativeTasks.push(
      fetchSteamFreePromotions(fetchFn).catch((err) => {
        errors.push(`Steam: ${err instanceof Error ? err.message : String(err)}`);
        return [];
      }),
    );
  }
  if (enabledSet.has('gog')) {
    nativeTasks.push(
      fetchGogFreePromotions(fetchFn).catch((err) => {
        errors.push(`GOG: ${err instanceof Error ? err.message : String(err)}`);
        return [];
      }),
    );
  }

  const gpTask = fetchGamerPowerGiveaways(fetchFn).catch((err) => {
    errors.push(`GamerPower: ${err instanceof Error ? err.message : String(err)}`);
    return [] as FreeGameItem[];
  });

  const [nativeGroups, gpItems] = await Promise.all([Promise.all(nativeTasks), gpTask]);

  const dedupedById = new Map<string, FreeGameItem>();
  const seenKeys = new Map<string, string>();

  const ingest = (item: FreeGameItem, preferExisting: boolean) => {
    if (!enabledSet.has(item.store)) return;
    if (item.kind === 'notable_free' && !options.includeNotableFree) return;
    if (options.skipDlcs && item.isDlc) return;
    if (
      item.store === 'steam' &&
      options.minSteamReviewPercent &&
      options.minSteamReviewPercent > 0 &&
      typeof item.reviewPercent === 'number' &&
      item.reviewPercent < options.minSteamReviewPercent
    ) {
      return;
    }
    if (item.endsAt) {
      const endMs = Date.parse(item.endsAt);
      if (!Number.isNaN(endMs) && endMs <= nowMs) return;
    }

    const titleKey = normalizeTitleKey(item);
    const existingIdForTitle = seenKeys.get(titleKey);
    const targetId = existingIdForTitle ?? item.id;

    if (dedupedById.has(targetId) && preferExisting) {
      const prev = dedupedById.get(targetId)!;
      // Enrich missing fields (e.g. imageUrl, endsAt, worth, subIds) without overwriting native title
      dedupedById.set(targetId, {
        ...prev,
        imageUrl: prev.imageUrl || item.imageUrl,
        endsAt: prev.endsAt ?? item.endsAt,
        worth:
          prev.worth !== 'Free' && prev.worth !== '100% Off' && prev.worth !== 'Giveaway'
            ? prev.worth
            : item.worth,
        subIds: prev.subIds?.length ? prev.subIds : item.subIds,
      });
      return;
    }

    dedupedById.set(targetId, item);
    seenKeys.set(titleKey, targetId);
  };

  // Native feeds take precedence over aggregated GamerPower entries
  for (const group of nativeGroups) {
    for (const item of group) ingest(item, true);
  }
  for (const item of gpItems) {
    ingest(item, true);
  }

  return {
    primary: Array.from(dedupedById.values()),
    f2p: getF2PVaultCatalog(),
    errors,
  };
}
