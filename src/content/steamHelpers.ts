export type SteamKeyOutcome = 'claimed' | 'already_owned' | 'signed_out' | 'failed';

export interface SteamKeyResult {
  outcome: SteamKeyOutcome;
  message: string;
}

const AGE_CHECK_STORAGE_KEY = 'lootlet_steam_agecheck';
const AGE_CHECK_TTL_MS = 60_000;

export function isSteamAgeCheckPage(href: string): boolean {
  try {
    return new URL(href).pathname.includes('/agecheck/');
  } catch {
    return href.includes('/agecheck/');
  }
}

export function markSteamAgeCheckPassed(storage: Storage, href: string, now: number = Date.now()): void {
  try {
    storage.setItem(AGE_CHECK_STORAGE_KEY, JSON.stringify({ href, at: now }));
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function takeSteamAgeCheckMark(storage: Storage, href: string, now: number = Date.now()): boolean {
  try {
    const raw = storage.getItem(AGE_CHECK_STORAGE_KEY);
    if (!raw) return false;
    storage.removeItem(AGE_CHECK_STORAGE_KEY);
    const parsed = JSON.parse(raw) as { href?: string; at?: number };
    if (!parsed.at || now - parsed.at > AGE_CHECK_TTL_MS) return false;
    if (!parsed.href) return false;
    const prevPath = new URL(parsed.href).pathname.replace('/agecheck', '');
    const currPath = new URL(href).pathname.replace('/agecheck', '');
    return prevPath === currPath || href.includes(prevPath);
  } catch {
    return false;
  }
}

/**
 * Executed in the page's MAIN world via chrome.scripting.executeScript.
 * Must stay self-contained (no module-scope references).
 */
export function passSteamAgeCheckInMainWorld(): 'sent' | 'no-form' {
  const yearSelect = document.querySelector<HTMLSelectElement>('#ageYear');
  if (yearSelect) {
    yearSelect.value = '1990';
    yearSelect.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const viewBtn =
    document.querySelector<HTMLElement>('#view_product_page_btn') ??
    document.querySelector<HTMLElement>('a.btnv6_blue_hoverfade[onclick*="ViewProductPage"]');
  if (!viewBtn) return 'no-form';
  viewBtn.click();
  return 'sent';
}

/**
 * Executed in the page's MAIN world via chrome.scripting.executeScript.
 * Must stay self-contained (no module-scope references).
 */
export function registerSteamKeyInMainWorld(): boolean {
  const ssa = document.querySelector<HTMLInputElement>('#accept_ssa');
  if (ssa && !ssa.checked) {
    ssa.checked = true;
    ssa.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const registerBtn = document.querySelector<HTMLElement>('#register_btn');
  if (!registerBtn) return false;
  registerBtn.click();
  return true;
}

export function readSteamKeyResult(doc: Document): SteamKeyResult | null {
  const receipt = doc.querySelector<HTMLElement>('#registerkey_examples_text, #receipt_form');
  const receiptVisible = receipt && receipt.style.display !== 'none' && (receipt.textContent ?? '').trim().length > 0;
  const errorEl = doc.querySelector<HTMLElement>('#error_display');
  const errorText = errorEl && errorEl.style.display !== 'none' ? (errorEl.textContent ?? '').trim() : '';

  if (errorText) {
    const lower = errorText.toLowerCase();
    if (lower.includes('already owns') || lower.includes('already in your steam')) {
      return { outcome: 'already_owned', message: errorText };
    }
    return { outcome: 'failed', message: errorText };
  }

  if (receiptVisible) {
    return { outcome: 'claimed', message: 'Steam key activated' };
  }

  return null;
}
