import { useState } from 'react';
import { STORE_LABELS, type ClaimStatus, type FreeGameItem } from '../../shared/types';
import { formatTimeRemaining } from '../viewModel';

interface GameCardProps {
  item: FreeGameItem;
  queueRunning?: boolean;
  onClaimOne: (itemId: string) => void;
  onOpenActionTab: (itemId: string) => void;
  onMarkStatus: (itemId: string, status: ClaimStatus) => void;
  onOpenUrl: (url: string) => void;
}

const STATUS_STYLES: Record<ClaimStatus, { label: string; cls: string }> = {
  unclaimed: { label: 'Ready', cls: 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]' },
  queued: { label: 'Queued', cls: 'bg-[#F1F5FB] text-[#334155] border-[#D5E0F0]' },
  claiming: { label: 'Claiming', cls: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]' },
  claimed: { label: '✓ Claimed', cls: 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]' },
  already_owned: { label: '✓ Owned', cls: 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]' },
  needs_action: { label: '! Action', cls: 'bg-[#FFF7ED] text-[#C2410C] border-[#FDBA74]' },
  failed: { label: '× Failed', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' },
  skipped: { label: 'Skipped', cls: 'bg-[#F1F5FB] text-[#334155] border-[#D5E0F0]' },
};

const DIRECT_STORES = new Set(['steam', 'gog', 'prime']);

export function GameCard({
  item,
  queueRunning = false,
  onClaimOne,
  onOpenActionTab,
  onMarkStatus,
  onOpenUrl,
}: GameCardProps) {
  const [copied, setCopied] = useState(false);
  const [imgError, setImgError] = useState(false);
  const badge = STATUS_STYLES[item.status];
  const canClaim =
    item.status === 'unclaimed' || item.status === 'failed' || item.status === 'needs_action';
  const supportsRetry = DIRECT_STORES.has(item.store);

  const handleCopyCode = async () => {
    if (!item.redeemCode) return;
    await navigator.clipboard.writeText(item.redeemCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <article className="rounded-xl border border-[#D5E0F0] bg-white p-3 flex gap-3 hover:border-[#1E40AF] transition">
      <div className="w-20 h-14 rounded-lg overflow-hidden bg-[#F1F5FB] border border-[#D5E0F0] shrink-0 flex items-center justify-center">
        {item.imageUrl && !imgError ? (
          <img
            src={item.imageUrl}
            alt={item.title}
            className="w-full h-full object-cover"
            loading="lazy"
            onError={() => setImgError(true)}
          />
        ) : (
          <span className="text-[11px] font-bold uppercase text-[#1E40AF]">{item.store}</span>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => onOpenUrl(item.url)}
            className="font-display text-left text-sm font-bold leading-[1.35] text-[#09152B] hover:text-[#1E40AF] truncate cursor-pointer"
            title={item.title}
          >
            {item.title}
          </button>
          <span
            className={`shrink-0 px-2 py-0.5 text-[11px] font-semibold leading-[1.3] rounded-md border ${badge.cls}`}
          >
            {badge.label}
          </span>
        </div>

        <div className="mt-1 flex items-center flex-wrap gap-2 text-xs leading-[1.45] text-[#334155]">
          <span className="font-semibold text-[#1E40AF]">{STORE_LABELS[item.store]}</span>
          {item.isDlc && (
            <span className="px-1.5 py-0.2 rounded bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE] text-[11px] font-medium">
              DLC
            </span>
          )}
          {item.platform === 'mobile' && (
            <span className="px-1.5 py-0.2 rounded bg-[#FFF7ED] text-[#C2410C] border border-[#FED7AA] text-[11px] font-medium">
              Mobile
            </span>
          )}
          {typeof item.reviewPercent === 'number' && (
            <span className="text-[11px] font-semibold text-[#15803D]">
              {item.reviewPercent}% ★
            </span>
          )}
          <span>{item.worth}</span>
          <span>
            {item.kind === 'upcoming' && item.startsAt
              ? `Starts ${new Date(item.startsAt).toLocaleDateString()}`
              : formatTimeRemaining(item.endsAt)}
          </span>
        </div>

        {item.actionReason &&
          ((item.status !== 'claimed' && item.status !== 'already_owned') ||
            item.redeemStatus === 'pending_manual') && (
            <p className="mt-1 text-[11px] font-medium leading-[1.4] text-[#C2410C] truncate" title={item.actionReason}>
              {item.actionReason}
            </p>
          )}

        {item.redeemCode && (
          <div className="mt-2 flex items-center gap-2 bg-[#F1F5FB] border border-[#D5E0F0] rounded-lg px-2 py-1">
            <code className="text-[11px] text-[#09152B] font-mono font-semibold truncate flex-1">
              {item.redeemCode}
            </code>
            <button
              type="button"
              onClick={handleCopyCode}
              className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white border border-[#D5E0F0] hover:border-[#1E40AF] text-[#1E40AF] cursor-pointer"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
            {item.redeemUrl && (
              <button
                type="button"
                onClick={() => onOpenUrl(item.redeemUrl!)}
                className="text-[11px] px-2 py-0.5 rounded bg-[#EA580C] hover:bg-[#C2410C] text-white font-semibold cursor-pointer"
              >
                Redeem
              </button>
            )}
          </div>
        )}

        {item.kind !== 'upcoming' && (
          <div className="mt-2 flex items-center gap-3">
          {item.status === 'needs_action' ? (
            <>
              <button
                type="button"
                onClick={() => onOpenActionTab(item.id)}
                className="px-3 py-1 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold cursor-pointer"
              >
                Open Tab
              </button>
              {supportsRetry && (
                <button
                  type="button"
                  disabled={queueRunning}
                  onClick={() => onClaimOne(item.id)}
                  className="text-xs font-semibold text-[#1E40AF] hover:underline disabled:opacity-50 cursor-pointer"
                >
                  Retry
                </button>
              )}
            </>
          ) : canClaim ? (
            <button
              type="button"
              disabled={queueRunning}
              onClick={() => onClaimOne(item.id)}
              className="px-3 py-1 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              Claim
            </button>
          ) : null}

          {item.status !== 'claimed' && item.status !== 'already_owned' && (
            <>
              <button
                type="button"
                onClick={() => onMarkStatus(item.id, 'claimed')}
                className="text-xs font-medium text-[#334155] hover:text-[#15803D] cursor-pointer"
              >
                ✓ Done
              </button>
              {item.status !== 'skipped' && (
                <button
                  type="button"
                  onClick={() => onMarkStatus(item.id, 'skipped')}
                  className="text-xs font-medium text-[#334155] hover:text-[#09152B] cursor-pointer"
                >
                  Skip
                </button>
              )}
            </>
          )}
          </div>
        )}
      </div>
    </article>
  );
}
