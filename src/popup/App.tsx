import { useCallback, useEffect, useMemo, useState } from 'react';
import { resolveLocale, translate } from '../shared/i18n';
import { sendRuntimeMessage, type StateSnapshot } from '../shared/messaging';
import { STORE_LABELS, type ClaimStatus, type StoreId } from '../shared/types';
import { F2PVaultDrawer } from './components/F2PVaultDrawer';
import { GameCard } from './components/GameCard';
import { StoreStrip } from './components/StoreStrip';
import {
  filterAndSortFeed,
  groupSignedOutItems,
  type StatusFilter,
} from './viewModel';

export function App() {
  const [snapshot, setSnapshot] = useState<StateSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [storeFilter, setStoreFilter] = useState<StoreId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('unclaimed');
  const [searchQuery, setSearchQuery] = useState('');
  const [f2pOpen, setF2pOpen] = useState(false);
  const [runNotice, setRunNotice] = useState('');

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
      const data = await sendRuntimeMessage<
        StateSnapshot & {
          quietTabsQueued?: number;
          summary?: {
            claimedCount: number;
            alreadyOwnedCount: number;
            needsActionCount: number;
          };
        }
      >({ type: 'START_CLAIM_ALL' });
      setSnapshot(data);
      if (data.summary) {
        const bgNote =
          data.quietTabsQueued && data.quietTabsQueued > 0
            ? ` · Auto-claiming ${data.quietTabsQueued} in background`
            : data.summary.needsActionCount > 0
              ? ` · ${data.summary.needsActionCount} Action`
              : '';
        setRunNotice(
          `Claimed ${data.summary.claimedCount} · Owned ${data.summary.alreadyOwnedCount}${bgNote}`,
        );
      }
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

  const handleDismissErrors = async () => {
    const data = await sendRuntimeMessage<StateSnapshot>({ type: 'DISMISS_ERRORS' });
    setSnapshot(data);
  };

  const handleSkipDlcs = async () => {
    const data = await sendRuntimeMessage<StateSnapshot>({ type: 'SKIP_ALL_DLCS' });
    setSnapshot(data);
  };

  const handleIgnoreSignedOut = async () => {
    const data = await sendRuntimeMessage<StateSnapshot>({
      type: 'SAVE_SETTINGS',
      patch: { ignoreSignedOutStores: true },
    });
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

  const loggedInStores = useMemo(() => {
    if (!snapshot) return new Set<StoreId>();
    return new Set(snapshot.sessions.filter((s) => s.loggedIn).map((s) => s.store));
  }, [snapshot]);

  const visibleItems = useMemo(() => {
    if (!snapshot) return [];
    return filterAndSortFeed(snapshot.state.items, {
      storeFilter,
      statusFilter,
      includeNotableFree: snapshot.settings.includeNotableFree,
      loggedInStores,
      searchQuery,
    });
  }, [snapshot, storeFilter, statusFilter, loggedInStores, searchQuery]);

  const unclaimedCount = useMemo(() => {
    if (!snapshot) return 0;
    return filterAndSortFeed(snapshot.state.items, {
      storeFilter: 'all',
      statusFilter: 'unclaimed',
      includeNotableFree: snapshot.settings.includeNotableFree,
      loggedInStores,
    }).length;
  }, [snapshot, loggedInStores]);

  const needsActionCount = useMemo(() => {
    if (!snapshot) return 0;
    return filterAndSortFeed(snapshot.state.items, {
      storeFilter: 'all',
      statusFilter: 'needs_action',
      includeNotableFree: snapshot.settings.includeNotableFree,
      loggedInStores,
    }).length;
  }, [snapshot, loggedInStores]);

  const signedOutSummary = useMemo(() => {
    if (!snapshot) return { totalCount: 0, byStore: [] };
    return groupSignedOutItems(snapshot.state.items, loggedInStores, {
      includeNotableFree: snapshot.settings.includeNotableFree,
      searchQuery,
    });
  }, [snapshot, loggedInStores, searchQuery]);

  const activeDlcCount = useMemo(() => {
    if (!snapshot) return 0;
    return snapshot.state.items.filter(
      (i) => i.isDlc && (i.status === 'unclaimed' || i.status === 'needs_action'),
    ).length;
  }, [snapshot]);

  const upcomingCount = useMemo(() => {
    if (!snapshot) return 0;
    return snapshot.state.items.filter((i) => i.kind === 'upcoming').length;
  }, [snapshot]);

  const pendingKeyItems = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.state.items.filter(
      (i) => Boolean(i.redeemCode) && i.redeemStatus === 'pending_manual',
    );
  }, [snapshot]);

  const handleRedeemPendingKey = async (itemId: string) => {
    await sendRuntimeMessage({ type: 'REDEEM_PENDING_KEY', itemId });
    setRunNotice('Opening background tab to redeem key...');
  };

  const handleDismissPendingKey = async (itemId: string) => {
    const next = await sendRuntimeMessage<StateSnapshot>({ type: 'DISMISS_PENDING_KEY', itemId });
    setSnapshot(next);
  };

  if (loading || !snapshot) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#F1F5FB]">
        <div className="w-[420px] h-[580px] flex items-center justify-center bg-white text-[#334155] text-sm font-medium">
          Loading LootLet...
        </div>
      </div>
    );
  }

  const locale = resolveLocale(snapshot.settings.locale);
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);

  const headlineText =
    unclaimedCount > 0
      ? `${unclaimedCount} ${t('gamesReady')}`
      : needsActionCount > 0
        ? `${needsActionCount} ${t('needAction')}`
        : t('allCaughtUp');

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#F1F5FB]">
      <div className="w-[420px] h-[580px] flex flex-col bg-[#F1F5FB] text-[#09152B] relative sm:border sm:border-[#D5E0F0] sm:rounded-xl sm:shadow-sm overflow-hidden">
        {/* Chunk 1: Top-Left F-Pattern Hero + Quiet Utility Actions */}
        <header className="px-4 pt-4 pb-3 bg-white border-b border-[#D5E0F0] space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#1E40AF] flex items-center justify-center relative shrink-0">
                <span className="font-display text-xs font-extrabold text-white">LL</span>
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#EA580C] ring-2 ring-white" />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-lg font-extrabold leading-[1.25] tracking-tight text-[#09152B] truncate">
                  {headlineText}
                </h1>
                <p className="text-xs leading-[1.4] text-[#334155]">
                  LootLet ·{' '}
                  {snapshot.state.lastRefreshedAt
                    ? `Synced ${new Date(snapshot.state.lastRefreshedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : 'Not synced'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={refreshing}
                onClick={handleRefresh}
                className="px-2 py-1 rounded-md text-xs font-semibold text-[#1E40AF] hover:bg-[#EFF6FF] disabled:opacity-50 cursor-pointer"
              >
                {refreshing ? 'Syncing' : t('refresh')}
              </button>
              <button
                type="button"
                onClick={() => void chrome.runtime.openOptionsPage()}
                className="px-2 py-1 rounded-md text-xs font-medium text-[#334155] hover:text-[#09152B] hover:bg-[#F1F5FB] cursor-pointer"
              >
                {t('settings')}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={snapshot.queue.isRunning || unclaimedCount + needsActionCount === 0}
              onClick={handleClaimAll}
              className="flex-1 py-2 px-4 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white font-bold text-sm leading-[1.3] transition cursor-pointer"
            >
              {snapshot.queue.isRunning && snapshot.queue.mode === 'giveaways'
                ? 'Claiming...'
                : `${t('claimAll')} (${unclaimedCount + needsActionCount})`}
            </button>

            {needsActionCount > 0 && !snapshot.queue.isRunning && (
              <button
                type="button"
                onClick={handleOpenNextActionTab}
                title="Open next pending tab manually"
                className="px-3 py-2 rounded-lg bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#FDBA74] text-[#C2410C] font-semibold text-xs leading-[1.3] transition cursor-pointer"
              >
                {t('openNext')}
              </button>
            )}

            <button
              type="button"
              onClick={() => setF2pOpen(true)}
              className="px-3 py-2 rounded-lg bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] text-[#1E40AF] font-bold text-xs leading-[1.3] transition cursor-pointer"
            >
              {t('f2pVault')}
            </button>
          </div>
        </header>

        {/* Chunk 2: Store Status & Filter Strip */}
        <StoreStrip
          sessions={snapshot.sessions}
          enabledStores={snapshot.settings.enabledStores}
          activeStore={storeFilter}
          onSelectStore={setStoreFilter}
          onOpenLogin={handleOpenUrl}
        />

        {snapshot.state.discoveryErrors.length > 0 && (
          <div className="mx-4 mt-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 flex items-center justify-between gap-2">
            <div className="text-xs text-[#B91C1C] truncate" title={snapshot.state.discoveryErrors.join(' | ')}>
              {snapshot.state.discoveryErrors[0]}
            </div>
            <button
              type="button"
              onClick={handleDismissErrors}
              className="shrink-0 text-xs font-semibold text-[#B91C1C] hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Chunk 3: Status Tabs (fits cleanly on 1 line with zero horizontal scrollbar) */}
        <nav className="flex items-center justify-between gap-1 px-4 pt-3 pb-2 bg-[#F1F5FB]">
          {(
            [
              ['unclaimed', `${t('ready')} (${unclaimedCount})`],
              ['needs_action', `${t('action')} (${needsActionCount})`],
              ['claimed', t('claimed')],
              ['upcoming', `${t('upcoming')} (${upcomingCount})`],
              ['all', t('all')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold leading-[1.35] whitespace-nowrap transition cursor-pointer ${
                statusFilter === key
                  ? 'bg-white text-[#1E40AF] border border-[#D5E0F0]'
                  : 'text-[#334155] hover:text-[#09152B]'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {runNotice && (
          <div className="mx-4 mb-2 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1.5 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#1E40AF]">{runNotice}</span>
            <button
              type="button"
              onClick={() => setRunNotice('')}
              className="text-xs font-semibold text-[#1E40AF] hover:underline cursor-pointer"
            >
              OK
            </button>
          </div>
        )}

        {pendingKeyItems.length > 0 && (
          <div className="mx-4 mb-2 rounded-lg border border-[#FDBA74] bg-[#FFF7ED] px-3 py-2 space-y-1.5">
            <div className="text-[11px] font-bold text-[#C2410C]">
              Pending Keys ({pendingKeyItems.length})
            </div>
            {pendingKeyItems.slice(0, 2).map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-[#09152B] truncate">{item.title}</div>
                  <div className="font-mono text-[10px] text-[#334155] truncate">
                    {item.redeemStore ?? 'key'}: {item.redeemCode}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {item.redeemUrl && (
                    <button
                      type="button"
                      onClick={() => void handleRedeemPendingKey(item.id)}
                      className="px-2 py-1 rounded bg-[#EA580C] hover:bg-[#C2410C] text-white text-[11px] font-bold cursor-pointer"
                    >
                      Redeem
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDismissPendingKey(item.id)}
                    className="px-1.5 py-1 rounded text-[11px] font-semibold text-[#334155] hover:text-[#09152B] cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="px-4 pb-2 bg-[#F1F5FB] flex items-center gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search games..."
            className="flex-1 min-w-0 rounded-lg bg-white border border-[#D5E0F0] px-3 py-1.5 text-xs text-[#09152B] placeholder:text-[#334155] focus:outline-none focus:border-[#1E40AF]"
          />
          {activeDlcCount > 0 && (
            <button
              type="button"
              onClick={handleSkipDlcs}
              className="shrink-0 px-2.5 py-1.5 rounded-lg bg-white border border-[#D5E0F0] hover:border-[#1E40AF] text-[11px] font-semibold text-[#1E40AF] cursor-pointer"
              title="Skip all unowned DLC giveaways"
            >
              {t('skipDlcs')} ({activeDlcCount})
            </button>
          )}
        </div>

        {/* Chunk 4: Clean Scannable Game Feed */}
        <main className="flex-1 overflow-y-auto px-4 pb-4 space-y-2 bg-[#F1F5FB]">
          {!snapshot.settings.ignoreSignedOutStores &&
            signedOutSummary.totalCount > 0 &&
            (statusFilter === 'unclaimed' || statusFilter === 'needs_action') && (
              <div className="rounded-xl border border-[#FDBA74] bg-[#FFF7ED] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#9A3412]">
                    {signedOutSummary.totalCount} freebie
                    {signedOutSummary.totalCount === 1 ? '' : 's'} on signed-out stores
                  </span>
                  <button
                    type="button"
                    onClick={handleIgnoreSignedOut}
                    className="text-[11px] font-semibold text-[#C2410C] hover:underline cursor-pointer"
                  >
                    Ignore
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {signedOutSummary.byStore.map((group) => {
                    const loginUrl =
                      snapshot.sessions.find((s) => s.store === group.store)?.loginUrl ?? '#';
                    return (
                      <button
                        key={group.store}
                        type="button"
                        onClick={() => handleOpenUrl(loginUrl)}
                        className="px-2 py-1 rounded-md bg-white border border-[#FED7AA] hover:border-[#EA580C] text-[11px] font-semibold text-[#C2410C] cursor-pointer"
                      >
                        Sign in: {STORE_LABELS[group.store]} ({group.count})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

          {visibleItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-[#334155] px-6 gap-2">
              <p className="font-display text-sm font-bold text-[#09152B]">No games in this view</p>
              <p className="text-xs leading-[1.5]">
                {searchQuery
                  ? 'Try clearing your search filter.'
                  : needsActionCount > 0 && statusFilter === 'unclaimed'
                    ? 'All direct-claim stores are handled. Check Action for interactive stores.'
                    : 'Check storefronts for new free games.'}
              </p>
              {!searchQuery && needsActionCount > 0 && statusFilter === 'unclaimed' ? (
                <button
                  type="button"
                  onClick={() => setStatusFilter('needs_action')}
                  className="mt-1 px-3 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold cursor-pointer"
                >
                  View {needsActionCount} Action Item{needsActionCount === 1 ? '' : 's'}
                </button>
              ) : !searchQuery ? (
                <button
                  type="button"
                  onClick={handleRefresh}
                  className="mt-1 px-3 py-1.5 rounded-lg bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-xs font-semibold cursor-pointer"
                >
                  {t('refresh')}
                </button>
              ) : null}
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
