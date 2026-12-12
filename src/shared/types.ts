export type StoreId = 'epic' | 'steam' | 'gog' | 'prime' | 'itch' | 'humble' | 'indiegala';

export const ALL_STORES: readonly StoreId[] = [
  'epic',
  'steam',
  'gog',
  'prime',
  'itch',
  'humble',
  'indiegala',
] as const;

export const STORE_LABELS: Record<StoreId, string> = {
  epic: 'Epic Games',
  steam: 'Steam',
  gog: 'GOG',
  prime: 'Prime Gaming',
  itch: 'itch.io',
  humble: 'Humble Bundle',
  indiegala: 'IndieGala',
};

export type ItemKind = 'giveaway' | 'notable_free' | 'f2p' | 'upcoming';

export type ClaimStatus =
  | 'unclaimed'
  | 'queued'
  | 'claiming'
  | 'claimed'
  | 'already_owned'
  | 'needs_action'
  | 'failed'
  | 'skipped';

export interface FreeGameItem {
  id: string;
  store: StoreId;
  title: string;
  url: string;
  claimUrl: string;
  imageUrl: string;
  kind: ItemKind;
  isDlc: boolean;
  platform?: 'pc' | 'mobile';
  startsAt?: string | null;
  endsAt: string | null;
  worth: string;
  reviewPercent?: number;
  subIds?: string[];
  offerId?: string;
  redeemCode?: string;
  redeemStore?: StoreId | string;
  redeemUrl?: string;
  redeemStatus?: 'redeemed' | 'pending_manual';
  actionReason?: string;
  claimedAt?: string;
  status: ClaimStatus;
}

export interface SessionStatus {
  store: StoreId;
  loggedIn: boolean;
  accountLabel?: string;
  loginUrl: string;
}

export interface ClaimResult {
  status: ClaimStatus;
  message?: string;
  actionReason?: string;
  redeemCode?: string;
  redeemStore?: StoreId | string;
  redeemUrl?: string;
  redeemStatus?: 'redeemed' | 'pending_manual';
}

export interface QueueState {
  isRunning: boolean;
  mode: 'giveaways' | 'f2p' | 'single';
  currentItemId: string | null;
  pendingIds: string[];
  lastRunAt: string | null;
}

export interface UserSettings {
  enabledStores: StoreId[];
  pollIntervalMinutes: number;
  notificationsEnabled: boolean;
  includeNotableFree: boolean;
  skipDlcs: boolean;
  minSteamReviewPercent: number;
  autoClaimDirect: boolean;
  quietTabClaiming: boolean;
  includeEpicMobile: boolean;
  ignoreSignedOutStores: boolean;
  locale: string;
}

export interface PersistedState {
  items: FreeGameItem[];
  f2pItems: FreeGameItem[];
  claimHistory: FreeGameItem[];
  seenIds: string[];
  lastRefreshedAt: string | null;
  discoveryErrors: string[];
}

export interface CookieValue {
  name: string;
  value: string;
  domain?: string;
}

export type CookieReader = (details: { url?: string; domain?: string; name?: string }) => Promise<CookieValue[]>;

export interface AdapterDeps {
  fetchFn?: typeof fetch;
  cookieReader?: CookieReader;
}

export interface StoreAdapter {
  store: StoreId;
  loginUrl: string;
  supportsDirectClaim: boolean;
  checkSession(deps?: AdapterDeps): Promise<SessionStatus>;
  claimDirect(item: FreeGameItem, deps?: AdapterDeps): Promise<ClaimResult>;
}
