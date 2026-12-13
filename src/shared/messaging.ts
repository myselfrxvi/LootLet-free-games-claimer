import type { ClaimStatus, PersistedState, QueueState, SessionStatus, UserSettings } from './types';

export type RuntimeMessage =
  | { type: 'GET_STATE' }
  | { type: 'REFRESH_FEEDS' }
  | { type: 'START_CLAIM_ALL' }
  | { type: 'START_F2P_VAULT'; itemIds?: string[] }
  | { type: 'CLAIM_ONE'; itemId: string }
  | { type: 'ADD_CUSTOM_F2P'; appOrSubId: string; title?: string }
  | { type: 'OPEN_ACTION_TAB'; itemId: string }
  | { type: 'OPEN_NEXT_ACTION_TAB' }
  | { type: 'OPEN_BATCH_ACTION_TABS'; limit?: number }
  | { type: 'SKIP_ALL_DLCS' }
  | { type: 'EPIC_OWNERSHIP_SYNC'; ownedSlugs: string[] }
  | { type: 'MARK_ITEM_STATUS'; itemId: string; status: ClaimStatus }
  | { type: 'CHECK_ALL_SESSIONS' }
  | { type: 'SAVE_SETTINGS'; patch: Partial<UserSettings> }
  | { type: 'CLEAR_CACHE' }
  | { type: 'DISMISS_ERRORS' }
  | { type: 'GET_ACTIVE_TAB_CLAIM_CONTEXT' }
  | { type: 'CLEAR_AWAITING_LOGIN' }
  | { type: 'CONTENT_TAB_NEEDS_ATTENTION'; itemId: string; reason: string }
  | { type: 'CONTENT_CLAIM_EVENT'; itemId: string; status: ClaimStatus }
  | { type: 'STEAM_PASS_AGE_CHECK' }
  | { type: 'STEAM_REGISTER_KEY' }
  | { type: 'REDEEM_PENDING_KEY'; itemId: string }
  | { type: 'DISMISS_PENDING_KEY'; itemId: string };

export interface ActiveTabClaimContext {
  itemId: string;
  claimUrl: string;
  awaitingLogin: boolean;
  autoCloseOnClaim: boolean;
  remainingPendingCount: number;
}

export interface StateSnapshot {
  state: PersistedState;
  settings: UserSettings;
  queue: QueueState;
  sessions: SessionStatus[];
}

export async function sendRuntimeMessage<T = unknown>(message: RuntimeMessage): Promise<T> {
  return chrome.runtime.sendMessage(message) as Promise<T>;
}
