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
  epic: 3,
  itch: 4,
  humble: 5,
};

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sortTwoPassItems(items: FreeGameItem[]): FreeGameItem[] {
  return [...items].sort((a, b) => SILENT_STORE_ORDER[a.store] - SILENT_STORE_ORDER[b.store]);
}

export async function runTwoPassClaimQueue(
  request: { mode: 'giveaways' | 'f2p' | 'single'; itemIds?: string[] },
  deps: QueueRunnerDeps = {},
): Promise<QueueRunSummary> {
  const storage = deps.storage;
  const getAdapterFn = deps.getAdapterFn ?? getAdapter;
  const delayMs = deps.delayMs ?? 500;

  const existingQueue = await loadQueue(storage);
  if (existingQueue.isRunning) {
    return { claimedCount: 0, alreadyOwnedCount: 0, needsActionCount: 0, skippedCount: 0, failedCount: 0 };
  }

  const [state, settings] = await Promise.all([loadState(storage), loadSettings(storage)]);
  const pool = request.mode === 'f2p' ? state.f2pItems : request.mode === 'single' ? [...state.items, ...state.f2pItems] : state.items;

  const enabledSet = new Set(settings.enabledStores);
  const candidates = pool.filter((item) => {
    if (request.itemIds?.length) return request.itemIds.includes(item.id);
    if (!enabledSet.has(item.store)) return false;
    if (request.mode === 'giveaways' && item.kind === 'notable_free' && !settings.includeNotableFree) {
      return false;
    }
    return item.status === 'unclaimed' || item.status === 'needs_action' || item.status === 'failed';
  });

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
}

export async function refreshAndSync(deps: QueueRunnerDeps = {}): Promise<void> {
  const storage = deps.storage;
  await resetStaleClaiming(storage);

  const [settings, currentState] = await Promise.all([loadSettings(storage), loadState(storage)]);
  const { primary, f2p, errors } = await refreshDiscoveryFeeds({
    enabledStores: settings.enabledStores,
    includeNotableFree: settings.includeNotableFree,
    fetchFn: deps.fetchFn,
  });

  const mergedPrimary = await saveItems(primary, storage, {
    lastRefreshedAt: new Date().toISOString(),
    discoveryErrors: errors,
  });

  // Preserve any user-added custom F2P items alongside refreshed curated entries
  const existingCustomF2P = currentState.f2pItems.filter(
    (item) => !f2p.some((curated) => curated.id === item.id),
  );
  await saveF2PItems([...f2p, ...existingCustomF2P], storage);

  await syncBadgeAndNotify(mergedPrimary, deps);
}
