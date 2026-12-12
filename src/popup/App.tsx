import { useCallback, useEffect, useMemo, useState } from 'react';
import { sendRuntimeMessage, type StateSnapshot } from '../shared/messaging';
import type { ClaimStatus, StoreId } from '../shared/types';
import { F2PVaultDrawer } from './components/F2PVaultDrawer';
import { GameCard } from './components/GameCard';
import { StoreStrip } from './components/StoreStrip';
import { filterAndSortFeed, type StatusFilter } from './viewModel';

export function App() {
  const [snapshot, setSnapshot] = useState<StateSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [storeFilter, setStoreFilter] = useState<StoreId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('unclaimed');
  const [f2pOpen, setF2pOpen] = useState(false);

  const loadSnapshot = useCallback(async () => {
    try {
      const data = await sendRuntimeMessage<StateSnapshot>({ type: 'GET_STATE' });
      setSnapshot(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      const listener = (_changes: Record<string, chrome.storage.StorageChange>, area: string) => {
        if (area === 'local') {
          void loadSnapshot();
        }
      };
      chrome.storage.onChanged.addListener(listener);
      return () => chrome.storage.onChanged.removeListener(listener);
    }
  }, [loadSnapshot]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const data = await sendRuntimeMessage<StateSnapshot>({ type: 'REFRESH_FEEDS' });
      setSnapshot(data);
    } finally {
      setRefreshing(false);
    }
  };

  const handleClaimAll = async () => {
    setSnapshot((prev) =>
      prev ? { ...prev, queue: { ...prev.queue, isRunning: true, mode: 'giveaways' } } : prev,
    );
    try {
      const data = await sendRuntimeMessage<StateSnapshot>({ type: 'START_CLAIM_ALL' });
      setSnapshot(data);
    } catch {
      await loadSnapshot();
    }
  };

  const handleClaimAllF2P = async () => {
    setSnapshot((prev) =>
      prev ? { ...prev, queue: { ...prev.queue, isRunning: true, mode: 'f2p' } } : prev,
    );
    try {
      const data = await sendRuntimeMessage<StateSnapshot>({ type: 'START_F2P_VAULT' });
      setSnapshot(data);
    } catch {
      await loadSnapshot();
    }
  };

  const handleClaimOne = async (itemId: string) => {
    try {
      const data = await sendRuntimeMessage<StateSnapshot>({ type: 'CLAIM_ONE', itemId });
      setSnapshot(data);
    } catch {
      await loadSnapshot();
    }
  };

  const handleMarkStatus = async (itemId: string, status: ClaimStatus) => {
    const data = await sendRuntimeMessage<StateSnapshot>({
      type: 'MARK_ITEM_STATUS',
      itemId,
      status,
    });
    setSnapshot(data);
  };

  const handleOpenActionTab = async (itemId: string) => {
    await sendRuntimeMessage({ type: 'OPEN_ACTION_TAB', itemId });
  };

  const handleOpenNextActionTab = async () => {
    await sendRuntimeMessage({ type: 'OPEN_NEXT_ACTION_TAB' });
  };

  const handleOpenBatchTabs = async () => {
    await sendRuntimeMessage({ type: 'OPEN_BATCH_ACTION_TABS', limit: 5 });
  };

  const handleDismissErrors = async () => {
    const data = await sendRuntimeMessage<StateSnapshot>({ type: 'DISMISS_ERRORS' });
    setSnapshot(data);
  };

  const handleAddCustomF2P = async (appOrSubId: string, title?: string) => {
    const data = await sendRuntimeMessage<StateSnapshot>({
      type: 'ADD_CUSTOM_F2P',
      appOrSubId,
      title,
    });
    setSnapshot(data);
  };

  const handleOpenUrl = (url: string) => {
    void chrome.tabs.create({ url, active: true });
  };

  const visibleItems = useMemo(() => {
    if (!snapshot) return [];
    return filterAndSortFeed(snapshot.state.items, {
      storeFilter,
      statusFilter,
      includeNotableFree: snapshot.settings.includeNotableFree,
    });
  }, [snapshot, storeFilter, statusFilter]);

  const unclaimedCount = useMemo(() => {
    if (!snapshot) return 0;
    return filterAndSortFeed(snapshot.state.items, {
      storeFilter: 'all',
      statusFilter: 'unclaimed',
      includeNotableFree: snapshot.settings.includeNotableFree,
    }).length;
  }, [snapshot]);

  const needsActionCount = useMemo(() => {
    if (!snapshot) return 0;
    return snapshot.state.items.filter((i) => i.status === 'needs_action').length;
  }, [snapshot]);

  if (loading || !snapshot) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#F6F8FC]">
        <div className="w-[420px] h-[580px] flex items-center justify-center bg-white text-[#4E607D] text-xs font-medium">
          Loading free games...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#F6F8FC]">
      <div className="w-[420px] h-[580px] flex flex-col bg-[#F6F8FC] text-[#0F1F3D] relative sm:border sm:border-[#DCE5F2] sm:rounded-xl sm:shadow-sm overflow-hidden">
        <header className="flex items-center justify-between px-3 py-2.5 border-b border-[#DCE5F2] bg-white">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#1D4ED8] flex items-center justify-center relative shrink-0">
              <span className="text-[11px] font-black text-white tracking-tight">LL</span>
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#F97316] ring-2 ring-white" />
            </div>
            <div>
              <h1 className="text-[15px] font-bold tracking-tight leading-tight text-[#0F1F3D]">
                LootLet
              </h1>
              <p className="text-[11px] text-[#4E607D]">
                {unclaimedCount} ready /{' '}
                {snapshot.state.lastRefreshedAt
                  ? `Synced ${new Date(snapshot.state.lastRefreshedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                  : 'Not synced yet'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={refreshing}
              onClick={handleRefresh}
              className="px-2.5 py-1 rounded-lg bg-[#EEF3FB] hover:bg-[#DCE5F2] disabled:opacity-50 text-[11px] font-semibold text-[#1D4ED8] cursor-pointer"
            >
              {refreshing ? 'Syncing...' : 'Refresh'}
            </button>
            <button
              type="button"
              onClick={() => void chrome.runtime.openOptionsPage()}
              className="px-2.5 py-1 rounded-lg bg-white border border-[#DCE5F2] hover:border-[#1D4ED8] text-[11px] font-medium text-[#0F1F3D] cursor-pointer"
              title="Settings"
            >
              Settings
            </button>
          </div>
        </header>

        <StoreStrip
          sessions={snapshot.sessions}
          enabledStores={snapshot.settings.enabledStores}
          activeStore={storeFilter}
          onSelectStore={setStoreFilter}
          onOpenLogin={handleOpenUrl}
        />

        <div className="px-3 py-2.5 border-b border-[#DCE5F2] flex gap-2 bg-white">
          {unclaimedCount === 0 && needsActionCount > 0 && !snapshot.queue.isRunning ? (
            <button
              type="button"
              onClick={handleOpenNextActionTab}
              className="flex-1 py-2 px-3 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-xs transition cursor-pointer"
            >
              Open Next Pending ({needsActionCount})
            </button>
          ) : (
            <button
              type="button"
              disabled={snapshot.queue.isRunning || unclaimedCount + needsActionCount === 0}
              onClick={handleClaimAll}
              className="flex-1 py-2 px-3 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white font-bold text-xs transition cursor-pointer"
            >
              {snapshot.queue.isRunning && snapshot.queue.mode === 'giveaways'
                ? 'Claiming Silent Queue...'
                : `Claim All Giveaways (${unclaimedCount})`}
            </button>
          )}

          <button
            type="button"
            onClick={() => setF2pOpen(true)}
            className="px-3 py-2 rounded-lg bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] text-[#1D4ED8] font-bold text-xs transition cursor-pointer"
          >
            F2P Vault
          </button>
        </div>

        {snapshot.state.discoveryErrors.length > 0 && (
          <div className="mx-3 mt-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 flex items-center justify-between gap-2">
            <div className="text-[11px] text-[#B91C1C] truncate" title={snapshot.state.discoveryErrors.join(' | ')}>
              Feed warning: {snapshot.state.discoveryErrors[0]}
            </div>
            <button
              type="button"
              onClick={handleDismissErrors}
              className="shrink-0 text-[11px] font-semibold text-[#B91C1C] hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {needsActionCount > 0 && (
          <div className="mx-3 mt-2 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-2.5 py-2 flex items-center justify-between gap-2">
            <div className="text-[11px] text-[#9A3412]">
              <span className="font-bold">{needsActionCount}</span> game(s) need sign-in,
              checkout, or verification.
            </div>
            <div className="shrink-0 flex items-center gap-1.5">
              {needsActionCount > 1 && (
                <button
                  type="button"
                  onClick={handleOpenBatchTabs}
                  className="px-2 py-1 rounded-md bg-white border border-[#FDBA74] hover:bg-[#FFEDD5] text-[#C2410C] text-[11px] font-semibold cursor-pointer"
                >
                  Open 5
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenNextActionTab}
                className="px-2.5 py-1 rounded-md bg-[#F97316] hover:bg-[#EA580C] text-white text-[11px] font-bold cursor-pointer"
              >
                Open Next
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center gap-1 px-3 pt-2 pb-1 bg-[#F6F8FC]">
          {(
            [
              ['unclaimed', 'Unclaimed'],
              ['needs_action', `Action (${needsActionCount})`],
              ['claimed', 'Claimed'],
              ['all', 'All'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                statusFilter === key
                  ? 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]'
                  : 'text-[#4E607D] hover:text-[#0F1F3D]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <main className="flex-1 overflow-y-auto px-3 py-2 space-y-2 bg-[#F6F8FC]">
          {visibleItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-[#4E607D] px-6">
              <p className="text-xs font-semibold text-[#0F1F3D]">No games in this view</p>
              <p className="mt-1 text-[11px]">
                Click Refresh to check all storefronts or switch tabs above.
              </p>
            </div>
          ) : (
            visibleItems.map((item) => (
              <GameCard
                key={item.id}
                item={item}
                queueRunning={snapshot.queue.isRunning}
                onClaimOne={handleClaimOne}
                onOpenActionTab={handleOpenActionTab}
                onMarkStatus={handleMarkStatus}
                onOpenUrl={handleOpenUrl}
              />
            ))
          )}
        </main>

        <F2PVaultDrawer
          open={f2pOpen}
          items={snapshot.state.f2pItems}
          isRunning={snapshot.queue.isRunning}
          onClose={() => setF2pOpen(false)}
          onClaimAllF2P={handleClaimAllF2P}
          onClaimOne={handleClaimOne}
          onAddCustomSteamId={handleAddCustomF2P}
        />
      </div>
    </div>
  );
}
