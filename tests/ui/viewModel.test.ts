import { describe, expect, it } from 'vitest';
import {
  filterAndSortFeed,
  formatTimeRemaining,
  groupSignedOutItems,
} from '../../src/popup/viewModel';
import { translate, SUPPORTED_LOCALES } from '../../src/shared/i18n';
import type { FreeGameItem, StoreId } from '../../src/shared/types';

function makeItem(overrides: Partial<FreeGameItem>): FreeGameItem {
  return {
    id: 'steam:1',
    store: 'steam',
    title: 'Game',
    url: 'https://example.com',
    claimUrl: 'https://example.com',
    imageUrl: '',
    kind: 'giveaway',
    isDlc: false,
    endsAt: '2026-12-20T00:00:00.000Z',
    worth: '$9.99',
    status: 'unclaimed',
    ...overrides,
  };
}

describe('popup viewModel', () => {
  const now = new Date('2026-12-12T12:00:00.000Z');

  it('excludes F2P items and respects includeNotableFree toggle', () => {
    const items: FreeGameItem[] = [
      makeItem({ id: 'epic:1', store: 'epic', kind: 'giveaway', title: 'Timed' }),
      makeItem({ id: 'itch:2', store: 'itch', kind: 'notable_free', endsAt: null, title: 'Notable' }),
      makeItem({ id: 'steam:f2p', store: 'steam', kind: 'f2p', endsAt: null, title: 'CS2' }),
    ];

    const withNotable = filterAndSortFeed(items, {
      storeFilter: 'all',
      statusFilter: 'all',
      includeNotableFree: true,
    });
    expect(withNotable.map((i) => i.title)).toEqual(['Timed', 'Notable']);

    const withoutNotable = filterAndSortFeed(items, {
      storeFilter: 'all',
      statusFilter: 'all',
      includeNotableFree: false,
    });
    expect(withoutNotable.map((i) => i.title)).toEqual(['Timed']);
  });

  it('filters by store and status tab, sorting urgent giveaways first', () => {
    const items: FreeGameItem[] = [
      makeItem({ id: 'epic:later', store: 'epic', endsAt: '2026-12-22T00:00:00.000Z', status: 'unclaimed' }),
      makeItem({ id: 'epic:soon', store: 'epic', endsAt: '2026-12-13T00:00:00.000Z', status: 'unclaimed' }),
      makeItem({ id: 'epic:action', store: 'epic', endsAt: '2026-12-18T00:00:00.000Z', status: 'needs_action' }),
      makeItem({ id: 'steam:claimed', store: 'steam', status: 'claimed' }),
    ];

    const epicUnclaimed = filterAndSortFeed(items, {
      storeFilter: 'epic',
      statusFilter: 'unclaimed',
      includeNotableFree: true,
      now,
    });
    expect(epicUnclaimed.map((i) => i.id)).toEqual(['epic:soon', 'epic:later']);

    const needsAction = filterAndSortFeed(items, {
      storeFilter: 'all',
      statusFilter: 'needs_action',
      includeNotableFree: true,
      now,
    });
    expect(needsAction.map((i) => i.id)).toEqual(['epic:action']);
  });

  it('excludes expired giveaways from unclaimed feed', () => {
    const items: FreeGameItem[] = [
      makeItem({ id: 'epic:expired', store: 'epic', endsAt: '2026-12-10T00:00:00.000Z', status: 'unclaimed' }),
      makeItem({ id: 'epic:live', store: 'epic', endsAt: '2026-12-15T00:00:00.000Z', status: 'unclaimed' }),
    ];

    const filtered = filterAndSortFeed(items, {
      storeFilter: 'all',
      statusFilter: 'unclaimed',
      includeNotableFree: true,
      now,
    });
    expect(filtered.map((i) => i.id)).toEqual(['epic:live']);
  });

  it('formats remaining time cleanly', () => {
    expect(formatTimeRemaining(null, now)).toBe('Permanent');
    expect(formatTimeRemaining('2026-12-12T10:00:00.000Z', now)).toBe('Expired');
    expect(formatTimeRemaining('2026-12-12T17:30:00.000Z', now)).toBe('5h left');
    expect(formatTimeRemaining('2026-12-14T16:00:00.000Z', now)).toBe('2d 4h left');
  });

  it('routes upcoming items exclusively to upcoming tab and translates all 8 locales', () => {
    const items: FreeGameItem[] = [
      makeItem({ id: 'epic:live', store: 'epic', kind: 'giveaway', status: 'unclaimed' }),
      makeItem({
        id: 'epic:next',
        store: 'epic',
        kind: 'upcoming',
        startsAt: '2026-12-17T00:00:00.000Z',
        endsAt: '2026-12-24T00:00:00.000Z',
        status: 'unclaimed',
      }),
    ];

    const ready = filterAndSortFeed(items, {
      storeFilter: 'all',
      statusFilter: 'unclaimed',
      includeNotableFree: true,
      now,
    });
    expect(ready.map((i) => i.id)).toEqual(['epic:live']);

    const upcoming = filterAndSortFeed(items, {
      storeFilter: 'all',
      statusFilter: 'upcoming',
      includeNotableFree: true,
      now,
    });
    expect(upcoming.map((i) => i.id)).toEqual(['epic:next']);

    expect(SUPPORTED_LOCALES).toHaveLength(8);
    for (const locale of SUPPORTED_LOCALES) {
      expect(translate(locale, 'claimAll').length).toBeGreaterThan(0);
    }
  });

  it('filters feed by searchQuery case-insensitively', () => {
    const items: FreeGameItem[] = [
      makeItem({ id: 'epic:1', store: 'epic', title: 'Dying Light: Hellraid' }),
      makeItem({ id: 'steam:2', store: 'steam', title: 'Julai' }),
    ];

    const filtered = filterAndSortFeed(items, {
      storeFilter: 'all',
      statusFilter: 'unclaimed',
      includeNotableFree: true,
      searchQuery: 'julai',
      now,
    });
    expect(filtered.map((i) => i.id)).toEqual(['steam:2']);
  });

  it('categorizes Ready/Action strictly to signed-in stores and groups signed-out freebies', () => {
    const items: FreeGameItem[] = [
      makeItem({ id: 'steam:1', store: 'steam', title: 'Steam Ready', status: 'unclaimed' }),
      makeItem({ id: 'gog:2', store: 'gog', title: 'GOG Signed Out', status: 'unclaimed' }),
      makeItem({ id: 'humble:3', store: 'humble', title: 'Humble Signed Out', status: 'needs_action' }),
    ];
    const loggedInStores = new Set<StoreId>(['steam']);

    const ready = filterAndSortFeed(items, {
      storeFilter: 'all',
      statusFilter: 'unclaimed',
      includeNotableFree: true,
      loggedInStores,
      now,
    });
    expect(ready.map((i) => i.id)).toEqual(['steam:1']);

    const grouped = groupSignedOutItems(items, loggedInStores, {
      includeNotableFree: true,
      now,
    });
    expect(grouped.totalCount).toBe(2);
    expect(grouped.byStore.map((g) => g.store)).toEqual(['gog', 'humble']);
  });
});
