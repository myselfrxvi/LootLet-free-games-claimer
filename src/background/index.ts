import { getAdapter } from '../adapters/registry';
import { createCustomSteamF2PItem } from '../discovery/f2pCatalog';
import { ALL_STORES, type SessionStatus } from '../shared/types';
import { hasStorePermission } from '../shared/permissions';
import { passSteamAgeCheckInMainWorld, registerSteamKeyInMainWorld } from '../content/steamHelpers';
import { withEpicEnglishLocale } from '../content/epicClaimer';
import {
  clearDiscoveryCache,
  loadQueue,
  loadSettings,
  loadState,
  resetStaleClaiming,
  saveF2PItems,
  saveItems,
  saveSettings,
  updateItem,
} from '../shared/storage';
import type { ActiveTabClaimContext, RuntimeMessage, StateSnapshot } from '../shared/messaging';
import { syncBadgeAndNotify } from './notifier';
import { ensureQueueRecovered, refreshAndSync, runTwoPassClaimQueue } from './queueRunner';

const POLL_ALARM_NAME = 'fgc_poll_feeds';
const TAB_CONTEXT_KEY = 'fgc_active_tab_claims';
const QUIET_QUEUE_KEY = 'fgc_quiet_pending_ids';
const MAX_CONCURRENT_QUIET_TABS = 2;
let keepAliveTimer: ReturnType<typeof setInterval> | null = null;

function syncQuietKeepAlive(hasActiveQuietTabs: boolean): void {
  if (hasActiveQuietTabs && keepAliveTimer === null) {
    keepAliveTimer = setInterval(() => {
      void chrome.tabs.query({ active: true }).catch(() => {});
    }, 20_000);
  } else if (!hasActiveQuietTabs && keepAliveTimer !== null) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
}

interface StoredTabClaimEntry {
  itemId: string;
  claimUrl: string;
  awaitingLogin: boolean;
  autoCloseOnClaim: boolean;
}

async function getTabClaimMap(): Promise<Record<string, StoredTabClaimEntry>> {
  const data = await chrome.storage.local.get(TAB_CONTEXT_KEY);
  const raw = data[TAB_CONTEXT_KEY];
  if (!raw || typeof raw !== 'object') return {};
  return raw as Record<string, StoredTabClaimEntry>;
}

async function setTabClaimEntry(tabId: number, entry: StoredTabClaimEntry): Promise<void> {
  const map = await getTabClaimMap();
  map[String(tabId)] = entry;
  await chrome.storage.local.set({ [TAB_CONTEXT_KEY]: map });
}

async function removeTabClaimItem(tabId: number): Promise<void> {
  const map = await getTabClaimMap();
  delete map[String(tabId)];
  await chrome.storage.local.set({ [TAB_CONTEXT_KEY]: map });
}

async function getQuietPendingIds(): Promise<string[]> {
  const data = await chrome.storage.local.get(QUIET_QUEUE_KEY);
  const raw = data[QUIET_QUEUE_KEY];
  return Array.isArray(raw) ? (raw as string[]) : [];
}

async function setQuietPendingIds(ids: string[]): Promise<void> {
  await chrome.storage.local.set({ [QUIET_QUEUE_KEY]: ids });
}

async function pumpQuietTabQueue(): Promise<void> {
  const settings = await loadSettings();
  if (!settings.quietTabClaiming) return;

  const [pendingIds, tabMap] = await Promise.all([getQuietPendingIds(), getTabClaimMap()]);
  const activeQuietCount = Object.values(tabMap).filter((e) => e.autoCloseOnClaim).length;
  syncQuietKeepAlive(activeQuietCount > 0 || pendingIds.length > 0);
  if (!pendingIds.length) return;

  const slots = Math.max(0, MAX_CONCURRENT_QUIET_TABS - activeQuietCount);
  if (slots === 0) return;

  const toLaunch = pendingIds.slice(0, slots);
  const remaining = pendingIds.slice(slots);
  await setQuietPendingIds(remaining);

  for (let i = 0; i < toLaunch.length; i++) {
    if (i > 0) {
      const staggerMs = 1500 + Math.floor(Math.random() * 1500);
      await new Promise((r) => setTimeout(r, staggerMs));
    }
    await openActionTabForItem(toLaunch[i], { active: false, autoCloseOnClaim: true });
  }
}

async function configurePollAlarm(): Promise<void> {
  const settings = await loadSettings();
  await chrome.alarms.clear(POLL_ALARM_NAME);
  if (settings.pollIntervalMinutes > 0) {
    await chrome.alarms.create(POLL_ALARM_NAME, {
      periodInMinutes: Math.max(15, settings.pollIntervalMinutes),
    });
  }
}

async function checkAllStoreSessions(): Promise<SessionStatus[]> {
  return Promise.all(
    ALL_STORES.map(async (store) => {
      const adapter = getAdapter(store);
      const permitted = await hasStorePermission(store);
      if (!permitted) {
        return { store, loggedIn: false, loginUrl: adapter.loginUrl };
      }
      return adapter.checkSession();
    }),
  );
}

async function openActionTabForItem(
  itemId: string,
  options: { active?: boolean; autoCloseOnClaim?: boolean } = {},
): Promise<number | null> {
  const state = await loadState();
  const item =
    state.items.find((i) => i.id === itemId) ?? state.f2pItems.find((i) => i.id === itemId);
  if (!item) return null;

  const active = options.active ?? true;
  const autoCloseOnClaim = options.autoCloseOnClaim ?? false;

  // Reuse an already-open tab for the same item if it still exists
  const map = await getTabClaimMap();
  for (const [tabIdStr, entry] of Object.entries(map)) {
    if (entry.itemId !== item.id) continue;
    const existingTabId = Number(tabIdStr);
    const existingTab = await chrome.tabs.get(existingTabId).catch(() => null);
    if (existingTab?.id !== undefined) {
      if (active) {
        await chrome.tabs.update(existingTab.id, { active: true });
        if (existingTab.windowId !== undefined) {
          await chrome.windows.update(existingTab.windowId, { focused: true }).catch(() => {});
        }
      }
      return existingTab.id;
    }
    await removeTabClaimItem(existingTabId);
  }

  const adapter = getAdapter(item.store);
  const session = await adapter.checkSession();
  const rawClaimUrl = item.redeemUrl || item.claimUrl || item.url;
  const claimUrl = item.store === 'epic' ? withEpicEnglishLocale(rawClaimUrl) : rawClaimUrl;
  const awaitingLogin = !session.loggedIn;
  const targetUrl = awaitingLogin ? session.loginUrl : claimUrl;

  // Never open a background tab if login is needed; open active only when user requested
  if (!active && awaitingLogin) {
    return null;
  }

  const tab = await chrome.tabs.create({ url: targetUrl, active });
  if (tab.id !== undefined) {
    await setTabClaimEntry(tab.id, {
      itemId: item.id,
      claimUrl,
      awaitingLogin,
      autoCloseOnClaim,
    });
    return tab.id;
  }
  return null;
}

async function buildSnapshot(): Promise<StateSnapshot> {
  await ensureQueueRecovered();
  const [state, settings, queue, sessions] = await Promise.all([
    loadState(),
    loadSettings(),
    loadQueue(),
    checkAllStoreSessions(),
  ]);
  return { state, settings, queue, sessions };
}

chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    await configurePollAlarm();
    await refreshAndSync();
  })();
});

chrome.runtime.onStartup.addListener(() => {
  void (async () => {
    await resetStaleClaiming();
    await configurePollAlarm();
    await refreshAndSync();
  })();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === POLL_ALARM_NAME) {
    void refreshAndSync();
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void (async () => {
    await removeTabClaimItem(tabId);
    await pumpQuietTabQueue();
  })();
});

chrome.notifications.onClicked.addListener(() => {
  void chrome.tabs.create({ url: chrome.runtime.getURL('src/popup/index.html') });
});

chrome.runtime.onMessage.addListener((message: RuntimeMessage, sender, sendResponse) => {
  void (async () => {
    switch (message.type) {
      case 'GET_STATE': {
        sendResponse(await buildSnapshot());
        return;
      }
      case 'REFRESH_FEEDS': {
        await refreshAndSync();
        sendResponse(await buildSnapshot());
        return;
      }
      case 'START_CLAIM_ALL': {
        const summary = await runTwoPassClaimQueue({ mode: 'giveaways' });
        const snap = await buildSnapshot();
        let quietTabsQueued = 0;
        if (snap.settings.quietTabClaiming) {
          const loggedInSet = new Set(
            snap.sessions.filter((s) => s.loggedIn).map((s) => s.store),
          );
          const seenUrls = new Set<string>();
          const quietIds = snap.state.items
            .filter((i) => {
              if (i.status !== 'needs_action' || i.kind === 'upcoming' || !loggedInSet.has(i.store)) {
                return false;
              }
              const target = i.redeemUrl || i.claimUrl || i.url;
              if (target.includes('gog.com/en/checkout')) {
                if (seenUrls.has(target)) return false;
                seenUrls.add(target);
              }
              return true;
            })
            .map((i) => i.id);
          quietTabsQueued = quietIds.length;
          if (quietIds.length > 0) {
            await setQuietPendingIds(quietIds);
            await pumpQuietTabQueue();
          }
        }
        sendResponse({ summary, quietTabsQueued, ...snap });
        return;
      }
      case 'START_F2P_VAULT': {
        const summary = await runTwoPassClaimQueue({ mode: 'f2p', itemIds: message.itemIds });
        const snap = await buildSnapshot();
        if (snap.settings.quietTabClaiming) {
          const loggedInSet = new Set(
            snap.sessions.filter((s) => s.loggedIn).map((s) => s.store),
          );
          const quietIds = snap.state.f2pItems
            .filter((i) => i.status === 'needs_action' && loggedInSet.has(i.store))
            .map((i) => i.id);
          if (quietIds.length > 0) {
            await setQuietPendingIds(quietIds);
            await pumpQuietTabQueue();
          }
        }
        sendResponse({ summary, ...snap });
        return;
      }
      case 'CLAIM_ONE': {
        const summary = await runTwoPassClaimQueue({ mode: 'single', itemIds: [message.itemId] });
        const snap = await buildSnapshot();
        const item =
          snap.state.items.find((i) => i.id === message.itemId) ??
          snap.state.f2pItems.find((i) => i.id === message.itemId);
        // Single-item click opens interactive tab directly if silent claim needs user action
        if (item?.status === 'needs_action') {
          await openActionTabForItem(item.id);
        }
        sendResponse({ summary, ...snap });
        return;
      }
      case 'ADD_CUSTOM_F2P': {
        const custom = createCustomSteamF2PItem(message.appOrSubId, message.title);
        if (custom) {
          const state = await loadState();
          const withoutDup = state.f2pItems.filter((i) => i.id !== custom.id);
          await saveF2PItems([...withoutDup, custom]);
        }
        sendResponse(await buildSnapshot());
        return;
      }
      case 'OPEN_ACTION_TAB': {
        await openActionTabForItem(message.itemId);
        sendResponse({ ok: true });
        return;
      }
      case 'OPEN_NEXT_ACTION_TAB': {
        const state = await loadState();
        const nextPending = state.items.find((i) => i.status === 'needs_action');
        if (nextPending) {
          await openActionTabForItem(nextPending.id);
        }
        sendResponse({ openedItemId: nextPending?.id ?? null });
        return;
      }
      case 'OPEN_BATCH_ACTION_TABS': {
        const state = await loadState();
        const limit = message.limit ?? 5;
        const pending = state.items.filter((i) => i.status === 'needs_action').slice(0, limit);
        for (const item of pending) {
          await openActionTabForItem(item.id);
        }
        sendResponse({ openedCount: pending.length });
        return;
      }
      case 'SKIP_ALL_DLCS': {
        const state = await loadState();
        for (const item of state.items) {
          if (item.isDlc && (item.status === 'unclaimed' || item.status === 'needs_action' || item.status === 'failed')) {
            await updateItem(item.id, { status: 'skipped', actionReason: 'DLC skipped' });
          }
        }
        const updated = await loadState();
        await syncBadgeAndNotify(updated.items);
        sendResponse(await buildSnapshot());
        return;
      }
      case 'EPIC_OWNERSHIP_SYNC': {
        if (message.ownedSlugs.length > 0) {
          const slugSet = new Set(message.ownedSlugs.map((s) => s.toLowerCase()));
          const state = await loadState();
          for (const item of state.items) {
            if (item.store !== 'epic') continue;
            if (item.status === 'claimed' || item.status === 'already_owned') continue;
            const slug = item.id.replace(/^epic:/, '').toLowerCase();
            if (slugSet.has(slug)) {
              await updateItem(item.id, {
                status: 'already_owned',
                actionReason: undefined,
              });
            }
          }
          const updated = await loadState();
          await syncBadgeAndNotify(updated.items);
        }
        sendResponse({ ok: true });
        return;
      }
      case 'MARK_ITEM_STATUS': {
        await updateItem(message.itemId, {
          status: message.status,
          claimedAt: message.status === 'claimed' ? new Date().toISOString() : undefined,
          actionReason: undefined,
          redeemStatus: message.status === 'claimed' ? 'redeemed' : undefined,
        });
        const state = await loadState();
        await syncBadgeAndNotify(state.items);
        sendResponse(await buildSnapshot());
        return;
      }
      case 'CHECK_ALL_SESSIONS': {
        sendResponse({ sessions: await checkAllStoreSessions() });
        return;
      }
      case 'SAVE_SETTINGS': {
        const prevSettings = await loadSettings();
        const nextSettings = await saveSettings(message.patch);
        await configurePollAlarm();
        const storesChanged =
          prevSettings.enabledStores.join(',') !== nextSettings.enabledStores.join(',');
        const filterChanged =
          prevSettings.includeNotableFree !== nextSettings.includeNotableFree ||
          prevSettings.skipDlcs !== nextSettings.skipDlcs ||
          prevSettings.minSteamReviewPercent !== nextSettings.minSteamReviewPercent ||
          (!prevSettings.autoClaimDirect && nextSettings.autoClaimDirect);
        if (storesChanged || filterChanged) {
          await refreshAndSync();
        } else {
          const state = await loadState();
          await syncBadgeAndNotify(state.items);
        }
        sendResponse(await buildSnapshot());
        return;
      }
      case 'CLEAR_CACHE': {
        await clearDiscoveryCache();
        await refreshAndSync();
        sendResponse(await buildSnapshot());
        return;
      }
      case 'DISMISS_ERRORS': {
        const state = await loadState();
        await saveItems(state.items, undefined, { discoveryErrors: [] });
        sendResponse(await buildSnapshot());
        return;
      }
      case 'GET_ACTIVE_TAB_CLAIM_CONTEXT': {
        const tabId = sender.tab?.id;
        if (tabId === undefined) {
          sendResponse(null);
          return;
        }
        const [map, state] = await Promise.all([getTabClaimMap(), loadState()]);
        const entry = map[String(tabId)];
        if (!entry) {
          sendResponse(null);
          return;
        }
        const remainingPendingCount = state.items.filter(
          (i) => i.status === 'needs_action' && i.id !== entry.itemId,
        ).length;
        const context: ActiveTabClaimContext = {
          itemId: entry.itemId,
          claimUrl: entry.claimUrl,
          awaitingLogin: entry.awaitingLogin,
          autoCloseOnClaim: entry.autoCloseOnClaim,
          remainingPendingCount,
        };
        sendResponse(context);
        return;
      }
      case 'CLEAR_AWAITING_LOGIN': {
        const tabId = sender.tab?.id;
        if (tabId !== undefined) {
          const map = await getTabClaimMap();
          const entry = map[String(tabId)];
          if (entry) {
            await setTabClaimEntry(tabId, { ...entry, awaitingLogin: false });
          }
        }
        sendResponse({ ok: true });
        return;
      }
      case 'CONTENT_TAB_NEEDS_ATTENTION': {
        const tabId = sender.tab?.id;
        if (tabId !== undefined) {
          const map = await getTabClaimMap();
          const entry = map[String(tabId)];
          if (entry) {
            await setTabClaimEntry(tabId, { ...entry, autoCloseOnClaim: false });
          }
          await updateItem(message.itemId, {
            status: 'needs_action',
            actionReason: message.reason,
          });
          await chrome.tabs.update(tabId, { active: true }).catch(() => {});
        }
        sendResponse({ ok: true });
        return;
      }
      case 'CONTENT_CLAIM_EVENT': {
        await updateItem(message.itemId, {
          status: message.status,
          actionReason: message.status === 'skipped' ? 'Requires base game' : undefined,
          claimedAt: message.status === 'claimed' ? new Date().toISOString() : undefined,
        });
        if (message.status === 'claimed') {
          const preState = await loadState();
          const claimedItem = preState.items.find((i) => i.id === message.itemId);
          if (claimedItem?.store === 'gog' && claimedItem.redeemUrl?.includes('/checkout')) {
            const nowIso = new Date().toISOString();
            for (const other of preState.items) {
              if (
                other.id !== claimedItem.id &&
                other.store === 'gog' &&
                other.status === 'needs_action' &&
                other.redeemUrl?.includes('/checkout')
              ) {
                await updateItem(other.id, {
                  status: 'claimed',
                  actionReason: undefined,
                  claimedAt: nowIso,
                });
              }
            }
          }
        }
        const tabId = sender.tab?.id;
        let shouldAutoClose = false;
        if (
          tabId !== undefined &&
          (message.status === 'claimed' ||
            message.status === 'already_owned' ||
            message.status === 'skipped')
        ) {
          const map = await getTabClaimMap();
          shouldAutoClose = Boolean(map[String(tabId)]?.autoCloseOnClaim);
          await removeTabClaimItem(tabId);
        }
        const state = await loadState();
        await syncBadgeAndNotify(state.items);
        const remainingPendingCount = state.items.filter(
          (i) => i.status === 'needs_action' && i.id !== message.itemId,
        ).length;
        if (shouldAutoClose && tabId !== undefined) {
          await chrome.tabs.remove(tabId).catch(() => {});
        }
        await pumpQuietTabQueue();
        sendResponse({ ok: true, remainingPendingCount });
        return;
      }
      case 'STEAM_PASS_AGE_CHECK': {
        const tabId = sender.tab?.id;
        if (tabId !== undefined && chrome.scripting?.executeScript) {
          const [res] = await chrome.scripting
            .executeScript({ target: { tabId }, world: 'MAIN', func: passSteamAgeCheckInMainWorld })
            .catch(() => [null]);
          sendResponse(res?.result ?? 'no-form');
          return;
        }
        sendResponse('no-form');
        return;
      }
      case 'STEAM_REGISTER_KEY': {
        const tabId = sender.tab?.id;
        if (tabId !== undefined && chrome.scripting?.executeScript) {
          const [res] = await chrome.scripting
            .executeScript({ target: { tabId }, world: 'MAIN', func: registerSteamKeyInMainWorld })
            .catch(() => [null]);
          sendResponse(res?.result === true);
          return;
        }
        sendResponse(false);
        return;
      }
      case 'REDEEM_PENDING_KEY': {
        const state = await loadState();
        const item = state.items.find((i) => i.id === message.itemId);
        if (item?.redeemUrl) {
          const tab = await chrome.tabs.create({ url: item.redeemUrl, active: false });
          if (tab.id !== undefined) {
            await setTabClaimEntry(tab.id, {
              itemId: item.id,
              claimUrl: item.redeemUrl,
              awaitingLogin: false,
              autoCloseOnClaim: true,
            });
          }
        }
        sendResponse({ ok: Boolean(item?.redeemUrl) });
        return;
      }
      case 'DISMISS_PENDING_KEY': {
        await updateItem(message.itemId, { redeemStatus: 'redeemed' });
        sendResponse(await buildSnapshot());
        return;
      }
    }
  })();

  return true;
});
