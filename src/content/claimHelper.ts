import { inspectPageState } from './pageInspector';

const BANNER_ID = 'fgc-guided-claim-banner';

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

function renderStatusBanner(message: string, itemId: string, showConfirmButton: boolean): void {
  const nextKey = `${itemId}|${showConfirmButton}|${message}`;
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
      background: '#0f172a',
      color: '#f8fafc',
      border: '1px solid #38bdf8',
      borderRadius: '10px',
      padding: '12px 14px',
      fontFamily: 'system-ui, sans-serif',
      fontSize: '13px',
      boxShadow: '0 10px 25px rgba(0,0,0,0.45)',
      maxWidth: '340px',
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
    });
    document.body.appendChild(banner);
  }

  banner.textContent = '';
  const title = document.createElement('div');
  title.style.fontWeight = '600';
  title.textContent = 'Free Games Claimer';
  const body = document.createElement('div');
  body.textContent = message;
  banner.append(title, body);

  if (showConfirmButton) {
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
      alignSelf: 'flex-start',
    });
    btn.addEventListener('click', () => {
      chrome.runtime.sendMessage({
        type: 'CONTENT_CLAIM_EVENT',
        itemId,
        status: 'claimed',
      });
      banner?.remove();
    });
    banner.appendChild(btn);
  }
}

async function runGuidedCheck(): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;

  const context = (await chrome.runtime
    .sendMessage({ type: 'GET_ACTIVE_TAB_CLAIM_CONTEXT' })
    .catch(() => null)) as { itemId?: string } | null;

  if (!context?.itemId) return;
  const itemId = context.itemId;
  let hasAutoClickedOnce = false;

  const evaluate = () => {
    const buttons = findClickableButtons();
    const inspection = inspectPageState({
      hasCaptcha: detectCaptchaElement(),
      hasLoginForm: detectLoginForm(),
      bodyText: document.body?.innerText?.slice(0, 5000) ?? '',
      candidateButtons: buttons.map((b) => b.innerText || b.textContent || ''),
    });

    if (inspection.kind === 'claimed') {
      chrome.runtime.sendMessage({
        type: 'CONTENT_CLAIM_EVENT',
        itemId,
        status: 'claimed',
      });
      renderStatusBanner('Game claimed! You can close this tab or continue.', itemId, false);
      return true;
    }

    if (inspection.kind === 'captcha_or_login') {
      renderStatusBanner(inspection.reason, itemId, true);
      return false;
    }

    if (inspection.kind === 'ready_to_click' && !hasAutoClickedOnce) {
      const targetBtn = buttons.find(
        (b) => (b.innerText || b.textContent || '').trim().toLowerCase() === inspection.buttonText.toLowerCase(),
      );
      if (targetBtn) {
        hasAutoClickedOnce = true;
        renderStatusBanner(`Advancing "${inspection.buttonText}"...`, itemId, true);
        targetBtn.click();
        return false;
      }
    }

    renderStatusBanner('Complete checkout on this page, then click Mark as Claimed.', itemId, true);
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
