import { useState } from 'react';
import type { FreeGameItem } from '../../shared/types';

interface F2PVaultDrawerProps {
  open: boolean;
  items: FreeGameItem[];
  isRunning: boolean;
  onClose: () => void;
  onClaimAllF2P: () => void;
  onClaimOne: (itemId: string) => void;
  onAddCustomSteamId: (appOrSubId: string, title?: string) => void;
}

export function F2PVaultDrawer({
  open,
  items,
  isRunning,
  onClose,
  onClaimAllF2P,
  onClaimOne,
  onAddCustomSteamId,
}: F2PVaultDrawerProps) {
  const [customId, setCustomId] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [idError, setIdError] = useState('');

  if (!open) return null;

  const unclaimedCount = items.filter(
    (i) => i.status === 'unclaimed' || i.status === 'failed' || i.status === 'needs_action',
  ).length;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customId.trim();
    if (!trimmed) return;
    const isValid =
      /^\d+$/.test(trimmed) ||
      /^sub:\d+$/i.test(trimmed) ||
      /store\.steampowered\.com\/(app|sub)\/\d+/i.test(trimmed);
    if (!isValid) {
      setIdError('Enter a Steam AppID, sub:12345, or Steam store URL.');
      return;
    }
    setIdError('');
    onAddCustomSteamId(trimmed, customTitle.trim() || undefined);
    setCustomId('');
    setCustomTitle('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/95 flex flex-col">
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-800 bg-slate-900">
        <div>
          <h2 className="text-sm font-bold text-violet-300">F2P Vault</h2>
          <p className="text-[11px] text-slate-400">
            Permanently free-to-play titles (never triggers notifications)
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
        >
          Back
        </button>
      </div>

      <div className="p-3 border-b border-slate-800 space-y-2 bg-slate-900/50">
        <button
          type="button"
          disabled={isRunning || unclaimedCount === 0}
          onClick={onClaimAllF2P}
          className="w-full py-2 rounded-lg bg-violet-500 hover:bg-violet-400 disabled:opacity-50 text-slate-950 font-bold text-xs transition cursor-pointer"
        >
          {isRunning
            ? 'Claiming F2P Vault...'
            : unclaimedCount > 0
              ? `Claim All F2P (${unclaimedCount})`
              : 'All F2P Vault Titles Claimed'}
        </button>

        <form onSubmit={handleAdd} className="flex gap-1.5">
          <input
            type="text"
            value={customId}
            onChange={(e) => setCustomId(e.target.value)}
            placeholder="Steam AppID or sub:12345"
            className="flex-1 rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-400"
          />
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="Title (optional)"
            className="w-28 rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-400"
          />
          <button
            type="submit"
            className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-200 cursor-pointer"
          >
            Add
          </button>
        </form>
        {idError && <p className="text-[10px] text-rose-400">{idError}</p>}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {items.map((item) => {
          const done = item.status === 'claimed' || item.status === 'already_owned';
          const skipped = item.status === 'skipped';
          return (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-100 truncate">{item.title}</div>
                <div className="text-[10px] text-slate-400 truncate">
                  Steam • {item.status.replace('_', ' ')}
                  {item.actionReason ? ` — ${item.actionReason}` : ''}
                </div>
              </div>
              {done ? (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] border border-emerald-500/30">
                  {item.status === 'already_owned' ? 'Owned' : 'Claimed'}
                </span>
              ) : skipped ? (
                <span className="px-2 py-0.5 rounded bg-slate-700/60 text-slate-400 text-[10px] border border-slate-600">
                  Skipped
                </span>
              ) : (
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => onClaimOne(item.id)}
                  className="px-2.5 py-1 rounded bg-violet-500 hover:bg-violet-400 disabled:opacity-50 text-slate-950 text-[11px] font-semibold cursor-pointer"
                >
                  Claim
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
