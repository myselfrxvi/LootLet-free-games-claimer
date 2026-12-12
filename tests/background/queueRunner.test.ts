import { describe, expect, it, vi } from 'vitest';
import { ensureQueueRecovered, runTwoPassClaimQueue, refreshAndSync } from '../../src/background/queueRunner';
import { syncBadgeAndNotify, type NotifierDeps } from '../../src/background/notifier';
import {
  loadQueue,
  loadState,
  saveF2PItems,
  saveItems,
  saveQueue,
  saveSettings,
  type StorageAreaLike,
} from '../../src/shared/storage';
import type { FreeGameItem, StoreAdapter, StoreId } from '../../src/shared/types';

function createMemoryStorage(): StorageAreaLike {
  const store: Record<string, unknown> = {};
  return {
    async get(keys) {
      if (typeof keys === 'string') return { [keys]: store[keys] };
      if (Array.isArray(keys)) {
        const out: Record<string, unknown> = {};
        for (const k of keys) out[k] = store[k];
        return out;
      }
      return { ...store };
    },
    async set(items) {
      Object.assign(store, items);
    },
  };
}

function makeItem(overrides: Partial<FreeGameItem>): FreeGameItem {
  return {
    id: 'steam:1',
    store: 'steam',
    title: 'Sample',
    url: 'https://example.com',
    claimUrl: 'https://example.com/claim',
    imageUrl: '',
    kind: 'giveaway',
    isDlc: false,
    endsAt: '2026-12-25T00:00:00.000Z',
    worth: '$9.99',
    status: 'unclaimed',
    ...overrides,
  };
}

describe('queueRunner & notifier', () => {
  it('runs silent-capable stores first and parks interactive items without blocking silent claims', async () => {
    const storage = createMemoryStorage();
    await saveItems(
      [
        makeItem({ id: 'epic:1', store: 'epic', title: 'Epic Game' }),
        makeItem({ id: 'steam:1', store: 'steam', title: 'Steam Game' }),
        makeItem({ id: 'prime:1', store: 'prime', title: 'Prime Game' }),
      ],
      storage,
    );

    const executionOrder: StoreId[] = [];
    const adapters: Record<StoreId, StoreAdapter> = {
      epic: {
        store: 'epic',
        loginUrl: 'https://epic.example',
        supportsDirectClaim: false,
        checkSession: async () => ({ store: 'epic', loggedIn: true, loginUrl: '' }),
        claimDirect: async () => {
          executionOrder.push('epic');
          return { status: 'needs_action', actionReason: 'Checkout required on Epic' };
        },
      },
      steam: {
        store: 'steam',
        loginUrl: 'https://steam.example',
        supportsDirectClaim: true,
        checkSession: async () => ({ store: 'steam', loggedIn: true, loginUrl: '' }),
        claimDirect: async () => {
          executionOrder.push('steam');
          return { status: 'claimed', message: 'Claimed' };
        },
      },
      prime: {
        store: 'prime',
        loginUrl: 'https://prime.example',
        supportsDirectClaim: true,
        checkSession: async () => ({ store: 'prime', loggedIn: true, loginUrl: '' }),
        claimDirect: async () => {
          executionOrder.push('prime');
          return {
            status: 'claimed',
            redeemCode: 'GOG-1234',
            redeemStore: 'gog',
            redeemUrl: 'https://www.gog.com/redeem/GOG-1234',
          };
        },
      },
      gog: {
        store: 'gog',
        loginUrl: '',
        supportsDirectClaim: true,
        checkSession: async () => ({ store: 'gog', loggedIn: false, loginUrl: '' }),
        claimDirect: async () => ({ status: 'needs_action' }),
      },
      itch: {
        store: 'itch',
        loginUrl: '',
        supportsDirectClaim: false,
        checkSession: async () => ({ store: 'itch', loggedIn: false, loginUrl: '' }),
        claimDirect: async () => ({ status: 'needs_action' }),
      },
      humble: {
        store: 'humble',
        loginUrl: '',
        supportsDirectClaim: false,
        checkSession: async () => ({ store: 'humble', loggedIn: false, loginUrl: '' }),
        claimDirect: async () => ({ status: 'needs_action' }),
      },
      indiegala: {
        store: 'indiegala',
        loginUrl: '',
        supportsDirectClaim: true,
        checkSession: async () => ({ store: 'indiegala', loggedIn: false, loginUrl: '' }),
        claimDirect: async () => ({ status: 'needs_action' }),
      },
    };

    const summary = await runTwoPassClaimQueue(
      { mode: 'giveaways' },
      { storage, getAdapterFn: (s) => adapters[s], delayMs: 0 },
    );

    // Silent stores (steam, prime) run before interactive epic
    expect(executionOrder).toEqual(['steam', 'prime', 'epic']);
    expect(summary.claimedCount).toBe(2);
    expect(summary.needsActionCount).toBe(1);

    const state = await loadState(storage);
    expect(state.items.find((i) => i.id === 'steam:1')?.status).toBe('claimed');
    expect(state.items.find((i) => i.id === 'prime:1')?.redeemCode).toBe('GOG-1234');
    expect(state.items.find((i) => i.id === 'epic:1')?.status).toBe('needs_action');

    const queue = await loadQueue(storage);
    expect(queue.isRunning).toBe(false);
    expect(queue.currentItemId).toBeNull();
  });

  it('claims F2P Vault items independently without touching primary giveaways', async () => {
    const storage = createMemoryStorage();
    await saveItems([makeItem({ id: 'steam:giveaway-1', store: 'steam', status: 'unclaimed' })], storage);
    await saveF2PItems(
      [makeItem({ id: 'steam:f2p-730', store: 'steam', kind: 'f2p', endsAt: null, status: 'unclaimed' })],
      storage,
    );

    const summary = await runTwoPassClaimQueue(
      { mode: 'f2p' },
      {
        storage,
        delayMs: 0,
        getAdapterFn: () => ({
          store: 'steam',
          loginUrl: '',
          supportsDirectClaim: true,
          checkSession: async () => ({ store: 'steam', loggedIn: true, loginUrl: '' }),
          claimDirect: async () => ({ status: 'claimed' }),
        }),
      },
    );

    expect(summary.claimedCount).toBe(1);
    const state = await loadState(storage);
    expect(state.items[0].status).toBe('unclaimed');
    expect(state.f2pItems[0].status).toBe('claimed');
  });

  it('sets badge count for unclaimed primary items only and notifies once for new giveaways', async () => {
    const storage = createMemoryStorage();
    await saveSettings({ notificationsEnabled: true, includeNotableFree: true }, storage);

    const setBadgeText = vi.fn(async () => {});
    const createNotification = vi.fn(async () => {});
    const deps: NotifierDeps = { storage, setBadgeText, createNotification };

    const items: FreeGameItem[] = [
      makeItem({ id: 'epic:new-1', store: 'epic', title: 'New Epic Game', kind: 'giveaway', status: 'unclaimed' }),
      makeItem({ id: 'itch:notable-1', store: 'itch', title: 'Notable Freebie', kind: 'notable_free', endsAt: null, status: 'unclaimed' }),
      makeItem({ id: 'steam:f2p-730', store: 'steam', title: 'CS2', kind: 'f2p', endsAt: null, status: 'unclaimed' }),
      makeItem({ id: 'gog:claimed-1', store: 'gog', title: 'Old Claimed', kind: 'giveaway', status: 'claimed' }),
    ];

    await syncBadgeAndNotify(items, deps);
    // Only the 2 primary unclaimed items (giveaway + notable_free), never f2p or claimed
    expect(setBadgeText).toHaveBeenCalledWith('2');
    expect(createNotification).toHaveBeenCalledTimes(1);

    // Second call with same IDs should NOT re-notify
    createNotification.mockClear();
    await syncBadgeAndNotify(items, deps);
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('refreshAndSync merges discovered feeds and updates badge cleanly', async () => {
    const storage = createMemoryStorage();
    const setBadgeText = vi.fn(async () => {});
    const createNotification = vi.fn(async () => {});

    await refreshAndSync({
      storage,
      setBadgeText,
      createNotification,
      getAdapterFn: (store) => ({
        store,
        loginUrl: '',
        supportsDirectClaim: true,
        checkSession: async () => ({ store, loggedIn: store === 'steam', loginUrl: '' }),
        claimDirect: async () => ({ status: 'claimed' }),
      }),
      fetchFn: async (input) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('gamerpower')) {
          return new Response(
            JSON.stringify([
              {
                id: 500,
                title: 'Fresh Giveaway',
                worth: '$19.99',
                thumbnail: '',
                open_giveaway_url: 'https://www.gamerpower.com/open/fresh',
                giveaway_url: 'https://store.steampowered.com/app/500/',
                platforms: 'Steam',
                type: 'Game',
                end_date: '2026-12-28 00:00:00',
                status: 'Active',
              },
            ]),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ success: 1, results_html: '' }), { status: 200 });
      },
    });

    const state = await loadState(storage);
    expect(state.items.some((i) => i.title === 'Fresh Giveaway')).toBe(true);
    expect(setBadgeText).toHaveBeenLastCalledWith('1');
  });

  it('recovers stale isRunning queue after MV3 worker termination without refresh', async () => {
    const storage = createMemoryStorage();
    await saveItems([makeItem({ id: 'steam:99', store: 'steam', status: 'claiming' })], storage);
    await saveQueue(
      {
        isRunning: true,
        mode: 'giveaways',
        currentItemId: 'steam:99',
        pendingIds: ['steam:99'],
        lastRunAt: '2026-12-12T10:00:00.000Z',
      },
      storage,
    );

    await ensureQueueRecovered(storage);

    const queue = await loadQueue(storage);
    const state = await loadState(storage);
    expect(queue.isRunning).toBe(false);
    expect(state.items[0].status).toBe('unclaimed');
  });

  it('preserves claimHistory and Prime keys even after giveaway expires or feeds fail', async () => {
    const storage = createMemoryStorage();
    await saveItems(
      [
        makeItem({
          id: 'prime:expired-1',
          store: 'prime',
          title: 'Expired Prime Game',
          status: 'claimed',
          redeemCode: 'GOG-KEEP-ME',
          redeemStore: 'gog',
          redeemUrl: 'https://www.gog.com/redeem/GOG-KEEP-ME',
          endsAt: '2026-12-01T00:00:00.000Z',
        }),
        makeItem({
          id: 'steam:active-1',
          store: 'steam',
          title: 'Active Steam Game',
          status: 'unclaimed',
          endsAt: '2026-12-28T00:00:00.000Z',
        }),
      ],
      storage,
    );

    // Simulate transient network failure across feeds
    await refreshAndSync({
      storage,
      setBadgeText: vi.fn(async () => {}),
      createNotification: vi.fn(async () => {}),
      fetchFn: async () => new Response('Server error', { status: 500 }),
    });

    const state = await loadState(storage);
    // Unexpired item is NOT wiped by transient feed error
    expect(state.items.some((i) => i.id === 'steam:active-1')).toBe(true);
    // Claimed item + revealed key survives in claimHistory
    expect(state.claimHistory.find((i) => i.id === 'prime:expired-1')?.redeemCode).toBe('GOG-KEEP-ME');
  });

  it('autoClaimDirect automatically claims silent stores during refreshAndSync when enabled', async () => {
    const storage = createMemoryStorage();
    await saveSettings({ autoClaimDirect: true }, storage);
    const setBadgeText = vi.fn(async () => {});
    const createNotification = vi.fn(async () => {});

    await refreshAndSync({
      storage,
      setBadgeText,
      createNotification,
      getAdapterFn: () => ({
        store: 'steam',
        loginUrl: '',
        supportsDirectClaim: true,
        checkSession: async () => ({ store: 'steam', loggedIn: true, loginUrl: '' }),
        claimDirect: async () => ({ status: 'claimed', message: 'Auto-claimed' }),
      }),
      fetchFn: async (input) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('gamerpower')) {
          return new Response(
            JSON.stringify([
              {
                id: 901,
                title: 'Auto Claimed Game',
                worth: '$19.99',
                thumbnail: '',
                open_giveaway_url: 'https://www.gamerpower.com/open/auto',
                giveaway_url: 'https://store.steampowered.com/app/901/',
                platforms: 'Steam',
                type: 'Game',
                end_date: '2026-12-28 00:00:00',
                status: 'Active',
              },
            ]),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ success: 1, results_html: '' }), { status: 200 });
      },
    });

    const state = await loadState(storage);
    expect(state.items.find((i) => i.id === 'steam:901')?.status).toBe('claimed');
    expect(setBadgeText).toHaveBeenLastCalledWith('');
  });

  it('checks store login first during batch Claim All and ignores signed-out stores', async () => {
    const storage = createMemoryStorage();
    await saveItems(
      [
        makeItem({ id: 'steam:1', store: 'steam', status: 'unclaimed' }),
        makeItem({ id: 'gog:2', store: 'gog', status: 'unclaimed' }),
      ],
      storage,
    );

    const gogClaimMock = vi.fn(async () => ({ status: 'claimed' as const }));
    const summary = await runTwoPassClaimQueue(
      { mode: 'giveaways' },
      {
        storage,
        delayMs: 0,
        getAdapterFn: (store) => ({
          store,
          loginUrl: '',
          supportsDirectClaim: true,
          checkSession: async () => ({
            store,
            loggedIn: store === 'steam',
            loginUrl: '',
          }),
          claimDirect:
            store === 'gog'
              ? gogClaimMock
              : async () => ({ status: 'claimed' }),
        }),
      },
    );

    expect(summary.claimedCount).toBe(1);
    expect(gogClaimMock).not.toHaveBeenCalled();
    const state = await loadState(storage);
    expect(state.items.find((i) => i.id === 'gog:2')?.status).toBe('unclaimed');
  });
});
