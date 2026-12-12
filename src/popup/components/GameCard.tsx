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
  unclaimed: { label: 'Unclaimed', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  queued: { label: 'Queued', cls: 'bg-[#EEF3FB] text-[#4E607D] border-[#DCE5F2]' },
  claiming: { label: 'Claiming...', cls: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]' },
  claimed: { label: 'Claimed', cls: 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]' },
  already_owned: { label: 'Owned', cls: 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]' },
  needs_action: { label: 'Needs Action', cls: 'bg-[#FFF7ED] text-[#C2410C] border-[#FDBA74]' },
  failed: { label: 'Failed', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' },
  skipped: { label: 'Skipped', cls: 'bg-[#EEF3FB] text-[#4E607D] border-[#DCE5F2]' },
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
    <div className="rounded-xl border border-[#DCE5F2] bg-white p-2.5 flex gap-2.5 hover:border-[#93C5FD] transition">
      <div className="w-20 h-14 rounded-lg overflow-hidden bg-[#EEF3FB] border border-[#DCE5F2] shrink-0 flex items-center justify-center">
        {item.imageUrl && !imgError ? (
          <img
            src={item.imageUrl}
            alt={item.title}
            className="w-full h-full object-cover"
            loading="lazy"
            onError={() => setImgError(true)}
          />
        ) : (
          <span className="text-[10px] font-bold uppercase text-[#1D4ED8]">{item.store}</span>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => onOpenUrl(item.url)}
            className="text-left text-[13px] font-semibold text-[#0F1F3D] hover:text-[#1D4ED8] truncate cursor-pointer"
            title={item.title}
          >
            {item.title}
          </button>
          <span className={`shrink-0 px-1.5 py-0.5 text-[10px] font-semibold rounded-md border ${badge.cls}`}>
            {badge.label}
          </span>
        </div>

        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#4E607D]">
          <span className="font-semibold text-[#1D4ED8]">{STORE_LABELS[item.store]}</span>
          {item.isDlc && (
            <span className="px-1.5 py-0.2 rounded bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] text-[10px] font-medium">
              DLC
            </span>
          )}
          <span aria-hidden="true">/</span>
          <span>{item.worth}</span>
          <span aria-hidden="true">/</span>
          <span>{formatTimeRemaining(item.endsAt)}</span>
        </div>

        {item.actionReason &&
          ((item.status !== 'claimed' && item.status !== 'already_owned') ||
            item.redeemStatus === 'pending_manual') && (
            <p className="mt-1 text-[11px] font-medium text-[#C2410C] truncate" title={item.actionReason}>
              {item.actionReason}
            </p>
          )}

        {item.redeemCode && (
          <div className="mt-1.5 flex items-center gap-1.5 bg-[#EEF3FB] border border-[#DCE5F2] rounded-lg px-2 py-1">
            <code className="text-[10px] text-[#0F1F3D] font-mono font-semibold truncate flex-1">
              {item.redeemCode}
            </code>
            <button
              type="button"
              onClick={handleCopyCode}
              className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white border border-[#DCE5F2] hover:border-[#1D4ED8] text-[#1D4ED8] cursor-pointer"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
            {item.redeemUrl && (
              <button
                type="button"
                onClick={() => onOpenUrl(item.redeemUrl!)}
                className="text-[10px] px-2 py-0.5 rounded bg-[#F97316] hover:bg-[#EA580C] text-white font-semibold cursor-pointer"
              >
                Redeem
              </button>
            )}
          </div>
        )}

        <div className="mt-2 flex items-center flex-wrap gap-1.5">
          {item.status === 'needs_action' ? (
            <>
              {supportsRetry && (
                <button
                  type="button"
                  disabled={queueRunning}
                  onClick={() => onClaimOne(item.id)}
                  className="px-2.5 py-1 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
                >
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenActionTab(item.id)}
                className="px-2.5 py-1 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-[11px] font-semibold cursor-pointer"
              >
                Open Action Tab
              </button>
            </>
          ) : canClaim ? (
            <button
              type="button"
              disabled={queueRunning}
              onClick={() => onClaimOne(item.id)}
              className="px-2.5 py-1 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
            >
              Claim
            </button>
          ) : null}

          {item.status !== 'claimed' && item.status !== 'already_owned' && (
            <>
              <button
                type="button"
                onClick={() => onMarkStatus(item.id, 'claimed')}
                className="px-2 py-1 rounded-lg bg-[#EEF3FB] hover:bg-[#DCE5F2] text-[#0F1F3D] text-[10px] font-medium cursor-pointer"
              >
                Mark Claimed
              </button>
              {item.status !== 'skipped' && (
                <button
                  type="button"
                  onClick={() => onMarkStatus(item.id, 'skipped')}
                  className="px-2 py-1 rounded-lg bg-white border border-[#DCE5F2] hover:bg-[#EEF3FB] text-[#4E607D] text-[10px] font-medium cursor-pointer"
                >
                  Skip
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
