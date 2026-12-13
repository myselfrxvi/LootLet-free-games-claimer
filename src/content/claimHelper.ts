import { pickNextAutoClickLabel } from './pageInspector';
import type { ActiveTabClaimContext } from '../shared/messaging';
import {
  isSteamAgeCheckPage,
  markSteamAgeCheckPassed,
  readSteamKeyResult,
  takeSteamAgeCheckMark,
} from './steamHelpers';
import {
  markEpicSecurityResume,
  realClick,
  takeEpicSecurityResume,
  tryGogCodeRedemption,
  tryLegacyGamesRedemption,
  tryMicrosoftCodeRedemption,
} from './redeemHelpers';
import { runEpicAutonomousClaim } from './epicClaimer';

const BANNER_ID = 'lootlet-guided-claim-banner';

function detectCaptchaElement(): boolean {
  const selectors = [
    'iframe[src*="hcaptcha"]',
    'iframe[src*="recaptcha"]',
    'iframe[src*="arkoselabs"]',
    'iframe[src*="challenges.cloudflare.com"]',
    '.h-captcha',
    '.g-recaptcha',
    '[data-hcaptcha-widget-id]',
  ];
  return selectors.some((sel) => Boolean(document.querySelector(sel)));
}

function detectLoginForm(): boolean {
  const hasPasswordInput = Boolean(document.querySelector('input[type="password"]'));
  const path = window.location.pathname.toLowerCase();
  return hasPasswordInput || path.includes('/login') || path.includes('/signin');
}

function findClickableButtons(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll('button, a[role="button"]')).filter(
    (el): el is HTMLButtonElement => {
      if (!(el instanceof HTMLElement)) return false;
      const style = window.getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden';
    },
  );
}

let lastRenderKey = '';

function renderStatusBanner(
  message: string,
  itemId: string,
  options: { showConfirmButton: boolean; remainingPendingCount: number },
): void {
  // Only render visual floating banner in the top-level window, never inside checkout iframes
  if (window !== window.top) {
    return;
  }
  const nextKey = `${itemId}|${options.showConfirmButton}|${options.remainingPendingCount}|${message}`;
  if (nextKey === lastRenderKey && document.getElementById(BANNER_ID)) {
    return;
  }
  lastRenderKey = nextKey;

  let banner = document.getElementById(BANNER_ID);
  if (!banner) {
    banner = document.createElement('div');
    banner.id = BANNER_ID;
    Object.assign(banner.style, {
      position: 'fixed',
      bottom: '16px',
      right: '16px',
      zIndex: '2147483647',
      background: '#FFFFFF',
      color: '#0F1F3D',
      border: '2px solid #1D4ED8',
      borderRadius: '10px',
      padding: '12px 14px',
      fontFamily: 'system-ui, sans-serif',
      fontSize: '13px',
      boxShadow: '0 10px 28px rgba(15, 31, 61, 0.18)',
      maxWidth: '340px',
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
    });
    document.body.appendChild(banner);
  }

  banner.textContent = '';
  const title = document.createElement('div');
  title.style.fontWeight = '700';
  title.style.color = '#1D4ED8';
  title.textContent = 'LootLet';
  const body = document.createElement('div');
  body.textContent = message;
  banner.append(title, body);

  const actions = document.createElement('div');
  actions.style.display = 'flex';
  actions.style.gap = '8px';
  actions.style.flexWrap = 'wrap';

  if (options.showConfirmButton) {
    const btn = document.createElement('button');
    btn.textContent = 'Mark as Claimed';
    Object.assign(btn.style, {
      background: '#22c55e',
      color: '#052e16',
      border: 'none',
      borderRadius: '6px',
      padding: '6px 10px',
      fontWeight: '600',
      cursor: 'pointer',
    });
    btn.addEventListener('click', () => {
      void (async () => {
        const res = (await chrome.runtime
          .sendMessage({
            type: 'CONTENT_CLAIM_EVENT',
            itemId,
            status: 'claimed',
          })
          .catch(() => null)) as { remainingPendingCount?: number } | null;

        const nextCount = res?.remainingPendingCount ?? options.remainingPendingCount;
        if (nextCount > 0) {
          renderStatusBanner(`Claimed! ${nextCount} more pending game(s) ready.`, itemId, {
            showConfirmButton: false,
            remainingPendingCount: nextCount,
          });
        } else {
          banner?.remove();
        }
      })();
    });
    actions.appendChild(btn);
  }

  if (options.remainingPendingCount > 0 && !options.showConfirmButton) {
    const nextBtn = document.createElement('button');
    nextBtn.textContent = `Next Pending (${options.remainingPendingCount})`;
    Object.assign(nextBtn.style, {
      background: '#F97316',
      color: '#FFFFFF',
      border: 'none',
      borderRadius: '6px',
      padding: '6px 10px',
      fontWeight: '700',
      cursor: 'pointer',
    });
    nextBtn.addEventListener('click', () => {
      void chrome.runtime.sendMessage({ type: 'OPEN_NEXT_ACTION_TAB' });
    });
    actions.appendChild(nextBtn);
  }

  if (actions.childElementCount > 0) {
    banner.appendChild(actions);
  }
}

async function syncEpicFreeGamesHub(): Promise<void> {
  if (
    window.location.hostname !== 'store.epicgames.com' ||
    !window.location.pathname.includes('/free-games')
  ) {
    return;
  }
  const ownedSlugs: string[] = [];
  const links = Array.from(document.querySelectorAll('a[href*="/p/"]'));
  for (const link of links) {
    const text = (link.textContent ?? '').toLowerCase();
    if (!text.includes('in library')) continue;
    const href = link.getAttribute('href') ?? '';
    const slug = href.match(/\/p\/([^/?#]+)/i)?.[1];
    if (slug) ownedSlugs.push(slug);
  }
  if (ownedSlugs.length > 0) {
    await chrome.runtime.sendMessage({ type: 'EPIC_OWNERSHIP_SYNC', ownedSlugs }).catch(() => {});
  }
}

async function trySameOriginSteamClaim(itemId: string): Promise<'claimed' | 'skipped' | 'none'> {
  if (window.location.hostname !== 'store.steampowered.com') {
    return 'none';
  }
  const sessionMatch = document.cookie.match(/(?:^|;\s*)sessionid=([^;]+)/);
  const sessionId = sessionMatch?.[1];
  if (!sessionId) return 'none';

  const html = document.documentElement?.innerHTML ?? '';
  const subIds = new Set<string>();
  for (const m of html.matchAll(/AddFreeLicense\s*\(\s*(\d+)/gi)) {
    if (m[1]) subIds.add(m[1]);
  }
  for (const m of html.matchAll(/addToCart\s*\(\s*(\d+)/gi)) {
    if (m[1]) subIds.add(m[1]);
  }
  if (subIds.size === 0) {
    for (const m of html.matchAll(/name=["']subid["'][^>]*value=["'](\d+)["']/gi)) {
      if (m[1]) subIds.add(m[1]);
    }
  }
  if (subIds.size === 0) return 'none';

  for (const subId of subIds) {
    try {
      const res = await fetch('/checkout/addfreelicense', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        body: new URLSearchParams({
          action: 'add_to_cart',
          sessionid: decodeURIComponent(sessionId),
          subid: subId,
        }).toString(),
      });
      const text = await res.text();
      const lower = text.toLowerCase();
      if (lower.includes('requires ownership of another product') || lower.includes('must own the base game')) {
        await chrome.runtime.sendMessage({ type: 'CONTENT_CLAIM_EVENT', itemId, status: 'skipped' }).catch(() => {});
        return 'skipped';
      }
      try {
        const json = JSON.parse(text) as { success?: number; purchaseresultdetail?: number };
        if (json.purchaseresultdetail === 24) {
          await chrome.runtime.sendMessage({ type: 'CONTENT_CLAIM_EVENT', itemId, status: 'skipped' }).catch(() => {});
          return 'skipped';
        }
        if (json.purchaseresultdetail === 9 || json.success === 1 || json.purchaseresultdetail === 0) {
          await chrome.runtime.sendMessage({ type: 'CONTENT_CLAIM_EVENT', itemId, status: 'claimed' }).catch(() => {});
          return 'claimed';
        }
      } catch {
        if (
          res.ok &&
          (lower.includes('add_free_content_success') ||
            lower.includes('has been added to your account') ||
            lower.includes('already in your steam library'))
        ) {
          await chrome.runtime.sendMessage({ type: 'CONTENT_CLAIM_EVENT', itemId, status: 'claimed' }).catch(() => {});
          return 'claimed';
        }
      }
    } catch {
      // Try next subId
    }
  }
  return 'none';
}

async function runGuidedCheck(): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;

  if (window === window.top) {
    window.setTimeout(() => {
      void syncEpicFreeGamesHub();
    }, 1500);
  }

  const context = (await chrome.runtime
    .sendMessage({ type: 'GET_ACTIVE_TAB_CLAIM_CONTEXT' })
    .catch(() => null)) as ActiveTabClaimContext | null;

  if (!context?.itemId) return;
  const { itemId, claimUrl, awaitingLogin, remainingPendingCount } = context;

  // Handle Epic Cloudflare / security check reload resume & autonomous iframe checkout
  if (window === window.top && window.location.hostname.includes('epicgames.com')) {
    if (takeEpicSecurityResume(window.sessionStorage, window.location.href)) {
      renderStatusBanner('Security check passed — resuming Epic claim...', itemId, {
        showConfirmButton: true,
        remainingPendingCount,
      });
    }
    if (!detectLoginForm() && !window.location.pathname.includes('/free-games')) {
      await runEpicAutonomousClaim({
        onStatus: (msg, showConfirmButton) => {
          renderStatusBanner(msg, itemId, { showConfirmButton, remainingPendingCount });
        },
        onNeedsAttention: async (reason) => {
          await chrome.runtime
            .sendMessage({ type: 'CONTENT_TAB_NEEDS_ATTENTION', itemId, reason })
            .catch(() => {});
          renderStatusBanner(reason, itemId, { showConfirmButton: true, remainingPendingCount });
        },
        onResult: async (status) => {
          await chrome.runtime
            .sendMessage({ type: 'CONTENT_CLAIM_EVENT', itemId, status })
            .catch(() => {});
        },
      });
      return;
    }
  }

  // Handle Steam age gate & key activation pages
  if (window === window.top && window.location.hostname === 'store.steampowered.com') {
    if (isSteamAgeCheckPage(window.location.href)) {
      const alreadyPassed = takeSteamAgeCheckMark(window.sessionStorage, window.location.href);
      if (!alreadyPassed) {
        markSteamAgeCheckPassed(window.sessionStorage, window.location.href);
        await chrome.runtime.sendMessage({ type: 'STEAM_PASS_AGE_CHECK' }).catch(() => {});
        return;
      }
    }

    if (window.location.pathname.startsWith('/account/registerkey')) {
      const submitted = await chrome.runtime.sendMessage({ type: 'STEAM_REGISTER_KEY' }).catch(() => false);
      if (submitted) {
        for (let attempt = 0; attempt < 40; attempt++) {
          const result = readSteamKeyResult(document);
          if (result) {
            const status =
              result.outcome === 'claimed'
                ? 'claimed'
                : result.outcome === 'already_owned'
                  ? 'already_owned'
                  : 'needs_action';
            await chrome.runtime
              .sendMessage({ type: 'CONTENT_CLAIM_EVENT', itemId, status })
              .catch(() => {});
            renderStatusBanner(result.message, itemId, {
              showConfirmButton: status === 'needs_action',
              remainingPendingCount,
            });
            return;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      }
    }

    const steamOutcome = await trySameOriginSteamClaim(itemId);
    if (steamOutcome === 'claimed') {
      renderStatusBanner('Added to your Steam library!', itemId, {
        showConfirmButton: false,
        remainingPendingCount,
      });
      return;
    }
    if (steamOutcome === 'skipped') {
      renderStatusBanner('Skipped — requires owning the base game.', itemId, {
        showConfirmButton: false,
        remainingPendingCount,
      });
      return;
    }
  }

  // After sign-in completes, redirect straight to the game's claim URL instead of sitting on store home
  if (awaitingLogin && !detectLoginForm() && claimUrl && !window.location.href.startsWith(claimUrl)) {
    await chrome.runtime.sendMessage({ type: 'CLEAR_AWAITING_LOGIN' }).catch(() => {});
    window.location.assign(claimUrl);
    return;
  }

  const clickedLabels = new Set<string>();
  let notifiedAttention = false;

  const evaluate = () => {
    const buttons = findClickableButtons();
    const inspection = pickNextAutoClickLabel(
      {
        hasCaptcha: detectCaptchaElement(),
        hasLoginForm: detectLoginForm(),
        bodyText: document.body?.innerText?.slice(0, 5000) ?? '',
        candidateButtons: buttons.map((b) => b.innerText || b.textContent || ''),
      },
      clickedLabels,
    );

    if (inspection.kind === 'claimed') {
      void (async () => {
        const res = (await chrome.runtime
          .sendMessage({
            type: 'CONTENT_CLAIM_EVENT',
            itemId,
            status: 'claimed',
          })
          .catch(() => null)) as { remainingPendingCount?: number } | null;
        const left = res?.remainingPendingCount ?? remainingPendingCount;
        renderStatusBanner(
          left > 0
            ? `Claimed! ${left} more pending game(s) left.`
            : 'Game claimed! You can close this tab.',
          itemId,
          { showConfirmButton: false, remainingPendingCount: left },
        );
      })();
      return true;
    }

    if (inspection.kind === 'requires_base_game') {
      void chrome.runtime
        .sendMessage({
          type: 'CONTENT_CLAIM_EVENT',
          itemId,
          status: 'skipped',
        })
        .catch(() => {});
      renderStatusBanner('Skipped — this DLC requires owning the base game.', itemId, {
        showConfirmButton: false,
        remainingPendingCount,
      });
      return true;
    }

    if (window.location.hostname.includes('gog.com') && window.location.pathname.includes('/redeem')) {
      void tryGogCodeRedemption().then((gogRes) => {
        if (gogRes === 'claimed' || gogRes === 'already_owned') {
          void chrome.runtime.sendMessage({ type: 'CONTENT_CLAIM_EVENT', itemId, status: gogRes }).catch(() => {});
        }
      });
    }

    if (
      window.location.hostname === 'account.microsoft.com' ||
      window.location.hostname === 'www.microsoft.com'
    ) {
      void tryMicrosoftCodeRedemption().then((msRes) => {
        if (msRes === 'claimed' || msRes === 'already_owned') {
          void chrome.runtime.sendMessage({ type: 'CONTENT_CLAIM_EVENT', itemId, status: msRes }).catch(() => {});
        }
      });
    }

    if (window.location.hostname.includes('legacygames.com')) {
      void tryLegacyGamesRedemption().then((legRes) => {
        if (legRes === 'claimed') {
          void chrome.runtime.sendMessage({ type: 'CONTENT_CLAIM_EVENT', itemId, status: 'claimed' }).catch(() => {});
        }
      });
    }

    if (inspection.kind === 'unavailable_region') {
      void chrome.runtime
        .sendMessage({
          type: 'CONTENT_CLAIM_EVENT',
          itemId,
          status: 'skipped',
        })
        .catch(() => {});
      renderStatusBanner('Skipped — not available in your region.', itemId, {
        showConfirmButton: false,
        remainingPendingCount,
      });
      return true;
    }

    if (inspection.kind === 'captcha_or_login') {
      if (window.location.hostname.includes('epicgames.com')) {
        markEpicSecurityResume(window.sessionStorage, window.location.href);
      }
      if (!notifiedAttention) {
        notifiedAttention = true;
        void chrome.runtime
          .sendMessage({
            type: 'CONTENT_TAB_NEEDS_ATTENTION',
            itemId,
            reason: inspection.reason,
          })
          .catch(() => {});
      }
      renderStatusBanner(inspection.reason, itemId, {
        showConfirmButton: true,
        remainingPendingCount,
      });
      return false;
    }

    if (inspection.kind === 'ready_to_click') {
      const targetBtn = buttons.find(
        (b) =>
          (b.innerText || b.textContent || '').trim().toLowerCase() ===
          inspection.buttonText.toLowerCase(),
      );
      if (targetBtn) {
        clickedLabels.add(inspection.buttonText.trim().toLowerCase());
        renderStatusBanner(`Advancing "${inspection.buttonText}"...`, itemId, {
          showConfirmButton: true,
          remainingPendingCount,
        });
        realClick(targetBtn);
        return false;
      }
    }

    renderStatusBanner('Complete checkout on this page, then click Mark as Claimed.', itemId, {
      showConfirmButton: true,
      remainingPendingCount,
    });
    return false;
  };

  if (evaluate()) return;

  const interval = window.setInterval(() => {
    if (evaluate()) {
      window.clearInterval(interval);
    }
  }, 1500);
}

void runGuidedCheck();
