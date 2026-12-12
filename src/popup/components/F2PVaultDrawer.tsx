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
  const [query, setQuery] = useState('');

  if (!open) return null;

  const filteredItems = query.trim()
    ? items.filter((i) => i.title.toLowerCase().includes(query.trim().toLowerCase()))
    : items;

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
    <div className="fixed inset-0 z-50 bg-[#F1F5FB] flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#D5E0F0] bg-white">
        <div>
          <h2 className="font-display text-sm font-bold leading-[1.4] text-[#1E40AF]">F2P Vault</h2>
          <p className="text-xs leading-[1.4] text-[#334155]">
            Free-to-play titles (excluded from alerts)
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1 rounded-lg bg-[#EFF6FF] hover:bg-[#DBEAFE] text-xs font-semibold text-[#1E40AF] cursor-pointer"
        >
          Back
        </button>
      </div>

      <div className="p-4 border-b border-[#D5E0F0] space-y-2 bg-white">
        <button
          type="button"
          disabled={isRunning || unclaimedCount === 0}
          onClick={onClaimAllF2P}
          className="w-full py-2 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white font-bold text-sm transition cursor-pointer"
        >
          {isRunning
            ? 'Claiming F2P Vault...'
            : unclaimedCount > 0
              ? `Claim All F2P (${unclaimedCount})`
              : 'All F2P Titles Claimed'}
        </button>

        <form onSubmit={handleAdd} className="flex gap-2">
          <input
            type="text"
            value={customId}
            onChange={(e) => setCustomId(e.target.value)}
            placeholder="Steam AppID or sub:12345"
            className="flex-1 rounded-lg bg-[#F1F5FB] border border-[#D5E0F0] px-3 py-1.5 text-xs text-[#09152B] placeholder:text-[#334155] focus:outline-none focus:border-[#1E40AF]"
          />
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="Title (optional)"
            className="w-28 rounded-lg bg-[#F1F5FB] border border-[#D5E0F0] px-2 py-1.5 text-xs text-[#09152B] placeholder:text-[#334155] focus:outline-none focus:border-[#1E40AF]"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-xs font-semibold cursor-pointer"
          >
            Add
          </button>
        </form>
        {idError && <p className="text-xs text-[#B91C1C] font-medium">{idError}</p>}
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search F2P Vault..."
          className="w-full rounded-lg bg-[#F1F5FB] border border-[#D5E0F0] px-3 py-1.5 text-xs text-[#09152B] placeholder:text-[#334155] focus:outline-none focus:border-[#1E40AF]"
        />
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-2">
        {filteredItems.map((item) => {
          const done = item.status === 'claimed' || item.status === 'already_owned';
          const skipped = item.status === 'skipped';
          return (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-[#D5E0F0] bg-white px-3 py-2"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold leading-[1.4] text-[#09152B] truncate">
                  {item.title}
                </div>
                <div className="text-xs leading-[1.4] text-[#334155] truncate">
                  Steam · {item.status.replace('_', ' ')}
                  {item.actionReason ? ` — ${item.actionReason}` : ''}
                </div>
              </div>
              {done ? (
                <span className="px-2 py-0.5 rounded-md bg-[#ECFDF5] text-[#15803D] text-[11px] font-semibold border border-[#BBF7D0]">
                  {item.status === 'already_owned' ? '✓ Owned' : '✓ Claimed'}
                </span>
              ) : skipped ? (
                <span className="px-2 py-0.5 rounded-md bg-[#F1F5FB] text-[#334155] text-[11px] font-semibold border border-[#D5E0F0]">
                  Skipped
                </span>
              ) : (
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => onClaimOne(item.id)}
                  className="px-3 py-1 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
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
