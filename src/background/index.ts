import { getAdapter } from '../adapters/registry';
import { createCustomSteamF2PItem } from '../discovery/f2pCatalog';
import { ALL_STORES, type SessionStatus } from '../shared/types';
import {
  clearDiscoveryCache,
  loadQueue,
  loadSettings,
  loadState,
  resetStaleClaiming,
  saveF2PItems,
  saveSettings,
  updateItem,
} from '../shared/storage';
import type { RuntimeMessage, StateSnapshot } from '../shared/messaging';
import { syncBadgeAndNotify } from './notifier';
import { ensureQueueRecovered, refreshAndSync, runTwoPassClaimQueue } from './queueRunner';

const POLL_ALARM_NAME = 'fgc_poll_feeds';
const TAB_CONTEXT_KEY = 'fgc_active_tab_claims';

async function getTabClaimMap(): Promise<Record<string, string>> {
  const data = await chrome.storage.local.get(TAB_CONTEXT_KEY);
  const raw = data[TAB_CONTEXT_KEY];
  return raw && typeof raw === 'object' ? (raw as Record<string, string>) : {};
}

async function setTabClaimItem(tabId: number, itemId: string): Promise<void> {
  const map = await getTabClaimMap();
  map[String(tabId)] = itemId;
  await chrome.storage.local.set({ [TAB_CONTEXT_KEY]: map });
}

async function removeTabClaimItem(tabId: number): Promise<void> {
  const map = await getTabClaimMap();
  delete map[String(tabId)];
  await chrome.storage.local.set({ [TAB_CONTEXT_KEY]: map });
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
  return Promise.all(ALL_STORES.map((store) => getAdapter(store).checkSession()));
}

async function openActionTabForItem(itemId: string): Promise<number | null> {
  const state = await loadState();
  const item =
    state.items.find((i) => i.id === itemId) ?? state.f2pItems.find((i) => i.id === itemId);
  if (!item) return null;

  const adapter = getAdapter(item.store);
  const session = await adapter.checkSession();
  const targetUrl = !session.loggedIn
    ? session.loginUrl
    : item.redeemUrl && item.status === 'claimed'
      ? item.redeemUrl
      : item.claimUrl || item.url;

  const tab = await chrome.tabs.create({ url: targetUrl, active: true });
  if (tab.id !== undefined) {
    await setTabClaimItem(tab.id, item.id);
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
  void removeTabClaimItem(tabId);
});

chrome.notifications.onClicked.addListener(() => {
  void chrome.tabs.create({ url: chrome.runtime.getURL('src/options/index.html') });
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
        sendResponse({ summary, ...(await buildSnapshot()) });
        return;
      }
      case 'START_F2P_VAULT': {
        const summary = await runTwoPassClaimQueue({ mode: 'f2p', itemIds: message.itemIds });
        sendResponse({ summary, ...(await buildSnapshot()) });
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
      case 'MARK_ITEM_STATUS': {
        await updateItem(message.itemId, {
          status: message.status,
          claimedAt: message.status === 'claimed' ? new Date().toISOString() : undefined,
          actionReason: message.status === 'claimed' ? undefined : undefined,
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
        await saveSettings(message.patch);
        await configurePollAlarm();
        await refreshAndSync();
        sendResponse(await buildSnapshot());
        return;
      }
      case 'CLEAR_CACHE': {
        await clearDiscoveryCache();
        await refreshAndSync();
        sendResponse(await buildSnapshot());
        return;
      }
      case 'GET_ACTIVE_TAB_CLAIM_CONTEXT': {
        const tabId = sender.tab?.id;
        if (tabId === undefined) {
          sendResponse(null);
          return;
        }
        const map = await getTabClaimMap();
        sendResponse({ itemId: map[String(tabId)] ?? null });
        return;
      }
      case 'CONTENT_CLAIM_EVENT': {
        await updateItem(message.itemId, {
          status: message.status,
          actionReason: undefined,
          claimedAt: message.status === 'claimed' ? new Date().toISOString() : undefined,
        });
        if (sender.tab?.id !== undefined && message.status === 'claimed') {
          await removeTabClaimItem(sender.tab.id);
        }
        const state = await loadState();
        await syncBadgeAndNotify(state.items);
        sendResponse({ ok: true });
        return;
      }
    }
  })();

  return true;
});
