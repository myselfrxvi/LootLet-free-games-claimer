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
    <div className="fixed inset-0 z-50 bg-[#F6F8FC] flex flex-col">
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-[#DCE5F2] bg-white">
        <div>
          <h2 className="text-sm font-bold text-[#1D4ED8]">F2P Vault</h2>
          <p className="text-[11px] text-[#4E607D]">
            Permanently free-to-play titles (excluded from alerts)
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-2.5 py-1 rounded-lg bg-[#EEF3FB] hover:bg-[#DCE5F2] text-xs font-semibold text-[#1D4ED8] cursor-pointer"
        >
          Back
        </button>
      </div>

      <div className="p-3 border-b border-[#DCE5F2] space-y-2 bg-white">
        <button
          type="button"
          disabled={isRunning || unclaimedCount === 0}
          onClick={onClaimAllF2P}
          className="w-full py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white font-bold text-xs transition cursor-pointer"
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
            className="flex-1 rounded-lg bg-[#F6F8FC] border border-[#DCE5F2] px-2.5 py-1.5 text-[11px] text-[#0F1F3D] placeholder:text-[#4E607D] focus:outline-none focus:border-[#1D4ED8]"
          />
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="Title (optional)"
            className="w-28 rounded-lg bg-[#F6F8FC] border border-[#DCE5F2] px-2 py-1.5 text-[11px] text-[#0F1F3D] placeholder:text-[#4E607D] focus:outline-none focus:border-[#1D4ED8]"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-[11px] font-semibold cursor-pointer"
          >
            Add
          </button>
        </form>
        {idError && <p className="text-[10px] text-[#B91C1C] font-medium">{idError}</p>}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {items.map((item) => {
          const done = item.status === 'claimed' || item.status === 'already_owned';
          const skipped = item.status === 'skipped';
          return (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-[#DCE5F2] bg-white px-3 py-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#0F1F3D] truncate">{item.title}</div>
                <div className="text-[10px] text-[#4E607D] truncate">
                  Steam / {item.status.replace('_', ' ')}
                  {item.actionReason ? ` — ${item.actionReason}` : ''}
                </div>
              </div>
              {done ? (
                <span className="px-2 py-0.5 rounded-md bg-[#ECFDF5] text-[#15803D] text-[10px] font-semibold border border-[#BBF7D0]">
                  {item.status === 'already_owned' ? 'Owned' : 'Claimed'}
                </span>
              ) : skipped ? (
                <span className="px-2 py-0.5 rounded-md bg-[#EEF3FB] text-[#4E607D] text-[10px] font-semibold border border-[#DCE5F2]">
                  Skipped
                </span>
              ) : (
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => onClaimOne(item.id)}
                  className="px-2.5 py-1 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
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
