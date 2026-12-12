import { useEffect, useState } from 'react';
import { sendRuntimeMessage, type StateSnapshot } from '../shared/messaging';
import { ALL_STORES, STORE_LABELS, type StoreId, type UserSettings } from '../shared/types';

export function OptionsApp() {
  const [snapshot, setSnapshot] = useState<StateSnapshot | null>(null);
  const [savedMsg, setSavedMsg] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    void sendRuntimeMessage<StateSnapshot>({ type: 'GET_STATE' }).then(setSnapshot);
  }, []);

  if (!snapshot) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center text-sm">
        Loading settings...
      </div>
    );
  }

  const { settings, state } = snapshot;

  const updateSettings = async (patch: Partial<UserSettings>) => {
    setSavedMsg('Saving...');
    try {
      const next = await sendRuntimeMessage<StateSnapshot>({ type: 'SAVE_SETTINGS', patch });
      setSnapshot(next);
      setSavedMsg('Saved');
      setTimeout(() => setSavedMsg(''), 1500);
    } catch {
      setSavedMsg('Error saving');
    }
  };

  const toggleStore = (store: StoreId) => {
    const exists = settings.enabledStores.includes(store);
    const nextStores = exists
      ? settings.enabledStores.filter((s) => s !== store)
      : [...settings.enabledStores, store];
    if (nextStores.length === 0) return;
    void updateSettings({ enabledStores: nextStores });
  };

  const claimedHistory = state.claimHistory;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold">LootLet — Settings</h1>
            <p className="text-xs text-slate-400 mt-1">
              Configure storefronts, background polling, notifications, and claim history.
            </p>
          </div>
          {savedMsg && (
            <span className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 text-xs">
              {savedMsg}
            </span>
          )}
        </header>

        <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
          <h2 className="text-sm font-semibold">Enabled Storefronts</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {ALL_STORES.map((store) => {
              const checked = settings.enabledStores.includes(store);
              return (
                <label
                  key={store}
                  className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleStore(store)}
                    className="accent-sky-500"
                  />
                  <span>{STORE_LABELS[store]}</span>
                </label>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-4">
          <h2 className="text-sm font-semibold">Discovery & Notifications</h2>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium">Background Polling Interval</div>
              <div className="text-[11px] text-slate-400">
                How often to check storefronts and update the badge count
              </div>
            </div>
            <select
              value={settings.pollIntervalMinutes}
              onChange={(e) => void updateSettings({ pollIntervalMinutes: Number(e.target.value) })}
              className="rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs"
            >
              <option value={30}>Every 30 minutes</option>
              <option value={60}>Every 1 hour</option>
              <option value={180}>Every 3 hours</option>
              <option value={360}>Every 6 hours</option>
              <option value={0}>Manual only</option>
            </select>
          </div>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-xs font-medium">Desktop Notifications</div>
              <div className="text-[11px] text-slate-400">
                Notify when new limited-time giveaways or notable freebies appear
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.notificationsEnabled}
              onChange={(e) => void updateSettings({ notificationsEnabled: e.target.checked })}
              className="accent-sky-500"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-xs font-medium">Show Notable Permanently Free Games</div>
              <div className="text-[11px] text-slate-400">
                Include standalone permanently free full games in the main feed (F2P Vault stays separate)
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.includeNotableFree}
              onChange={(e) => void updateSettings({ includeNotableFree: e.target.checked })}
              className="accent-sky-500"
            />
          </label>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Claim History ({claimedHistory.length})</h2>
            <button
              type="button"
              onClick={() => {
                void sendRuntimeMessage<StateSnapshot>({ type: 'CLEAR_CACHE' }).then(setSnapshot);
              }}
              className="px-3 py-1.5 rounded-md bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs cursor-pointer"
            >
              Reset & Resync Cache
            </button>
          </div>

          {claimedHistory.length === 0 ? (
            <p className="text-xs text-slate-400">No claimed games recorded yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {claimedHistory.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex items-center flex-wrap gap-2">
                    <span className="font-medium">{item.title}</span>
                    <span className="text-slate-400">({STORE_LABELS[item.store]})</span>
                    {item.redeemCode && (
                      <>
                        <code className="text-emerald-300 font-mono text-[11px]">
                          {item.redeemCode}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(item.redeemCode!);
                            setCopiedId(item.id);
                            setTimeout(() => setCopiedId(null), 1500);
                          }}
                          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-200 cursor-pointer"
                        >
                          {copiedId === item.id ? 'Copied' : 'Copy'}
                        </button>
                        {item.redeemUrl && (
                          <button
                            type="button"
                            onClick={() => void chrome.tabs.create({ url: item.redeemUrl!, active: true })}
                            className="px-1.5 py-0.5 rounded bg-emerald-500 hover:bg-emerald-400 text-[10px] text-slate-950 font-semibold cursor-pointer"
                          >
                            Redeem
                          </button>
                        )}
                      </>
                    )}
                  </div>
                  <span className="shrink-0 text-emerald-300 text-[11px]">
                    {item.status === 'already_owned' ? 'Owned' : 'Claimed'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
