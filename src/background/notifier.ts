import { loadSettings, loadState, saveSeenIds, type StorageAreaLike } from '../shared/storage';
import type { FreeGameItem, StoreId } from '../shared/types';

export interface NotifierDeps {
  storage?: StorageAreaLike;
  setBadgeText?: (text: string) => Promise<void>;
  createNotification?: (options: { title: string; message: string }) => Promise<void>;
  loggedInStores?: Set<StoreId>;
}

const defaultSetBadgeText = async (text: string): Promise<void> => {
  if (typeof chrome === 'undefined' || !chrome.action?.setBadgeText) return;
  await chrome.action.setBadgeBackgroundColor({ color: '#EA580C' }).catch(() => {});
  await chrome.action.setBadgeText({ text });
};

const defaultCreateNotification = async (options: {
  title: string;
  message: string;
}): Promise<void> => {
  if (typeof chrome === 'undefined' || !chrome.notifications?.create) return;
  const iconUrl = chrome.runtime?.getURL?.('icons/icon128.png') ?? 'icons/icon128.png';
  await chrome.notifications.create(`fgc-${Date.now()}`, {
    type: 'basic',
    iconUrl,
    title: options.title,
    message: options.message,
  });
};

export function countUnclaimedPrimary(
  items: FreeGameItem[],
  includeNotableFree: boolean,
  now: Date = new Date(),
  loggedInStores?: Set<StoreId>,
): FreeGameItem[] {
  const nowMs = now.getTime();
  return items.filter((item) => {
    if (item.kind === 'f2p' || item.kind === 'upcoming') return false;
    if (item.kind === 'notable_free' && !includeNotableFree) return false;
    if (loggedInStores && !loggedInStores.has(item.store)) return false;
    if (item.endsAt) {
      const endMs = Date.parse(item.endsAt);
      if (!Number.isNaN(endMs) && endMs <= nowMs) return false;
    }
    return item.status === 'unclaimed' || item.status === 'needs_action';
  });
}

export async function syncBadgeAndNotify(
  items: FreeGameItem[],
  deps: NotifierDeps = {},
): Promise<void> {
  const storage = deps.storage;
  const setBadgeText = deps.setBadgeText ?? defaultSetBadgeText;
  const createNotification = deps.createNotification ?? defaultCreateNotification;

  const [settings, state] = await Promise.all([loadSettings(storage), loadState(storage)]);
  const primaryActive = countUnclaimedPrimary(
    items,
    settings.includeNotableFree,
    new Date(),
    deps.loggedInStores,
  );

  await setBadgeText(primaryActive.length > 0 ? String(primaryActive.length) : '');

  const seenSet = new Set(state.seenIds);
  const newlyDiscovered = primaryActive.filter((item) => !seenSet.has(item.id));

  if (newlyDiscovered.length > 0) {
    if (settings.notificationsEnabled) {
      const firstTitle = newlyDiscovered[0].title;
      const title =
        newlyDiscovered.length === 1
          ? `LootLet: ${firstTitle}`
          : `LootLet: ${newlyDiscovered.length} New Free Games`;
      const message =
        newlyDiscovered.length === 1
          ? `Claim ${firstTitle} (${newlyDiscovered[0].store.toUpperCase()}) now.`
          : `${firstTitle} and ${newlyDiscovered.length - 1} more free games are ready to claim.`;
      await createNotification({ title, message });
    }
    await saveSeenIds([...state.seenIds, ...newlyDiscovered.map((i) => i.id)], storage);
  }
}
