import type { FreeGameItem, StoreId } from '../shared/types';

export type StatusFilter = 'unclaimed' | 'needs_action' | 'claimed' | 'upcoming' | 'all';

export interface FeedFilterOptions {
  storeFilter: StoreId | 'all';
  statusFilter: StatusFilter;
  includeNotableFree: boolean;
  searchQuery?: string;
  now?: Date;
}

const STATUS_PRIORITY: Record<FreeGameItem['status'], number> = {
  claiming: 0,
  queued: 1,
  needs_action: 2,
  unclaimed: 3,
  failed: 4,
  claimed: 5,
  already_owned: 6,
  skipped: 7,
};

export function filterAndSortFeed(
  items: FreeGameItem[],
  options: FeedFilterOptions,
): FreeGameItem[] {
  const nowMs = (options.now ?? new Date()).getTime();
  const query = options.searchQuery?.trim().toLowerCase() ?? '';

  const filtered = items.filter((item) => {
    if (item.kind === 'f2p') return false;
    if (item.kind === 'notable_free' && !options.includeNotableFree) return false;
    if (options.storeFilter !== 'all' && item.store !== options.storeFilter) return false;
    if (query && !item.title.toLowerCase().includes(query)) return false;

    if (options.statusFilter === 'upcoming') {
      return item.kind === 'upcoming';
    }
    if (item.kind === 'upcoming' && options.statusFilter !== 'all') {
      return false;
    }

    const isExpired = Boolean(item.endsAt && Date.parse(item.endsAt) <= nowMs);
    if (isExpired && (options.statusFilter === 'unclaimed' || options.statusFilter === 'needs_action')) {
      return false;
    }

    if (options.statusFilter === 'unclaimed') {
      return item.status === 'unclaimed' || item.status === 'claiming' || item.status === 'queued' || item.status === 'failed';
    }
    if (options.statusFilter === 'needs_action') {
      return item.status === 'needs_action';
    }
    if (options.statusFilter === 'claimed') {
      return item.status === 'claimed' || item.status === 'already_owned';
    }
    return true;
  });

  return filtered.sort((a, b) => {
    const statusDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
    if (statusDiff !== 0) return statusDiff;

    const aMs = a.endsAt ? Date.parse(a.endsAt) : Number.POSITIVE_INFINITY;
    const bMs = b.endsAt ? Date.parse(b.endsAt) : Number.POSITIVE_INFINITY;
    if (aMs !== bMs) return aMs - bMs;

    return a.title.localeCompare(b.title);
  });
}

export function formatTimeRemaining(endsAt: string | null, now: Date = new Date()): string {
  if (!endsAt) return 'Permanent';
  const diffMs = Date.parse(endsAt) - now.getTime();
  if (Number.isNaN(diffMs)) return 'Limited';
  if (diffMs <= 0) return 'Expired';

  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;

  if (days > 0) return `${days}d ${hours}h left`;
  if (totalHours > 0) return `${totalHours}h left`;
  const mins = Math.max(1, Math.floor(diffMs / (1000 * 60)));
  return `${mins}m left`;
}
