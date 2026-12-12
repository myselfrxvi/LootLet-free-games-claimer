import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  loadQueue,
  loadSettings,
  loadState,
  resetStaleClaiming,
  saveItems,
  saveQueue,
  saveSettings,
  updateItem,
  type StorageAreaLike,
} from '../../src/shared/storage';
import type { FreeGameItem, QueueState } from '../../src/shared/types';

function createMemoryStorage(): StorageAreaLike {
  const store: Record<string, unknown> = {};
  return {
    async get(keys) {
      if (typeof keys === 'string') {
        return { [keys]: store[keys] };
      }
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
    async clear() {
      for (const key of Object.keys(store)) delete store[key];
    },
  };
}

function makeItem(overrides: Partial<FreeGameItem> = {}): FreeGameItem {
  return {
    id: 'steam:12345',
    store: 'steam',
    title: 'Sample Free Game',
    url: 'https://store.steampowered.com/app/12345/',
    claimUrl: 'https://store.steampowered.com/app/12345/',
    imageUrl: 'https://cdn.example.com/12345.jpg',
    kind: 'giveaway',
    isDlc: false,
    endsAt: '2026-12-20T00:00:00.000Z',
    worth: '$19.99',
    subIds: ['99901'],
    status: 'unclaimed',
    ...overrides,
  };
}

describe('storage repository', () => {
  it('returns DEFAULT_SETTINGS with all 6 stores enabled and includeNotableFree ON', async () => {
    const storage = createMemoryStorage();
    const settings = await loadSettings(storage);

    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect(settings.enabledStores).toEqual([
      'epic',
      'steam',
      'gog',
      'prime',
      'itch',
      'humble',
      'indiegala',
    ]);
    expect(settings.pollIntervalMinutes).toBe(60);
    expect(settings.notificationsEnabled).toBe(true);
    expect(settings.includeNotableFree).toBe(true);
  });

  it('persists partial settings updates cleanly', async () => {
    const storage = createMemoryStorage();
    const updated = await saveSettings({ pollIntervalMinutes: 180, includeNotableFree: false }, storage);

    expect(updated.pollIntervalMinutes).toBe(180);
    expect(updated.includeNotableFree).toBe(false);
    expect(updated.notificationsEnabled).toBe(true);

    const reloaded = await loadSettings(storage);
    expect(reloaded).toEqual(updated);
  });

  it('merges newly discovered items while preserving claimed status and redeemCode', async () => {
    const storage = createMemoryStorage();
    await saveItems(
      [
        makeItem({
          id: 'prime:offer-1',
          store: 'prime',
          status: 'claimed',
          redeemCode: 'GOG-ABCD-1234',
          redeemStore: 'gog',
        }),
        makeItem({
          id: 'steam:999',
          store: 'steam',
          status: 'skipped',
          actionReason: 'Requires base game',
        }),
      ],
      storage,
    );

    await saveItems(
      [
        makeItem({
          id: 'prime:offer-1',
          store: 'prime',
          title: 'Updated Prime Title',
          status: 'unclaimed',
        }),
        makeItem({
          id: 'steam:999',
          store: 'steam',
          status: 'unclaimed',
        }),
        makeItem({
          id: 'epic:new-1',
          store: 'epic',
          status: 'unclaimed',
        }),
      ],
      storage,
    );

    const state = await loadState(storage);
    const primeItem = state.items.find((i) => i.id === 'prime:offer-1');
    const steamItem = state.items.find((i) => i.id === 'steam:999');
    const epicItem = state.items.find((i) => i.id === 'epic:new-1');

    expect(primeItem?.title).toBe('Updated Prime Title');
    expect(primeItem?.status).toBe('claimed');
    expect(primeItem?.redeemCode).toBe('GOG-ABCD-1234');
    expect(primeItem?.redeemStore).toBe('gog');
    expect(steamItem?.status).toBe('skipped');
    expect(steamItem?.actionReason).toBe('Requires base game');
    expect(epicItem?.status).toBe('unclaimed');
  });

  it('resets stale claiming items and running queue state after service worker restart', async () => {
    const storage = createMemoryStorage();
    await saveItems(
      [
        makeItem({ id: 'steam:1', status: 'claiming' }),
        makeItem({ id: 'gog:2', store: 'gog', status: 'claimed' }),
        makeItem({ id: 'epic:3', store: 'epic', status: 'needs_action', actionReason: 'Sign in required' }),
      ],
      storage,
    );
    const runningQueue: QueueState = {
      isRunning: true,
      mode: 'giveaways',
      currentItemId: 'steam:1',
      pendingIds: ['steam:1', 'epic:3'],
      lastRunAt: '2026-12-12T10:00:00.000Z',
    };
    await saveQueue(runningQueue, storage);

    await resetStaleClaiming(storage);

    const state = await loadState(storage);
    const queue = await loadQueue(storage);
    expect(state.items.find((i) => i.id === 'steam:1')?.status).toBe('unclaimed');
    expect(state.items.find((i) => i.id === 'gog:2')?.status).toBe('claimed');
    expect(state.items.find((i) => i.id === 'epic:3')?.status).toBe('needs_action');
    expect(queue.isRunning).toBe(false);
    expect(queue.currentItemId).toBeNull();
  });

  it('updates a single item by id', async () => {
    const storage = createMemoryStorage();
    await saveItems([makeItem({ id: 'gog:10', store: 'gog' })], storage);
    const updated = await updateItem('gog:10', { status: 'already_owned' }, storage);

    expect(updated?.status).toBe('already_owned');
    const state = await loadState(storage);
    expect(state.items[0].status).toBe('already_owned');
  });
});
