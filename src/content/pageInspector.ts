export interface PageSignals {
  hasCaptcha: boolean;
  hasLoginForm: boolean;
  bodyText: string;
  candidateButtons: string[];
}

export type PageInspection =
  | { kind: 'captcha_or_login'; reason: string }
  | { kind: 'requires_base_game'; reason: string }
  | { kind: 'claimed' }
  | { kind: 'ready_to_click'; buttonText: string }
  | { kind: 'idle' };

const REQUIRES_BASE_GAME_PHRASES = [
  'requires the base game',
  'requires base game',
  'must own the base game',
  'requires ownership of another product',
  'you need the base game',
];

const EXPLICIT_CLAIMED_PHRASES = [
  'thank you for your order',
  'order confirmed',
  'added to your account',
  'successfully claimed',
];

const FALLBACK_CLAIMED_PHRASES = [
  'in library',
  'already in your library',
  'already owned',
  'you own this game',
];

const SAFE_CLAIM_BUTTON_LABELS = [
  'get',
  'get free',
  'get it free',
  'get it now',
  'get the game',
  'add to cart',
  'check out',
  'checkout',
  'claim',
  'claim game',
  'claim this game',
  'claim your copy',
  'claim now',
  'yes, claim it',
  'go to giveaway',
  'add to account',
  'add to library',
  'place order',
  'get free game',
  'download or claim',
  'no thanks, just take me to the downloads',
  'continue',
];

export function inspectPageState(signals: PageSignals): PageInspection {
  // Hard boundary: never click or interact when a CAPTCHA or login gate is present
  if (signals.hasCaptcha) {
    return {
      kind: 'captcha_or_login',
      reason: 'Verification challenge detected — please complete it manually in this tab.',
    };
  }
  if (signals.hasLoginForm) {
    return {
      kind: 'captcha_or_login',
      reason: 'Sign in required — please sign in to continue claiming.',
    };
  }

  const lowerBody = signals.bodyText.toLowerCase();
  if (EXPLICIT_CLAIMED_PHRASES.some((phrase) => lowerBody.includes(phrase))) {
    return { kind: 'claimed' };
  }

  for (const label of signals.candidateButtons) {
    const normalized = label.trim().toLowerCase();
    if (SAFE_CLAIM_BUTTON_LABELS.includes(normalized)) {
      return { kind: 'ready_to_click', buttonText: label.trim() };
    }
  }

  // Only treat generic library ownership text as claimed when no claim button exists on the page
  if (FALLBACK_CLAIMED_PHRASES.some((phrase) => lowerBody.includes(phrase))) {
    return { kind: 'claimed' };
  }

  if (REQUIRES_BASE_GAME_PHRASES.some((phrase) => lowerBody.includes(phrase))) {
    return { kind: 'requires_base_game', reason: 'Requires base game' };
  }

  return { kind: 'idle' };
}

export function pickNextAutoClickLabel(
  signals: PageSignals,
  alreadyClickedLabels: ReadonlySet<string>,
): PageInspection {
  const inspection = inspectPageState(signals);
  if (inspection.kind !== 'ready_to_click') {
    return inspection;
  }
  const key = inspection.buttonText.trim().toLowerCase();
  if (alreadyClickedLabels.has(key)) {
    return { kind: 'idle' };
  }
  return inspection;
}
