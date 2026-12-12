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
  unclaimed: { label: 'Unclaimed', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  queued: { label: 'Queued', cls: 'bg-slate-700 text-slate-300 border-slate-600' },
  claiming: { label: 'Claiming...', cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' },
  claimed: { label: 'Claimed', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  already_owned: { label: 'Owned', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  needs_action: { label: 'Needs Action', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  failed: { label: 'Failed', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
  skipped: { label: 'Skipped', cls: 'bg-slate-700/60 text-slate-400 border-slate-600' },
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
    <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-2.5 flex gap-2.5 hover:border-slate-700 transition">
      <div className="w-20 h-14 rounded-lg overflow-hidden bg-slate-800 shrink-0 flex items-center justify-center">
        {item.imageUrl ? (
          <img
            src={item.imageUrl}
            alt={item.title}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <span className="text-[10px] font-bold uppercase text-slate-500">{item.store}</span>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => onOpenUrl(item.url)}
            className="text-left text-xs font-semibold text-slate-100 hover:text-sky-300 truncate cursor-pointer"
            title={item.title}
          >
            {item.title}
          </button>
          <span className={`shrink-0 px-1.5 py-0.5 text-[10px] rounded border ${badge.cls}`}>
            {badge.label}
          </span>
        </div>

        <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-400">
          <span className="font-medium text-slate-300">{STORE_LABELS[item.store]}</span>
          {item.isDlc && (
            <span className="px-1 py-0.2 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
              DLC
            </span>
          )}
          <span>•</span>
          <span>{item.worth}</span>
          <span>•</span>
          <span>{formatTimeRemaining(item.endsAt)}</span>
        </div>

        {item.actionReason &&
          ((item.status !== 'claimed' && item.status !== 'already_owned') ||
            item.redeemStatus === 'pending_manual') && (
            <p className="mt-1 text-[10px] text-amber-300/90 truncate" title={item.actionReason}>
              {item.actionReason}
            </p>
          )}

        {item.redeemCode && (
          <div className="mt-1.5 flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-md px-2 py-1">
            <code className="text-[10px] text-emerald-300 font-mono truncate flex-1">
              {item.redeemCode}
            </code>
            <button
              type="button"
              onClick={handleCopyCode}
              className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
            {item.redeemUrl && (
              <button
                type="button"
                onClick={() => onOpenUrl(item.redeemUrl!)}
                className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold cursor-pointer"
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
                  className="px-2 py-1 rounded-md bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-[11px] font-semibold cursor-pointer"
                >
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenActionTab(item.id)}
                className="px-2 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-semibold cursor-pointer"
              >
                Open Action Tab
              </button>
            </>
          ) : canClaim ? (
            <button
              type="button"
              disabled={queueRunning}
              onClick={() => onClaimOne(item.id)}
              className="px-2 py-1 rounded-md bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-[11px] font-semibold cursor-pointer"
            >
              Claim
            </button>
          ) : null}

          {item.status !== 'claimed' && item.status !== 'already_owned' && (
            <>
              <button
                type="button"
                onClick={() => onMarkStatus(item.id, 'claimed')}
                className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] cursor-pointer"
              >
                Mark Claimed
              </button>
              {item.status !== 'skipped' && (
                <button
                  type="button"
                  onClick={() => onMarkStatus(item.id, 'skipped')}
                  className="px-2 py-1 rounded-md bg-slate-800/60 hover:bg-slate-700 text-slate-400 text-[10px] cursor-pointer"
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
