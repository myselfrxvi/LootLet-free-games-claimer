import { getAdapter } from '../adapters/registry';
import { refreshDiscoveryFeeds } from '../discovery/aggregator';
import {
  loadQueue,
  loadSettings,
  loadState,
  resetStaleClaiming,
  saveF2PItems,
  saveItems,
  saveQueue,
  updateItem,
  type StorageAreaLike,
} from '../shared/storage';
import type { FreeGameItem, StoreAdapter, StoreId } from '../shared/types';
import { syncBadgeAndNotify, type NotifierDeps } from './notifier';

export interface QueueRunnerDeps extends NotifierDeps {
  getAdapterFn?: (store: StoreId) => StoreAdapter;
  fetchFn?: typeof fetch;
  delayMs?: number;
}

export interface QueueRunSummary {
  claimedCount: number;
  alreadyOwnedCount: number;
  needsActionCount: number;
  skippedCount: number;
  failedCount: number;
}

const SILENT_STORE_ORDER: Record<StoreId, number> = {
  steam: 0,
  gog: 1,
  prime: 2,
  itch: 3,
  indiegala: 4,
  epic: 5,
  humble: 6,
};

let activeRunPromise: Promise<QueueRunSummary> | null = null;

export function isQueueCurrentlyRunning(): boolean {
  return activeRunPromise !== null;
}

export async function ensureQueueRecovered(storage?: StorageAreaLike): Promise<void> {
  if (activeRunPromise) return;
  const [queue, state] = await Promise.all([loadQueue(storage), loadState(storage)]);
  const hasStaleItems =
    state.items.some((i) => i.status === 'claiming' || i.status === 'queued') ||
    state.f2pItems.some((i) => i.status === 'claiming' || i.status === 'queued');
  if (queue.isRunning || hasStaleItems) {
    await resetStaleClaiming(storage);
  }
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sortTwoPassItems(items: FreeGameItem[]): FreeGameItem[] {
  return [...items].sort((a, b) => SILENT_STORE_ORDER[a.store] - SILENT_STORE_ORDER[b.store]);
}

function failedStoreSetFromErrors(errors: string[]): { allFailed: boolean; failedStores: Set<StoreId> } {
  const failedStores = new Set<StoreId>();
  let gpFailed = false;
  for (const err of errors) {
    if (err.startsWith('Epic:')) failedStores.add('epic');
    else if (err.startsWith('Steam:')) failedStores.add('steam');
    else if (err.startsWith('GOG:')) failedStores.add('gog');
    else if (err.startsWith('GamerPower:')) gpFailed = true;
  }
  if (gpFailed) {
    failedStores.add('prime');
    failedStores.add('itch');
    failedStores.add('humble');
    failedStores.add('indiegala');
  }
  const allFailed = gpFailed && failedStores.has('epic') && failedStores.has('steam') && failedStores.has('gog');
  return { allFailed, failedStores };
}

export async function runTwoPassClaimQueue(
  request: { mode: 'giveaways' | 'f2p' | 'single'; itemIds?: string[]; silentOnly?: boolean },
  deps: QueueRunnerDeps = {},
): Promise<QueueRunSummary> {
  if (activeRunPromise) {
    return { claimedCount: 0, alreadyOwnedCount: 0, needsActionCount: 0, skippedCount: 0, failedCount: 0 };
  }

  const run = async (): Promise<QueueRunSummary> => {
    const storage = deps.storage;
    const getAdapterFn = deps.getAdapterFn ?? getAdapter;
    const delayMs = deps.delayMs ?? 500;

    await ensureQueueRecovered(storage);

    const [state, settings] = await Promise.all([loadState(storage), loadSettings(storage)]);
    const pool =
      request.mode === 'f2p'
        ? state.f2pItems
        : request.mode === 'single'
          ? [...state.items, ...state.f2pItems]
          : state.items;

    const enabledSet = new Set(settings.enabledStores);
    const candidates = pool.filter((item) => {
      if (item.kind === 'upcoming') return false;
      if (request.itemIds?.length) return request.itemIds.includes(item.id);
      if (!enabledSet.has(item.store)) return false;
      if (request.silentOnly && !getAdapterFn(item.store).supportsDirectClaim) {
        return false;
      }
      if (request.mode === 'giveaways' && item.kind === 'notable_free' && !settings.includeNotableFree) {
        return false;
      }
      return item.status === 'unclaimed' || item.status === 'needs_action' || item.status === 'failed';
    });

    const sessionCache = new Map<StoreId, boolean>();
    const isStoreLoggedIn = async (store: StoreId): Promise<boolean> => {
      if (sessionCache.has(store)) return sessionCache.get(store)!;
      try {
        const session = await getAdapterFn(store).checkSession({ fetchFn: deps.fetchFn });
        sessionCache.set(store, session.loggedIn);
        return session.loggedIn;
      } catch {
        sessionCache.set(store, false);
        return false;
      }
    };

    const ordered = sortTwoPassItems(candidates);
    const pendingIds = ordered.map((i) => i.id);

    await saveQueue(
      {
        isRunning: true,
        mode: request.mode,
        currentItemId: ordered[0]?.id ?? null,
        pendingIds,
        lastRunAt: new Date().toISOString(),
      },
      storage,
    );

    const summary: QueueRunSummary = {
      claimedCount: 0,
      alreadyOwnedCount: 0,
      needsActionCount: 0,
      skippedCount: 0,
      failedCount: 0,
    };

    try {
      for (let idx = 0; idx < ordered.length; idx++) {
        const item = ordered[idx];

        // Check login status first during batch runs; skip signed-out stores instead of flooding Action
        if (request.mode !== 'single') {
          const loggedIn = await isStoreLoggedIn(item.store);
          if (!loggedIn) {
            continue;
          }
        }

        await saveQueue(
          {
            isRunning: true,
            mode: request.mode,
            currentItemId: item.id,
            pendingIds: ordered.slice(idx).map((i) => i.id),
            lastRunAt: new Date().toISOString(),
          },
          storage,
        );

        await updateItem(item.id, { status: 'claiming', actionReason: undefined }, storage);

        const adapter = getAdapterFn(item.store);
        let result;
        try {
          result = await adapter.claimDirect(item, { fetchFn: deps.fetchFn });
        } catch (err) {
          result = {
            status: 'failed' as const,
            actionReason: err instanceof Error ? err.message : 'Claim failed',
          };
        }

        await updateItem(
          item.id,
          {
            status: result.status,
            actionReason: result.actionReason,
            redeemCode: result.redeemCode ?? item.redeemCode,
            redeemStore: result.redeemStore ?? item.redeemStore,
            redeemUrl: result.redeemUrl ?? item.redeemUrl,
            redeemStatus: result.redeemStatus ?? item.redeemStatus,
            claimedAt: result.status === 'claimed' ? new Date().toISOString() : item.claimedAt,
          },
          storage,
        );

        if (result.status === 'claimed') summary.claimedCount++;
        else if (result.status === 'already_owned') summary.alreadyOwnedCount++;
        else if (result.status === 'needs_action') summary.needsActionCount++;
        else if (result.status === 'skipped') summary.skippedCount++;
        else if (result.status === 'failed') summary.failedCount++;

        if (idx < ordered.length - 1) {
          await sleep(delayMs);
        }
      }
    } finally {
      await saveQueue(
        {
          isRunning: false,
          mode: request.mode,
          currentItemId: null,
          pendingIds: [],
          lastRunAt: new Date().toISOString(),
        },
        storage,
      );
    }

    if (request.mode !== 'f2p') {
      const updatedState = await loadState(storage);
      await syncBadgeAndNotify(updatedState.items, deps);
    }

    return summary;
  };

  activeRunPromise = run().finally(() => {
    activeRunPromise = null;
  });
  return activeRunPromise;
}

export async function refreshAndSync(deps: QueueRunnerDeps = {}): Promise<void> {
  const storage = deps.storage;
  await ensureQueueRecovered(storage);

  const now = new Date();
  const nowMs = now.getTime();
  const [settings, currentState] = await Promise.all([loadSettings(storage), loadState(storage)]);
  const { primary, f2p, errors } = await refreshDiscoveryFeeds({
    enabledStores: settings.enabledStores,
    includeNotableFree: settings.includeNotableFree,
    skipDlcs: settings.skipDlcs,
    minSteamReviewPercent: settings.minSteamReviewPercent,
    includeEpicMobile: settings.includeEpicMobile,
    fetchFn: deps.fetchFn,
    now,
  });

  // Preserve unexpired existing items for any store whose feed failed transiently
  const { failedStores } = failedStoreSetFromErrors(errors);
  const incomingIds = new Set(primary.map((i) => i.id));
  const preservedUnexpired = currentState.items.filter((existing) => {
    if (incomingIds.has(existing.id)) return false;
    if (!failedStores.has(existing.store)) return false;
    if (existing.endsAt) {
      const endMs = Date.parse(existing.endsAt);
      if (!Number.isNaN(endMs) && endMs <= nowMs) return false;
    }
    return true;
  });

  const mergedPrimary = await saveItems([...primary, ...preservedUnexpired], storage, {
    lastRefreshedAt: now.toISOString(),
    discoveryErrors: errors,
  });

  const existingCustomF2P = currentState.f2pItems.filter(
    (item) => !f2p.some((curated) => curated.id === item.id),
  );
  await saveF2PItems([...f2p, ...existingCustomF2P], storage);

  const getAdapterFn = deps.getAdapterFn ?? getAdapter;
  const loggedInStores = new Set<StoreId>();
  await Promise.all(
    settings.enabledStores.map(async (store) => {
      try {
        const sess = await getAdapterFn(store).checkSession({ fetchFn: deps.fetchFn });
        if (sess.loggedIn) loggedInStores.add(store);
      } catch {
        // Store treated as signed out
      }
    }),
  );

  if (settings.autoClaimDirect) {
    await runTwoPassClaimQueue({ mode: 'giveaways', silentOnly: true }, deps);
    const updatedAfterAuto = await loadState(storage);
    await syncBadgeAndNotify(updatedAfterAuto.items, { ...deps, loggedInStores });
    return;
  }

  await syncBadgeAndNotify(mergedPrimary, { ...deps, loggedInStores });
}
