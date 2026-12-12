import { useEffect, useState } from 'react';
import { LOCALE_LABELS } from '../shared/i18n';
import { sendRuntimeMessage, type StateSnapshot } from '../shared/messaging';
import { requestStorePermission } from '../shared/permissions';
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
      <div className="min-h-screen bg-[#F6F8FC] text-[#4E607D] flex items-center justify-center text-sm">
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

  const toggleStore = async (store: StoreId) => {
    const exists = settings.enabledStores.includes(store);
    if (!exists) {
      const granted = await requestStorePermission(store);
      if (!granted) return;
    }
    const nextStores = exists
      ? settings.enabledStores.filter((s) => s !== store)
      : [...settings.enabledStores, store];
    if (nextStores.length === 0) return;
    void updateSettings({ enabledStores: nextStores });
  };

  const claimedHistory = state.claimHistory;

  return (
    <div className="min-h-screen bg-[#F6F8FC] text-[#0F1F3D] py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#1D4ED8] flex items-center justify-center relative shrink-0">
              <span className="text-sm font-black text-white">LL</span>
              <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#F97316] ring-2 ring-[#F6F8FC]" />
            </div>
            <div>
              <h1 className="font-display text-xl font-extrabold tracking-tight">LootLet — Settings</h1>
              <p className="text-xs text-[#4E607D] mt-0.5">
                Configure storefronts, background polling, notifications, and claim history.
              </p>
            </div>
          </div>
          {savedMsg && (
            <span className="px-2.5 py-1 rounded-md bg-[#ECFDF5] border border-[#BBF7D0] text-[#15803D] text-xs font-semibold">
              {savedMsg}
            </span>
          )}
        </header>

        <section className="rounded-xl border border-[#DCE5F2] bg-white p-4 space-y-3">
          <h2 className="font-display text-sm font-bold text-[#0F1F3D]">Enabled Storefronts</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {ALL_STORES.map((store) => {
              const checked = settings.enabledStores.includes(store);
              return (
                <label
                  key={store}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer transition ${
                    checked
                      ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'border-[#DCE5F2] bg-[#F6F8FC] text-[#4E607D]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => void toggleStore(store)}
                    className="accent-[#1D4ED8]"
                  />
                  <span>{STORE_LABELS[store]}</span>
                </label>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-[#DCE5F2] bg-white p-4 space-y-4">
          <h2 className="font-display text-sm font-bold text-[#0F1F3D]">Discovery & Notifications</h2>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold">Background Polling Interval</div>
              <div className="text-[11px] text-[#4E607D]">
                How often to check storefronts and update the badge count
              </div>
            </div>
            <select
              value={settings.pollIntervalMinutes}
              onChange={(e) => void updateSettings({ pollIntervalMinutes: Number(e.target.value) })}
              className="rounded-lg bg-[#F6F8FC] border border-[#DCE5F2] px-2.5 py-1.5 text-xs font-medium text-[#0F1F3D] focus:outline-none focus:border-[#1D4ED8]"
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
              <div className="text-xs font-semibold">Desktop Notifications</div>
              <div className="text-[11px] text-[#4E607D]">
                Notify when new limited-time giveaways or notable freebies appear
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.notificationsEnabled}
              onChange={(e) => void updateSettings({ notificationsEnabled: e.target.checked })}
              className="accent-[#1D4ED8]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-xs font-semibold">Show Notable Permanently Free Games</div>
              <div className="text-[11px] text-[#4E607D]">
                Include standalone permanently free full games in the main feed (F2P Vault stays separate)
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.includeNotableFree}
              onChange={(e) => void updateSettings({ includeNotableFree: e.target.checked })}
              className="accent-[#1D4ED8]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-xs font-semibold">Auto-Claim Silent Stores in Background</div>
              <div className="text-[11px] text-[#4E607D]">
                Automatically claim Steam, GOG, Prime Gaming, itch.io, and IndieGala when polling finds new giveaways
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoClaimDirect}
              onChange={(e) => void updateSettings({ autoClaimDirect: e.target.checked })}
              className="accent-[#1D4ED8]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-xs font-semibold">Skip DLC Giveaways</div>
              <div className="text-[11px] text-[#4E607D]">
                Hide add-ons and DLC packs that usually require owning a paid base game
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.skipDlcs}
              onChange={(e) => void updateSettings({ skipDlcs: e.target.checked })}
              className="accent-[#1D4ED8]"
            />
          </label>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold">Minimum Steam Review Score</div>
              <div className="text-[11px] text-[#4E607D]">
                Filter out Steam giveaways below this positive review percentage
              </div>
            </div>
            <select
              value={settings.minSteamReviewPercent}
              onChange={(e) => void updateSettings({ minSteamReviewPercent: Number(e.target.value) })}
              className="rounded-lg bg-[#F6F8FC] border border-[#DCE5F2] px-2.5 py-1.5 text-xs font-medium text-[#0F1F3D] focus:outline-none focus:border-[#1D4ED8]"
            >
              <option value={0}>Any rating</option>
              <option value={50}>50%+ Mixed or better</option>
              <option value={70}>70%+ Mostly Positive</option>
              <option value={80}>80%+ Very Positive</option>
            </select>
          </div>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-xs font-semibold">Quiet Background Tab Claiming (Epic)</div>
              <div className="text-[11px] text-[#4E607D]">
                Attempt Epic checkout in a background tab and auto-close on success; focuses only if login or CAPTCHA appears
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.quietTabClaiming}
              onChange={(e) => void updateSettings({ quietTabClaiming: e.target.checked })}
              className="accent-[#1D4ED8]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-xs font-semibold">Ignore Games from Signed-Out Stores</div>
              <div className="text-[11px] text-[#4E607D]">
                Hide sign-in prompts for storefronts where you are not logged in
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.ignoreSignedOutStores}
              onChange={(e) => void updateSettings({ ignoreSignedOutStores: e.target.checked })}
              className="accent-[#1D4ED8]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-xs font-semibold">Include Epic Mobile Free Games</div>
              <div className="text-[11px] text-[#4E607D]">
                Track Epic&apos;s weekly free mobile giveaways alongside PC offers
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.includeEpicMobile}
              onChange={(e) => void updateSettings({ includeEpicMobile: e.target.checked })}
              className="accent-[#1D4ED8]"
            />
          </label>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold">Language</div>
              <div className="text-[11px] text-[#4E607D]">
                Choose popup language (8 languages supported)
              </div>
            </div>
            <select
              value={settings.locale}
              onChange={(e) => void updateSettings({ locale: e.target.value })}
              className="rounded-lg bg-[#F6F8FC] border border-[#DCE5F2] px-2.5 py-1.5 text-xs font-medium text-[#0F1F3D] focus:outline-none focus:border-[#1D4ED8]"
            >
              {Object.entries(LOCALE_LABELS).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </section>

        <section className="rounded-xl border border-[#DCE5F2] bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F1F3D]">
              Claim History ({claimedHistory.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                void sendRuntimeMessage<StateSnapshot>({ type: 'CLEAR_CACHE' }).then(setSnapshot);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#FED7AA] text-[#C2410C] text-xs font-semibold cursor-pointer"
            >
              Reset & Resync Cache
            </button>
          </div>

          {claimedHistory.length === 0 ? (
            <p className="text-xs text-[#4E607D]">No claimed games recorded yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {claimedHistory.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-lg bg-[#F6F8FC] border border-[#DCE5F2] px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex items-center flex-wrap gap-2">
                    <span className="font-semibold text-[#0F1F3D]">{item.title}</span>
                    <span className="text-[#4E607D]">({STORE_LABELS[item.store]})</span>
                    {item.redeemCode && (
                      <>
                        <code className="text-[#1D4ED8] font-mono font-semibold text-[11px]">
                          {item.redeemCode}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(item.redeemCode!);
                            setCopiedId(item.id);
                            setTimeout(() => setCopiedId(null), 1500);
                          }}
                          className="px-1.5 py-0.5 rounded bg-white border border-[#DCE5F2] hover:border-[#1D4ED8] text-[10px] font-medium text-[#1D4ED8] cursor-pointer"
                        >
                          {copiedId === item.id ? 'Copied' : 'Copy'}
                        </button>
                        {item.redeemUrl && (
                          <button
                            type="button"
                            onClick={() => void chrome.tabs.create({ url: item.redeemUrl!, active: true })}
                            className="px-2 py-0.5 rounded bg-[#F97316] hover:bg-[#EA580C] text-[10px] text-white font-semibold cursor-pointer"
                          >
                            Redeem
                          </button>
                        )}
                      </>
                    )}
                  </div>
                  <span className="shrink-0 text-[#15803D] font-semibold text-[11px]">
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
