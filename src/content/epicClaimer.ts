import { markEpicSecurityResume, realClick } from './redeemHelpers';

const BUY_BUTTON_SELECTOR = 'button[class*="_sidebarBuyButton_"], [data-testid="purchase-cta-button"]';
const CONTENT_GATE_SELECTOR = 'section[data-testid="content-gate"]';
const GATE_LOADING_SELECTOR = '[data-testid="content-gate-loading"]';
const SECURITY_CHECK_SELECTOR = '.cf_challenge_container, #challenge-form, #challenge-running';
const LAUNCHER_PROMPT_SELECTOR = [
  '#launcher-onboard-install-prompt-title',
  '#launcher-onboard-rewards-intro-title',
  '#launcher-onboard-install-retry-title',
].join(', ');

const CONFIRMATION_TEXT = /thanks for your order|it['’]s all yours|has been added to your library/i;
const REGION_GATE_TEXT = /unavailable in your (?:platform or )?region/i;

const CAPTCHA_SELECTORS = [
  'iframe[src*="hcaptcha"]',
  'iframe[src*="recaptcha"]',
  'iframe[src*="arkoselabs"]',
  'iframe[src*="challenges.cloudflare.com"]',
  '.h-captcha',
  '.g-recaptcha',
  '[data-hcaptcha-widget-id]',
];

export type EpicPageState =
  | { kind: 'get'; button: HTMLButtonElement }
  | { kind: 'owned' }
  | { kind: 'signedOut' }
  | { kind: 'gate' }
  | { kind: 'unavailable' }
  | { kind: 'securityCheck' }
  | { kind: 'loading' }
  | { kind: 'unknown' };

export function withEpicEnglishLocale(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.hostname.includes('epicgames.com')) return rawUrl;
    if (/^\/[a-z]{2}(?:-[A-Z]{2})?(\/|$)/.test(parsed.pathname)) {
      parsed.pathname = parsed.pathname.replace(/^\/[a-z]{2}(?:-[A-Z]{2})?(?=\/|$)/, '/en-US');
    } else if (parsed.pathname.startsWith('/p/') || parsed.pathname.startsWith('/bundles/')) {
      parsed.pathname = `/en-US${parsed.pathname}`;
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function sameOriginFrameDocuments(root: Document): Document[] {
  const docs: Document[] = [];
  const frames = root.querySelectorAll('iframe');
  for (const frame of frames) {
    try {
      const childDoc = frame.contentDocument || frame.contentWindow?.document;
      if (childDoc) {
        docs.push(childDoc, ...sameOriginFrameDocuments(childDoc));
      }
    } catch {
      // Cross-origin iframe (e.g. hCaptcha) — skip cleanly
    }
  }
  return docs;
}

export function countEpicOwnedButtons(doc: Document): number {
  const buttons = doc.querySelectorAll<HTMLButtonElement>(BUY_BUTTON_SELECTOR);
  let count = 0;
  for (const btn of buttons) {
    if ((btn.innerText || btn.textContent || '').trim().toLowerCase() === 'in library') {
      count++;
    }
  }
  return count;
}

export function findEpicGetButton(doc: Document): HTMLButtonElement | null {
  const buttons = doc.querySelectorAll<HTMLButtonElement>(BUY_BUTTON_SELECTOR);
  for (const btn of buttons) {
    const label = (btn.innerText || btn.textContent || '').trim().toLowerCase();
    if (label === 'get' && !btn.disabled) {
      return btn;
    }
  }
  return null;
}

export function readEpicPageState(doc: Document): EpicPageState {
  if (doc.querySelector(SECURITY_CHECK_SELECTOR) || /^just a moment/i.test(doc.title ?? '')) {
    return { kind: 'securityCheck' };
  }
  const gate = doc.querySelector<HTMLElement>(CONTENT_GATE_SELECTOR);
  if (gate) {
    const gateText = gate.innerText || gate.textContent || '';
    return REGION_GATE_TEXT.test(gateText) ? { kind: 'unavailable' } : { kind: 'gate' };
  }
  if (doc.querySelector(GATE_LOADING_SELECTOR)) {
    return { kind: 'loading' };
  }
  const getBtn = findEpicGetButton(doc);
  if (getBtn) return { kind: 'get', button: getBtn };
  if (countEpicOwnedButtons(doc) > 0) return { kind: 'owned' };

  const anyBuyBtn = doc.querySelector<HTMLButtonElement>(BUY_BUTTON_SELECTOR);
  if (anyBuyBtn && (anyBuyBtn.innerText || anyBuyBtn.textContent || '').trim().toLowerCase() === 'loading') {
    return { kind: 'loading' };
  }
  if (doc.querySelector('a[href*="/id/login"], [data-testid="login-button"]')) {
    return { kind: 'signedOut' };
  }
  return { kind: 'unknown' };
}

export function readEpicPurchaseDone(
  page: Document,
  roots: readonly Document[],
  ownedAtGet: number,
): 'confirmed' | 'launcher_prompt' | 'in_library' | null {
  if (roots.some((r) => CONFIRMATION_TEXT.test(r.body?.innerText ?? ''))) return 'confirmed';
  if (roots.some((r) => r.querySelector(LAUNCHER_PROMPT_SELECTOR) !== null)) return 'launcher_prompt';
  if (countEpicOwnedButtons(page) > ownedAtGet) return 'in_library';
  return null;
}

function findButtonByExactText(doc: Document, label: string): HTMLButtonElement | null {
  const target = label.toLowerCase();
  const candidates = doc.querySelectorAll<HTMLButtonElement>('button, a[role="button"]');
  for (const btn of candidates) {
    if (btn.disabled) continue;
    const text = (btn.innerText || btn.textContent || '').trim().toLowerCase();
    if (text === target) return btn;
  }
  return null;
}

function findDeviceNotSupportedContinue(doc: Document): HTMLButtonElement | null {
  const dialogs = doc.querySelectorAll<HTMLElement>('[role="dialog"]');
  for (const dialog of dialogs) {
    const text = (dialog.innerText || dialog.textContent || '').toLowerCase();
    if (text.includes('device not supported') || text.includes('not compatible')) {
      const btn = findButtonByExactText(doc, 'continue');
      if (btn && dialog.contains(btn)) return btn;
    }
  }
  return null;
}

function isCaptchaInRoots(roots: readonly Document[]): boolean {
  return roots.some((root) => CAPTCHA_SELECTORS.some((sel) => Boolean(root.querySelector(sel))));
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const rnd = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;

export interface EpicClaimCallbacks {
  onStatus: (message: string, showConfirmButton: boolean) => void;
  onNeedsAttention: (reason: string) => Promise<void>;
  onResult: (status: 'claimed' | 'already_owned' | 'skipped' | 'needs_action') => Promise<void>;
}

export async function runEpicAutonomousClaim(callbacks: EpicClaimCallbacks): Promise<void> {
  callbacks.onStatus('Checking Epic Games Store page...', false);
  await wait(rnd(200, 500));

  // Wait up to 35s for client-side hydration ("Get" / "In Library" / gate)
  const hydrationDeadline = Date.now() + 35_000;
  let state = readEpicPageState(document);
  while (
    Date.now() < hydrationDeadline &&
    (state.kind === 'loading' || state.kind === 'unknown')
  ) {
    await wait(500);
    state = readEpicPageState(document);
  }

  if (state.kind === 'securityCheck' || state.kind === 'gate') {
    markEpicSecurityResume(window.sessionStorage, window.location.href);
    await callbacks.onNeedsAttention('Security check or age gate — complete it in this tab to resume.');
    const gateDeadline = Date.now() + 10 * 60_000;
    while (Date.now() < gateDeadline) {
      await wait(1000);
      state = readEpicPageState(document);
      if (state.kind === 'get' || state.kind === 'owned' || state.kind === 'signedOut' || state.kind === 'unavailable') {
        break;
      }
    }
  }

  if (state.kind === 'unavailable') {
    callbacks.onStatus('Skipped — not available in your region or platform.', false);
    await callbacks.onResult('skipped');
    return;
  }

  if (state.kind === 'owned') {
    callbacks.onStatus('Already in your Epic library!', false);
    await callbacks.onResult('already_owned');
    return;
  }

  if (state.kind === 'signedOut') {
    await callbacks.onNeedsAttention('Sign in to Epic Games Store to claim this game.');
    return;
  }

  if (state.kind !== 'get') {
    await callbacks.onNeedsAttention('Could not find "Get" button on Epic page.');
    return;
  }

  const ownedAtGet = countEpicOwnedButtons(document);
  callbacks.onStatus('Clicking "Get" and driving checkout...', false);
  realClick(state.button);

  const CONFIRM_LABELS = ['i accept', 'add to library', 'place order'];
  const clickedLabels = new Set<string>();
  let captchaPending = false;
  let checkoutDeadline = Date.now() + 60_000;

  while (Date.now() < checkoutDeadline) {
    const roots = [...sameOriginFrameDocuments(document), document];
    const done = readEpicPurchaseDone(document, roots, ownedAtGet);
    if (done) {
      callbacks.onStatus('Claimed on Epic Games Store!', false);
      await callbacks.onResult('claimed');
      return;
    }

    if (isCaptchaInRoots(roots)) {
      if (!captchaPending) {
        captchaPending = true;
        checkoutDeadline = Math.max(checkoutDeadline, Date.now() + 10 * 60_000);
        await callbacks.onNeedsAttention('Solve the CAPTCHA in this tab — LootLet will finish checkout.');
      }
      await wait(1000);
      continue;
    }

    if (captchaPending) {
      captchaPending = false;
      clickedLabels.clear();
      await wait(2500);
      continue;
    }

    let dismissedDeviceModal = false;
    for (const root of roots) {
      const contBtn = findDeviceNotSupportedContinue(root);
      if (contBtn) {
        await wait(rnd(200, 400));
        realClick(contBtn);
        await wait(rnd(300, 600));
        dismissedDeviceModal = true;
        break;
      }
    }
    if (dismissedDeviceModal) continue;

    const pendingLabels = CONFIRM_LABELS.filter((l) => !clickedLabels.has(l));
    let clickedConfirm = false;
    for (const root of roots) {
      for (const label of pendingLabels) {
        const btn = findButtonByExactText(root, label);
        if (btn) {
          clickedLabels.add(label);
          await wait(rnd(200, 400));
          realClick(btn);
          checkoutDeadline = Math.max(checkoutDeadline, Date.now() + 30_000);
          await wait(rnd(800, 1200));
          clickedConfirm = true;
          break;
        }
      }
      if (clickedConfirm) break;
    }
    if (clickedConfirm) continue;

    await wait(250);
  }

  await callbacks.onNeedsAttention('Epic checkout timed out — finish manually or click Mark as Claimed.');
}
