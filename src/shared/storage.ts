import {
  ALL_STORES,
  type ClaimStatus,
  type FreeGameItem,
  type PersistedState,
  type QueueState,
  type UserSettings,
} from './types';

export interface StorageAreaLike {
  get(keys?: string | string[] | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  clear?(): Promise<void>;
}

const STORAGE_KEYS = {
  items: 'fgc_items',
  f2pItems: 'fgc_f2p_items',
  seenIds: 'fgc_seen_ids',
  lastRefreshedAt: 'fgc_last_refreshed_at',
  discoveryErrors: 'fgc_discovery_errors',
  settings: 'fgc_settings',
  queue: 'fgc_queue',
} as const;

export const DEFAULT_SETTINGS: UserSettings = {
  enabledStores: [...ALL_STORES],
  pollIntervalMinutes: 60,
  notificationsEnabled: true,
  includeNotableFree: true,
};

export const DEFAULT_QUEUE: QueueState = {
  isRunning: false,
  mode: 'giveaways',
  currentItemId: null,
  pendingIds: [],
  lastRunAt: null,
};

const PRESERVED_STATUSES = new Set<ClaimStatus>([
  'claimed',
  'already_owned',
  'skipped',
]);

function getDefaultStorage(): StorageAreaLike {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    return chrome.storage.local;
  }
  throw new Error('chrome.storage.local is not available in this environment');
}

function mergeDiscoveredItems(
  existing: FreeGameItem[],
  incoming: FreeGameItem[],
): FreeGameItem[] {
  const existingById = new Map(existing.map((item) => [item.id, item]));
  const merged: FreeGameItem[] = [];

  for (const next of incoming) {
    const prev = existingById.get(next.id);
    if (!prev) {
      merged.push(next);
      continue;
    }

    const preserveStatus = PRESERVED_STATUSES.has(prev.status);
    merged.push({
      ...next,
      status: preserveStatus ? prev.status : next.status === 'unclaimed' && prev.status === 'needs_action' ? prev.status : next.status,
      actionReason: preserveStatus || prev.status === 'needs_action' ? prev.actionReason : next.actionReason,
      redeemCode: prev.redeemCode ?? next.redeemCode,
      redeemStore: prev.redeemStore ?? next.redeemStore,
      redeemUrl: prev.redeemUrl ?? next.redeemUrl,
      claimedAt: prev.claimedAt ?? next.claimedAt,
      subIds: next.subIds?.length ? next.subIds : prev.subIds,
    });
  }

  return merged;
}

export async function loadSettings(storage: StorageAreaLike = getDefaultStorage()): Promise<UserSettings> {
  const data = await storage.get(STORAGE_KEYS.settings);
  const raw = data[STORAGE_KEYS.settings] as Partial<UserSettings> | undefined;
  return {
    enabledStores: Array.isArray(raw?.enabledStores) ? raw.enabledStores : [...DEFAULT_SETTINGS.enabledStores],
    pollIntervalMinutes:
      typeof raw?.pollIntervalMinutes === 'number'
        ? raw.pollIntervalMinutes
        : DEFAULT_SETTINGS.pollIntervalMinutes,
    notificationsEnabled:
      typeof raw?.notificationsEnabled === 'boolean'
        ? raw.notificationsEnabled
        : DEFAULT_SETTINGS.notificationsEnabled,
    includeNotableFree:
      typeof raw?.includeNotableFree === 'boolean'
        ? raw.includeNotableFree
        : DEFAULT_SETTINGS.includeNotableFree,
  };
}

export async function saveSettings(
  patch: Partial<UserSettings>,
  storage: StorageAreaLike = getDefaultStorage(),
): Promise<UserSettings> {
  const current = await loadSettings(storage);
  const next: UserSettings = {
    ...current,
    ...patch,
  };
  await storage.set({ [STORAGE_KEYS.settings]: next });
  return next;
}

export async function loadQueue(storage: StorageAreaLike = getDefaultStorage()): Promise<QueueState> {
  const data = await storage.get(STORAGE_KEYS.queue);
  const raw = data[STORAGE_KEYS.queue] as Partial<QueueState> | undefined;
  return {
    ...DEFAULT_QUEUE,
    ...raw,
    pendingIds: Array.isArray(raw?.pendingIds) ? raw.pendingIds : [],
  };
}

export async function saveQueue(
  queue: QueueState,
  storage: StorageAreaLike = getDefaultStorage(),
): Promise<void> {
  await storage.set({ [STORAGE_KEYS.queue]: queue });
}

export async function loadState(storage: StorageAreaLike = getDefaultStorage()): Promise<PersistedState> {
  const data = await storage.get([
    STORAGE_KEYS.items,
    STORAGE_KEYS.f2pItems,
    STORAGE_KEYS.seenIds,
    STORAGE_KEYS.lastRefreshedAt,
    STORAGE_KEYS.discoveryErrors,
  ]);
  return {
    items: Array.isArray(data[STORAGE_KEYS.items]) ? (data[STORAGE_KEYS.items] as FreeGameItem[]) : [],
    f2pItems: Array.isArray(data[STORAGE_KEYS.f2pItems])
      ? (data[STORAGE_KEYS.f2pItems] as FreeGameItem[])
      : [],
    seenIds: Array.isArray(data[STORAGE_KEYS.seenIds]) ? (data[STORAGE_KEYS.seenIds] as string[]) : [],
    lastRefreshedAt:
      typeof data[STORAGE_KEYS.lastRefreshedAt] === 'string'
        ? (data[STORAGE_KEYS.lastRefreshedAt] as string)
        : null,
    discoveryErrors: Array.isArray(data[STORAGE_KEYS.discoveryErrors])
      ? (data[STORAGE_KEYS.discoveryErrors] as string[])
      : [],
  };
}

export async function saveItems(
  incoming: FreeGameItem[],
  storage: StorageAreaLike = getDefaultStorage(),
  meta?: { lastRefreshedAt?: string; discoveryErrors?: string[]; seenIds?: string[] },
): Promise<FreeGameItem[]> {
  const current = await loadState(storage);
  const merged = mergeDiscoveredItems(current.items, incoming);
  const payload: Record<string, unknown> = {
    [STORAGE_KEYS.items]: merged,
  };
  if (meta?.lastRefreshedAt !== undefined) {
    payload[STORAGE_KEYS.lastRefreshedAt] = meta.lastRefreshedAt;
  }
  if (meta?.discoveryErrors !== undefined) {
    payload[STORAGE_KEYS.discoveryErrors] = meta.discoveryErrors;
  }
  if (meta?.seenIds !== undefined) {
    payload[STORAGE_KEYS.seenIds] = meta.seenIds;
  }
  await storage.set(payload);
  return merged;
}

export async function saveF2PItems(
  incoming: FreeGameItem[],
  storage: StorageAreaLike = getDefaultStorage(),
): Promise<FreeGameItem[]> {
  const current = await loadState(storage);
  const merged = mergeDiscoveredItems(current.f2pItems, incoming);
  await storage.set({ [STORAGE_KEYS.f2pItems]: merged });
  return merged;
}

export async function saveSeenIds(
  seenIds: string[],
  storage: StorageAreaLike = getDefaultStorage(),
): Promise<void> {
  await storage.set({ [STORAGE_KEYS.seenIds]: Array.from(new Set(seenIds)) });
}

export async function updateItem(
  id: string,
  patch: Partial<FreeGameItem>,
  storage: StorageAreaLike = getDefaultStorage(),
): Promise<FreeGameItem | null> {
  const state = await loadState(storage);
  let updated: FreeGameItem | null = null;

  const nextItems = state.items.map((item) => {
    if (item.id !== id) return item;
    updated = { ...item, ...patch };
    return updated;
  });

  if (updated) {
    await storage.set({ [STORAGE_KEYS.items]: nextItems });
    return updated;
  }

  const nextF2P = state.f2pItems.map((item) => {
    if (item.id !== id) return item;
    updated = { ...item, ...patch };
    return updated;
  });

  if (updated) {
    await storage.set({ [STORAGE_KEYS.f2pItems]: nextF2P });
  }
  return updated;
}

export async function resetStaleClaiming(
  storage: StorageAreaLike = getDefaultStorage(),
): Promise<void> {
  const [state, queue] = await Promise.all([loadState(storage), loadQueue(storage)]);
  const resetList = (list: FreeGameItem[]) =>
    list.map((item) =>
      item.status === 'claiming' || item.status === 'queued'
        ? { ...item, status: 'unclaimed' as const }
        : item,
    );

  await storage.set({
    [STORAGE_KEYS.items]: resetList(state.items),
    [STORAGE_KEYS.f2pItems]: resetList(state.f2pItems),
    [STORAGE_KEYS.queue]: {
      ...queue,
      isRunning: false,
      currentItemId: null,
      pendingIds: [],
    },
  });
}

export async function clearDiscoveryCache(
  storage: StorageAreaLike = getDefaultStorage(),
): Promise<void> {
  await storage.set({
    [STORAGE_KEYS.items]: [],
    [STORAGE_KEYS.seenIds]: [],
    [STORAGE_KEYS.lastRefreshedAt]: null,
    [STORAGE_KEYS.discoveryErrors]: [],
  });
}
