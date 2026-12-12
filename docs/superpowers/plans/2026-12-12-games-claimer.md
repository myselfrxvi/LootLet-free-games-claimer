# Free Games Claimer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Chromium Manifest V3 browser extension that discovers limited-time free games and notable freebies across Epic Games Store, Steam, GOG, Prime Gaming, itch.io, and Humble Bundle, claims them silently via direct background requests first with guided visible-tab fallback, provides a separate F2P Vault batch-claim flow, and polls in the background with badge/notification alerts.

**Architecture:** A modular TypeScript + Vite MV3 extension built around a shared `StoreAdapter` interface (`checkSession`, `claimDirect`, `claimViaTab`), a multi-source discovery & deduplication engine, a two-pass sequential queue orchestrator backed by `chrome.storage.local` + `chrome.alarms`, lightweight per-store content scripts for interactive fallback, and a React + Tailwind popup/options UI.

**Tech Stack:** TypeScript (strict), Vite, React 18, Tailwind CSS v4 (or v3), Vitest, Chrome MV3 APIs (`alarms`, `storage`, `cookies`, `notifications`, `tabs`, `scripting`).

**Spec:** [2026-12-12-games-claimer-roadmap-design.md](file:///c:/dev/Projects/games-claimer/docs/superpowers/specs/2026-12-12-games-claimer-roadmap-design.md)

## Global Constraints

- Chromium browsers (Chrome, Edge, Brave, Arc) using Manifest V3 only; no inline scripts or remote code execution.
- All 6 storefronts supported in v1: `epic`, `steam`, `gog`, `prime`, `itch`, `humble`.
- Primary feed covers limited-time 100%-off paid games/playable DLCs (`giveaway`) and standalone permanently free full games (`notable_free`, toggleable in Options, default ON); excludes in-game loot/skins (`type=loot`) and beta keys (`type=beta`).
- F2P Vault (`f2p`) is strictly separate from the primary feed, never increments the badge count, and never triggers desktop notifications.
- No automated CAPTCHA solving or third-party solver API integration; any login, 2FA, checkout confirmation, or CAPTCHA parks the item in `needs_action` for manual user completion in a visible tab.
- All queue state, discovered items, revealed third-party keys, seen IDs, and user settings persist in `chrome.storage.local`.

## Review Focus

- **Service Worker Restart Mid-Queue:** If the MV3 service worker terminates while `claiming` or `needs_action`, reloading state from `chrome.storage.local` must recover cleanly without leaving items permanently stuck in `claiming`.
- **Duplicate Cross-Feed Promotions:** A game appearing in both Epic/Steam native feed and GamerPower must collapse into one `FreeGameItem`, preferring native store metadata and preserving any existing `claimed` / `skipped` status across refreshes.
- **Expired & Re-offered Promotions:** Expired `giveaway` items (`endsAt <= now`) must be pruned or marked expired on refresh, while already-claimed items remain recorded in `claimHistory` so badge counts stay accurate.
- **Steam DLC Missing Base Game:** When Steam `addfreelicense` returns an error/result indicating a missing base game (or non-zero price), the adapter must return `skipped` (`"Requires base game"`) rather than `failed` or triggering endless retries.
- **Prime Third-Party Key + GOG Auto-Redeem Failure Fallback:** When Prime Gaming reveals a GOG code and the user is not signed into GOG (or GOG direct redeem fails), the key must still be saved and displayed on the item with a 1-click `"Redeem"` link to `gog.com/redeem/<code>`.

---

### Task 1: Project Scaffold, MV3 Manifest, Core Types & Storage Repository

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `manifest.config.ts` (or `public/manifest.json` + custom multi-entry Vite build), `vitest.config.ts`, `.gitignore`
- Create: `src/shared/types.ts`
- Create: `src/shared/storage.ts`
- Test: `tests/shared/storage.test.ts`

**Interfaces:**
- Produces in `src/shared/types.ts`:
  - `StoreId = 'epic' | 'steam' | 'gog' | 'prime' | 'itch' | 'humble'`
  - `ItemKind = 'giveaway' | 'notable_free' | 'f2p'`
  - `ClaimStatus = 'unclaimed' | 'queued' | 'claiming' | 'claimed' | 'already_owned' | 'needs_action' | 'failed' | 'skipped'`
  - `FreeGameItem`, `ClaimResult`, `SessionStatus`, `QueueState`, `UserSettings`, `StoreAdapter`
- Produces in `src/shared/storage.ts`:
  - `DEFAULT_SETTINGS: UserSettings`
  - `loadState(): Promise<PersistedState>`, `saveItems(items: FreeGameItem[]): Promise<void>`, `updateItem(id: string, patch: Partial<FreeGameItem>): Promise<FreeGameItem | null>`, `loadSettings(): Promise<UserSettings>`, `saveSettings(patch: Partial<UserSettings>): Promise<UserSettings>`, `loadQueue(): Promise<QueueState>`, `saveQueue(queue: QueueState): Promise<void>`, `resetStaleClaiming(): Promise<void>`

- [ ] **Step 1: Initialize project config files and install dependencies**
  Create `.gitignore`, `package.json` (Vite, TypeScript, React, ReactDOM, Tailwind, Vitest, `@types/chrome`, `@types/react`, `@types/react-dom`), `tsconfig.json`, `vitest.config.ts`, and `manifest.json` (MV3 permissions: `alarms`, `storage`, `cookies`, `notifications`, `tabs`, `scripting`; `host_permissions` for GamerPower, Epic, Steam, GOG, Prime Gaming + regional Amazon auth domains, itch.io, Humble Bundle). Run `npm install`.

- [ ] **Step 2: Write the failing test for storage repository**
  Create `tests/shared/storage.test.ts` testing:
  - `loadSettings()` returns `DEFAULT_SETTINGS` with all 6 stores enabled, `pollIntervalMinutes: 60`, `notificationsEnabled: true`, `includeNotableFree: true`.
  - `saveItems()` merges/persists items while preserving `claimed` / `already_owned` / `skipped` statuses and `redeemCode` for existing IDs.
  - `resetStaleClaiming()` resets any item stuck in `claiming` back to `unclaimed` (for MV3 service worker restart recovery).

- [ ] **Step 3: Run test to verify it fails**
  Run: `npx vitest run tests/shared/storage.test.ts`
  Expected: FAIL because `src/shared/types.ts` and `src/shared/storage.ts` do not exist yet.

- [ ] **Step 4: Implement `src/shared/types.ts` and `src/shared/storage.ts`**
  Implement exact types and storage helpers using an injectable `StorageAreaLike` (defaulting to `chrome.storage.local`) so unit tests run cleanly with an in-memory mock.

- [ ] **Step 5: Run test to verify it passes**
  Run: `npx vitest run tests/shared/storage.test.ts`
  Expected: PASS (all tests in `storage.test.ts` green).

- [ ] **Step 6: Commit**
  ```bash
  git add .gitignore package.json package-lock.json tsconfig.json vitest.config.ts vite.config.ts public/manifest.json src/shared/ tests/shared/
  git commit -m "feat: scaffold MV3 extension, domain types, and storage repository"
  ```

---

### Task 2: Discovery Feed Fetchers, Normalizer, Deduplicator & F2P Vault Catalog

**Files:**
- Create: `src/discovery/gamerpower.ts`
- Create: `src/discovery/epicFeed.ts`
- Create: `src/discovery/steamFeed.ts`
- Create: `src/discovery/gogFeed.ts`
- Create: `src/discovery/f2pCatalog.ts`
- Create: `src/discovery/aggregator.ts`
- Test: `tests/discovery/aggregator.test.ts`

**Interfaces:**
- Consumes: `FreeGameItem`, `StoreId`, `ItemKind` from `src/shared/types.ts`
- Produces:
  - `fetchEpicFreePromotions(fetchFn?): Promise<FreeGameItem[]>`
  - `fetchSteamFreePromotions(fetchFn?): Promise<FreeGameItem[]>`
  - `fetchGogFreePromotions(fetchFn?): Promise<FreeGameItem[]>`
  - `fetchGamerPowerGiveaways(fetchFn?): Promise<FreeGameItem[]>`
  - `getF2PVaultCatalog(): FreeGameItem[]`
  - `refreshDiscoveryFeeds(options: { enabledStores: StoreId[]; includeNotableFree: boolean; fetchFn?: typeof fetch; now?: Date }): Promise<{ primary: FreeGameItem[]; f2p: FreeGameItem[]; errors: string[] }>`

- [ ] **Step 1: Write the failing tests in `tests/discovery/aggregator.test.ts`**
  Cover:
  - Epic `freeGamesPromotions` parser picks active `discountPrice === 0` offers (`giveaway`) and ignores upcoming/expired or non-zero price offers.
  - Steam parser extracts `appid`, `subid` (when present), title, image, and ignores non-free items.
  - GamerPower parser maps `epic-games-store`, `steam`, `gog`, `itchio`, `humble`, `prime` slugs, filters out `Loot` / `Beta` items (full games & playable DLCs only), classifies `end_date === 'N/A'` as `notable_free` and dated ones as `giveaway`.
  - `refreshDiscoveryFeeds` deduplicates identical games across native Epic/Steam feeds and GamerPower (preferring native metadata), removes expired items (`endsAt <= now`), respects `enabledStores` and `includeNotableFree`, and keeps `f2p` Vault items separate.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/discovery/aggregator.test.ts`
  Expected: FAIL with missing module errors.

- [ ] **Step 3: Implement feed fetchers, curated `f2pCatalog.ts`, and `aggregator.ts`**
  Include a curated list of 20+ well-known Steam free-to-play packages (`subid` + `appid` + title + thumbnail) in `f2pCatalog.ts`, plus clean URL-slug normalization for deduplication.

- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/discovery/aggregator.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/discovery/ tests/discovery/
  git commit -m "feat: add multi-store discovery fetchers, deduplication, and F2P Vault catalog"
  ```

---

### Task 3: Storefront Adapters — Direct-Capable Stores (Steam, GOG, Prime Gaming)

**Files:**
- Create: `src/adapters/base.ts`
- Create: `src/adapters/steamAdapter.ts`
- Create: `src/adapters/gogAdapter.ts`
- Create: `src/adapters/primeAdapter.ts`
- Test: `tests/adapters/directAdapters.test.ts`

**Interfaces:**
- Consumes: `FreeGameItem`, `ClaimResult`, `SessionStatus`, `StoreAdapter` from `src/shared/types.ts`
- Produces:
  - `steamAdapter: StoreAdapter` (resolves `subIds` from item or store page HTML if missing, reads `sessionid` cookie, calls `POST https://store.steampowered.com/checkout/addfreelicense`, classifies already-owned, success, missing base game -> `skipped`, or unauthenticated -> `needs_action`)
  - `gogAdapter: StoreAdapter` (checks GOG cookies, calls `https://www.gog.com/giveaway/claim`, also exposes `redeemGogKey(code, deps)` for `gog.com/redeem`)
  - `primeAdapter: StoreAdapter` (checks Amazon/Prime cookies, fetches CSRF token if needed, calls `https://gaming.amazon.com/graphql` `claimOffer`, extracts revealed third-party `redeemCode` + `redeemStore`, and auto-chains GOG key redemption via `gogAdapter.redeemGogKey` when signed into GOG)

- [ ] **Step 1: Write the failing tests in `tests/adapters/directAdapters.test.ts`**
  Test with injected `fetchFn` and `cookieProvider`:
  - `steamAdapter.claimDirect`:
    - Missing `steamLoginSecure` / `sessionid` cookie -> `needs_action` (`"Sign in required"`).
    - Valid `sessionid` + `subid` returning HTTP 200 success JSON -> `claimed`.
    - Response indicating already owned -> `already_owned`.
    - Response indicating missing base game (`"requires ownership of another product"` / error code) -> `skipped` (`"Requires base game"`).
  - `gogAdapter.claimDirect`:
    - Missing GOG auth cookie -> `needs_action`.
    - `/giveaway/claim` returns 200 `{}` / claimed -> `claimed`; 409 / `"already claimed"` -> `already_owned`.
    - `redeemGogKey`: succeeds directly when signed in; returns fallback URL `https://www.gog.com/redeem/ABCD-1234` when not signed in or interactive check required.
  - `primeAdapter.claimDirect`:
    - Claims offer via GraphQL, extracts `redeemCode` (`"GOG-KEY-999"`) and `redeemStore: 'gog'`, triggers GOG auto-redeem when GOG session active, and preserves `redeemCode` + fallback `redeemUrl` if GOG redeem fails or user isn't logged into GOG.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/adapters/directAdapters.test.ts`
  Expected: FAIL with missing adapter modules.

- [ ] **Step 3: Implement `base.ts`, `steamAdapter.ts`, `gogAdapter.ts`, and `primeAdapter.ts`**
  Keep cookie/fetch helpers cleanly injectable so unit tests run without live network or Chrome runtime.

- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/adapters/directAdapters.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/adapters/ tests/adapters/
  git commit -m "feat: implement Steam, GOG, and Prime Gaming direct claim adapters"
  ```

---

### Task 4: Storefront Adapters — Interactive/Hybrid Stores (Epic, itch.io, Humble) & Content Scripts

**Files:**
- Create: `src/adapters/epicAdapter.ts`
- Create: `src/adapters/itchAdapter.ts`
- Create: `src/adapters/humbleAdapter.ts`
- Create: `src/adapters/registry.ts`
- Create: `src/content/claimHelper.ts`
- Test: `tests/adapters/hybridAdapters.test.ts`

**Interfaces:**
- Consumes: `StoreAdapter`, `FreeGameItem`, `ClaimResult`, `StoreId`
- Produces:
  - `epicAdapter`, `itchAdapter`, `humbleAdapter`
  - `getAdapter(store: StoreId): StoreAdapter`, `ALL_ADAPTERS: Record<StoreId, StoreAdapter>`
  - Content script `claimHelper.ts`: detects login walls, CAPTCHA iframes/widgets (`hcaptcha`, `recaptcha`, `arkose`, `turnstile` -> immediately stops auto-clicking and shows non-intrusive `"Action needed — please complete verification"` banner), safely clicks store "Get" / "Place Order" / "Claim" buttons when no challenge/login is present, and notifies the background service worker when ownership/thank-you state is reached.

- [ ] **Step 1: Write the failing tests in `tests/adapters/hybridAdapters.test.ts`**
  Test:
  - `epicAdapter.checkSession()` detects `EPIC_SSO` / session cookie; `claimDirect()` checks Epic GraphQL/catalog ownership if available (returning `already_owned` if already in library), otherwise returns `needs_action` (`"Checkout or verification required on Epic Games Store"`) without pretending to bypass checkout/CAPTCHA.
  - `itchAdapter` and `humbleAdapter` check cookies/session and perform safe direct claim check if eligible, otherwise return `needs_action` with `claimUrl` for visible-tab fallback.
  - Content script helper pure DOM decision function (`inspectPageState(docSignals)`) returns `'captcha_or_login'` whenever CAPTCHA or login elements exist (never clicking anything), `'ready_to_click'` when a safe claim button is matched, and `'claimed'` when an "In Library" / "Thank you" / "Already owned" indicator is detected.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/adapters/hybridAdapters.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `epicAdapter.ts`, `itchAdapter.ts`, `humbleAdapter.ts`, `registry.ts`, and `src/content/claimHelper.ts`**

- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/adapters/hybridAdapters.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/adapters/ src/content/ tests/adapters/
  git commit -m "feat: add Epic, itch.io, Humble adapters and guided tab-fallback content script"
  ```

---

### Task 5: Two-Pass Queue Orchestrator, Background Polling, Badge & Notifications

**Files:**
- Create: `src/background/queueRunner.ts`
- Create: `src/background/notifier.ts`
- Create: `src/background/index.ts`
- Test: `tests/background/queueRunner.test.ts`

**Interfaces:**
- Consumes: `storage.ts`, `aggregator.ts`, `registry.ts`
- Produces:
  - `runTwoPassClaimQueue(itemIds?: string[], deps?): Promise<QueueRunSummary>` (Pass 1 runs silent-capable stores first: `steam`, `gog`, `prime`, then `epic`, `itch`, `humble` direct checks; parks interactive/login items as `needs_action` without opening tabs mid-batch)
  - `openActionTabForItem(itemId: string): Promise<number>` (opens visible tab and tracks completion)
  - `openNextPendingActionTab(): Promise<number | null>`
  - `syncBadgeAndNotify(items, settings, deps): Promise<void>`
  - Background message router for popup/options/content scripts (`REFRESH_FEEDS`, `START_CLAIM_ALL`, `START_F2P_VAULT`, `CLAIM_ONE`, `OPEN_ACTION_TAB`, `OPEN_NEXT_ACTION_TAB`, `MARK_ITEM_STATUS`, `CHECK_ALL_SESSIONS`, `CONTENT_CLAIM_EVENT`)

- [ ] **Step 1: Write the failing tests in `tests/background/queueRunner.test.ts`**
  Test:
  - `runTwoPassClaimQueue`: processes silent stores (`steam`, `gog`, `prime`) before `epic`/`itch`/`humble`, marks successful direct claims `claimed`, parks missing-session or interactive-checkout items as `needs_action` without interrupting remaining silent stores, and saves `redeemCode` when returned.
  - `syncBadgeAndNotify`: counts only `unclaimed` primary items (`giveaway` + `notable_free` when enabled), ignores `f2p` Vault items completely, fires notification only for unseen primary items, and updates `seenIds`.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/background/queueRunner.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `queueRunner.ts`, `notifier.ts`, and MV3 service worker entrypoint `src/background/index.ts`**

- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/background/queueRunner.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/background/ tests/background/
  git commit -m "feat: add two-pass claim queue runner, alarms polling, badge, and notifications"
  ```

---

### Task 6: Popup & Options React + Tailwind UI

**Files:**
- Create: `src/popup/index.html`, `src/popup/main.tsx`, `src/popup/App.tsx`, `src/popup/components/GameCard.tsx`, `src/popup/components/F2PVaultDrawer.tsx`, `src/popup/components/StoreStrip.tsx`
- Create: `src/options/index.html`, `src/options/main.tsx`, `src/options/App.tsx`
- Create: `src/styles/index.css`
- Test: `tests/ui/viewModel.test.ts` (and/or component/helper tests for filtering, sorting, and key-redemption actions)

**Interfaces:**
- Consumes: `FreeGameItem`, `UserSettings`, `QueueState`, `SessionStatus` and runtime messaging helpers (`src/shared/messaging.ts`)
- Produces:
  - Crisp dark-mode gaming UI popup (`400x580`): header with Refresh + Options link, 6-store session status strip + store filter pills, **"Claim All Giveaways"** primary CTA, highlighted **"F2P Vault"** button opening the F2P Vault drawer (with **"Claim All F2P"** + custom Steam `subid` quick-add input), **"Needs Your Action"** banner (`Open Next Pending` / `Open Action Tab`), game cards with status badges, expiry countdown, revealed Prime key + Copy + 1-click **"Redeem"**, and per-item Claim/Open/Skip actions.
  - Options page: per-store enable/disable switches, polling interval selector (`30m`, `60m`, `3h`, `6h`, `manual`), desktop notifications toggle, **"Show Notable Permanently Free games in main feed"** toggle (default ON), and Reset Cache / Claim History actions.

- [ ] **Step 1: Write failing tests in `tests/ui/viewModel.test.ts`**
  Test feed filtering/sorting helper (`filterAndSortFeed`) covering store filters, status tab (`Unclaimed`, `Needs Action`, `Claimed`, `All`), `includeNotableFree` toggle, and F2P isolation.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/ui/viewModel.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `src/shared/messaging.ts`, `src/popup/viewModel.ts`, Popup components, Options page, and Tailwind styles**

- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/ui/viewModel.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/shared/messaging.ts src/popup/ src/options/ src/styles/ tests/ui/
  git commit -m "feat: build React popup, F2P Vault drawer, and options dashboard"
  ```

---

### Task 7: Extension Icons, Production MV3 Build & Final Verification

**Files:**
- Create: `public/icons/icon16.png`, `public/icons/icon48.png`, `public/icons/icon128.png`
- Verify: `dist/` unpacked extension output

- [ ] **Step 1: Generate valid PNG extension icons (`16x16`, `48x48`, `128x128`)**
  Generate clean PNG icon assets in `public/icons/` (using a small Node script with zlib/CRC32 or canvas-free PNG generator, then remove any temporary generator script).

- [ ] **Step 2: Run full typecheck, full test suite, and MV3 production build**
  - Run: `npx tsc --noEmit` -> Expected: 0 errors.
  - Run: `npx vitest run` -> Expected: All test suites PASS.
  - Run: `npm run build` -> Expected: `dist/` built cleanly with `manifest.json`, `background.js`, `content.js`, `popup.html`, `options.html`, and `icons/`.

- [ ] **Step 3: Verify unpacked `dist/` manifest & asset integrity**
  Inspect `dist/manifest.json` and check that every referenced script, HTML page, and icon file exists inside `dist/` with no inline script violations.

- [ ] **Step 4: Commit**
  ```bash
  git add public/icons/
  git commit -m "chore: add extension icons and verify production MV3 build"
  ```
