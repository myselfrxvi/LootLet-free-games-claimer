export function realClick(el: HTMLElement): void {
  const opts: MouseEventInit = { bubbles: true, cancelable: true, view: window };
  el.dispatchEvent(new MouseEvent('mouseover', opts));
  el.dispatchEvent(new MouseEvent('mousedown', opts));
  el.dispatchEvent(new MouseEvent('mouseup', opts));
  el.click();
}

export function setControlledInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (setter) {
    setter.call(input, value);
  } else {
    input.value = value;
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function extractCodeFromUrl(href: string): string | null {
  try {
    const url = new URL(href);
    const paramCode = url.searchParams.get('code') ?? url.searchParams.get('key');
    if (paramCode?.trim()) return paramCode.trim();
    const gogPathMatch = url.pathname.match(/\/redeem\/([A-Za-z0-9-]{6,})/i);
    if (gogPathMatch?.[1]) return gogPathMatch[1].trim();
  } catch {
    // Ignore malformed URL
  }
  return null;
}

function findButtonByAnyText(labels: readonly string[]): HTMLButtonElement | null {
  const buttons = Array.from(document.querySelectorAll('button, input[type="submit"], a[role="button"]'));
  for (const label of labels) {
    const target = label.toLowerCase();
    for (const btn of buttons) {
      if (!(btn instanceof HTMLElement)) continue;
      const text = (btn.innerText || btn.textContent || (btn as HTMLInputElement).value || '').trim().toLowerCase();
      if (text === target && !(btn as HTMLButtonElement).disabled) {
        return btn as HTMLButtonElement;
      }
    }
  }
  return null;
}

export async function tryGogCodeRedemption(): Promise<'claimed' | 'already_owned' | 'pending'> {
  if (!window.location.hostname.includes('gog.com') || !window.location.pathname.includes('/redeem')) {
    return 'pending';
  }
  const code = extractCodeFromUrl(window.location.href);
  const input = document.querySelector<HTMLInputElement>('#codeInput');
  if (code && input && !input.value.trim()) {
    setControlledInputValue(input, code);
  }

  const submitBtn = findButtonByAnyText(['Continue', 'Redeem']);
  if (submitBtn) {
    realClick(submitBtn);
  }

  const body = (document.body?.innerText ?? '').toLowerCase();
  if (body.includes('added to your account') || body.includes('successfully redeemed') || body.includes('order completed')) {
    return 'claimed';
  }
  if (body.includes('already own') || body.includes('already in your library') || body.includes('code has already been used')) {
    return 'already_owned';
  }
  return 'pending';
}

export async function tryMicrosoftCodeRedemption(): Promise<'claimed' | 'already_owned' | 'pending'> {
  const host = window.location.hostname;
  const path = window.location.pathname.toLowerCase();
  const isMicrosoftRedeem =
    (host === 'account.microsoft.com' && path.includes('/billing/redeem')) ||
    (host === 'www.microsoft.com' && path.includes('/store/purchase/buynowui'));
  if (!isMicrosoftRedeem) return 'pending';

  const code = extractCodeFromUrl(window.location.href);
  const tokenInput =
    document.querySelector<HTMLInputElement>('input[name="tokenString"]') ??
    document.querySelector<HTMLInputElement>('input[aria-label*="25-character"]') ??
    document.querySelector<HTMLInputElement>('input[placeholder*="25"]');

  if (code && tokenInput && !tokenInput.value.trim()) {
    setControlledInputValue(tokenInput, code);
  }

  const nextBtn = findButtonByAnyText(['Next', 'Redeem', 'Confirm']);
  if (nextBtn) {
    realClick(nextBtn);
  }

  const body = (document.body?.innerText ?? '').toLowerCase();
  if (body.includes('ready to go') || body.includes('has been added to your account') || body.includes('redeemed')) {
    return 'claimed';
  }
  if (body.includes('already been redeemed')) {
    return 'already_owned';
  }
  return 'pending';
}

export async function tryLegacyGamesRedemption(): Promise<'claimed' | 'pending'> {
  if (!window.location.hostname.includes('legacygames.com')) {
    return 'pending';
  }
  const code = extractCodeFromUrl(window.location.href);
  const codeInput =
    document.querySelector<HTMLInputElement>('input[name*="code" i]') ??
    document.querySelector<HTMLInputElement>('input[placeholder*="code" i]');
  if (code && codeInput && !codeInput.value.trim()) {
    setControlledInputValue(codeInput, code);
  }
  const submitBtn = findButtonByAnyText(['Submit', 'Redeem', 'Claim']);
  if (submitBtn) {
    realClick(submitBtn);
  }
  const body = (document.body?.innerText ?? '').toLowerCase();
  if (body.includes('thank you') || body.includes('download your game') || body.includes('check your email')) {
    return 'claimed';
  }
  return 'pending';
}

const EPIC_RESUME_KEY = 'lootlet_epic_resume';
const EPIC_RESUME_TTL_MS = 180_000;

export function markEpicSecurityResume(storage: Storage, href: string, now: number = Date.now()): void {
  try {
    storage.setItem(EPIC_RESUME_KEY, JSON.stringify({ href, at: now }));
  } catch {
    // Ignore storage errors
  }
}

export function takeEpicSecurityResume(storage: Storage, href: string, now: number = Date.now()): boolean {
  try {
    const raw = storage.getItem(EPIC_RESUME_KEY);
    if (!raw) return false;
    storage.removeItem(EPIC_RESUME_KEY);
    const parsed = JSON.parse(raw) as { href?: string; at?: number };
    if (!parsed.at || now - parsed.at > EPIC_RESUME_TTL_MS) return false;
    if (!parsed.href) return false;
    return new URL(parsed.href).pathname === new URL(href).pathname;
  } catch {
    return false;
  }
}
