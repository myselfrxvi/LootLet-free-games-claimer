# Free Games Claimer — Design Document & Implementation Roadmap

**Date:** 2026-12-12  
**Target Platform:** Chromium browsers (Chrome, Edge, Brave, Arc) — Manifest V3  
**Selected Approach:** Approach A — Adapter-Based Hybrid Engine (Direct background requests first, visible-tab fallback when checkout/login/CAPTCHA requires it)

---

## 1. Intent & Why

PC gamers frequently miss limited-time 100%-off game giveaways and freebies because they are scattered across six different storefronts (Epic Games Store, Steam, GOG, Prime Gaming, itch.io, and Humble Bundle), each with different claim flows and expiration windows. Manually checking every store and clicking through checkout screens is tedious.

This extension centralizes **discovery**, **notifications**, and **one-click batch claiming** inside a Chromium Manifest V3 extension using the user's already-authenticated browser sessions—without storing credentials or running external servers.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **All 6 Storefronts in v1:** Epic Games Store, Steam, GOG, Prime Gaming (Amazon), itch.io, and Humble Bundle.
- **Two Claim Scopes (Full Games & Playable DLCs Only):**
  1. **Primary Feed (Giveaways & Notable Freebies):** Limited-time 100%-off paid games/playable DLCs plus standalone notable permanently free games (`notable_free`: standalone full-game entries from giveaway feeds with `endsAt === null`, excluding in-game loot/skins and beta keys).
  2. **Dedicated "Claim F2P Vault" Action:** A distinct button/section for bulk permanently free-to-play titles (`f2p`: curated Steam F2P packages and permanently free-to-play store catalog items) so users can claim F2P titles on demand without cluttering daily giveaway notifications.
- **Direct-First Claiming with Tab Fallback:** Attempt silent background `fetch` claims using active browser session cookies/tokens first across all silent-capable stores before touching interactive tabs. Only open a visible browser tab when a storefront requires interactive checkout, login/2FA, or manual CAPTCHA/anti-bot verification.
- **Background Polling & Alerts:** Periodically check for new primary-feed items via `chrome.alarms`, update the extension action badge with the unclaimed primary-feed count, and fire desktop notifications (`chrome.notifications`) for newly detected limited-time giveaways and notable freebies.
- **Resilient Queue State:** Track every item's claim status (`unclaimed`, `queued`, `claiming`, `claimed`, `already_owned`, `needs_action`, `failed`, `skipped`) and any revealed third-party redemption keys persistently in `chrome.storage.local` so closing the popup or pausing for user login never loses progress.

### Non-Goals
- Firefox / Safari support in v1 (Chromium MV3 only).
- Credential storage or automated password login (users sign into storefronts normally in their browser).
- In-game loot drops, cosmetics/skins, beta/playtest keys, or non-game software/assets.
- Cloud sync, external backend servers, or user accounts.

### Anti-Goals (Hard Boundaries)
- **No CAPTCHA / Anti-Bot Bypass or Solver Integration:** The extension must **never** attempt to solve, evade, or bypass CAPTCHAs (hCaptcha, reCAPTCHA, Arkose, Cloudflare Turnstile, etc.) or 2FA gates, and must **not** integrate automated CAPTCHA-solving APIs (even user-supplied keys). Whenever a challenge or login wall appears, the extension parks that item in `needs_action` so the user can open the visible tab and complete the check manually.
- **No Unwanted F2P Spam:** Bulk `f2p` Vault items must never increment the badge count or trigger desktop notifications, and must never run unless the user explicitly clicks the **F2P Vault** claim action.
- **No Silent Account Risk:** Do not brute-force endpoints or exceed reasonable rate limits; apply sequential pacing with short delays between store requests.

---

## 3. Constraints

1. **Manifest V3 Service Worker Lifecycle:** MV3 background service workers terminate when idle. All queue state, discovered feeds, claimed history, and user settings must live in `chrome.storage.local` (never only in-memory variables), and periodic checks must use `chrome.alarms`.
2. **Host Permissions & CORS:** Background `fetch` calls to storefront APIs and GamerPower require explicit `host_permissions` in `manifest.json` (including `gaming.amazon.com` and major regional Amazon domains for Prime session cookies).
3. **Storefront Claim Realities:**
   - **Steam:** Supports direct background claiming via `POST https://store.steampowered.com/checkout/addfreelicense` with `action=add_to_cart`, `sessionid`, and `subid` using active browser cookies. If a DLC giveaway requires an unowned base game, mark it `skipped` with reason `"Requires base game"`.
   - **GOG:** Supports direct background claiming via `GET/POST https://www.gog.com/giveaway/claim` (and account ownership checks) using active GOG cookies, plus key redemption at `https://www.gog.com/redeem` for Prime-sourced GOG codes.
   - **Prime Gaming:** Uses `https://gaming.amazon.com/graphql` (`claimOffer`) with active Amazon session cookies and CSRF token (excluding in-game loot offers); falls back to visible tab if CSRF/session needs refresh. When claiming yields a third-party key (e.g., GOG, Legacy Games, Microsoft Store), the key is saved and displayed in the popup with Copy + a 1-click **"Redeem"** button; GOG keys automatically attempt redemption via `GogAdapter` when the user is signed into GOG (falling back to opening `gog.com/redeem/<code>` if needed).
   - **Epic Games Store:** Weekly giveaways require an order/checkout flow that frequently enforces hCaptcha/Arkose or session confirmation. Discovery is fully API-driven (`freeGamesPromotions`), while claiming checks ownership/session first and falls back to a guided visible tab (with a lightweight content script that advances safe checkout buttons and stops immediately if CAPTCHA/login appears).
   - **Humble Bundle & itch.io:** Freebies often involve bundle/cart pages, region/login checks, or reCAPTCHA/key-redeem steps. Discovery comes from GamerPower/store pages (filtered to full games/playable DLCs, excluding non-game asset packs/tools where detectable); claiming checks session and falls back to a guided visible tab when interactive confirmation or CAPTCHA is needed.

---

## 4. Approaches Considered

1. **Approach A — Adapter-Based Hybrid Engine (Chosen):**
   Uniform `StoreAdapter` contract with `discover()`, `checkSession()`, `claimDirect()`, and `claimViaTab()`. Silent background requests run first; visible tabs open only when interactive checkout, login, or CAPTCHA is required. Best balance of speed, zero tab clutter for Steam/GOG/Prime, and reliable handling of Epic/Humble/itch.io.
2. **Approach B — Tab-Queue Runner Only:**
   Opens a browser tab for every single game and automates DOM clicks. Rejected because it flashes tabs unnecessarily even when silent endpoints exist (Steam, GOG) and is slower.
3. **Approach C — Direct API for Steam/GOG + Plain Link Opener:**
   Silent claims for Steam/GOG and raw URL opening for the rest with no queue tracking or content-script assistance. Rejected because 4 of the 6 stores would feel disconnected from the "Claim All" workflow.

---

## 5. System Architecture & Decided Behavior

### 5.1 Tech Stack
- **Language:** TypeScript (strict mode)
- **Build Tooling:** Vite + `@crxjs/vite-plugin` (or explicit Vite multi-entry MV3 bundler for `background`, `popup`, `options`, and per-store `content` scripts)
- **UI:** React + Tailwind CSS (popup + full-tab dashboard/options view)
- **Testing:** Vitest with mocked `chrome.*` APIs and mocked `fetch` responses for discovery, normalization, queue state machine, and storefront adapters

### 5.2 Discovery & Normalization Layer
- **Sources:**
  - **Epic Games Store:** `https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US` (filter active promotions where `discountPrice === 0` and promotional offer is currently live).
  - **Steam (Giveaways):** `https://store.steampowered.com/search/results/?maxprice=free&category1=998&specials=1&ndl=1&json=1` (or HTML parse fallback + subID extraction from app/package page) + GamerPower `steam` feed (`type=game`).
  - **GOG:** GOG giveaway endpoint + GamerPower `gog` feed (`type=game`).
  - **Prime Gaming, Humble Bundle, itch.io:** GamerPower API (`/api/filter?platform=epic-games-store+steam+gog+itchio&type=game` + `/api/giveaways?type=game` filtered for Humble/Prime/Amazon) plus optional direct storefront promo checks where needed. In-game loot/skins (`type=loot`) and beta/playtest keys (`type=beta`) are excluded.
  - **F2P Vault Catalog:** Separate curated + live Steam free-to-play package registry (`subid` / `appid` list stored in a bundled JSON catalog + optional user-added `subid`s) and notable permanently free-to-play entries.
- **Normalization & Deduplication:**
  Every discovered item normalizes into a `FreeGameItem`:
  - `id` (deterministic `<store>:<externalId>`), `store`, `title`, `url`, `claimUrl`, `imageUrl`, `kind` (`giveaway` | `notable_free` | `f2p`), `isDlc` (`boolean`), `endsAt` (ISO timestamp or `null`), `worth` (display string), `subIds` (for Steam), `offerId` (for Prime/Epic), `redeemCode` (optional key returned by Prime), `redeemStore` (optional target store for third-party keys), `status`.
  - **Kind Rules (Builder Call):** Limited-time promotions (`endsAt !== null`) become `giveaway`; standalone permanently-free full games surfaced by giveaway/store promo feeds (`endsAt === null`) become `notable_free`; bulk F2P catalog entries belong exclusively to `f2p` (F2P Vault).
  - Deduplicate across GamerPower and native store feeds by normalized `(store, externalId/urlSlug)`, preferring native store metadata when both exist.

### 5.3 Background Service Worker & Polling
- **Alarms:** `chrome.alarms` runs periodic discovery every `N` minutes (default: `60` minutes; configurable in Options: `30m`, `60m`, `3h`, `6h`, or manual-only).
- **Badge & Notifications:**
  - Badge text shows count of `unclaimed` items in the primary feed (`giveaway` + `notable_free` when the Notable Freebies toggle is ON, which defaults to **ON**). Bulk `f2p` Vault items are always excluded from badge counts and notifications.
  - When a refresh finds primary-feed items not previously seen in `seenIds` (and notifications are enabled), send a `chrome.notifications` alert summarizing the new game(s), clicking which opens the popup or dashboard.

### 5.4 Claiming Queue & Hybrid State Machine
- **Two-Pass Sequential Batch Runner:** Processes unclaimed items with a small cooldown (`~500ms–1000ms`) to avoid rate-limit spikes without letting one interactive storefront block silent claims on others:
  - **Pass 1 (Silent Direct Pass):** Orders silent-capable stores first (Steam, GOG, Prime Gaming, plus direct ownership/session checks on Epic/Humble/itch.io). Attempts `checkSession()` → `claimDirect()`. Any item that succeeds becomes `claimed` (or `already_owned`); any item missing a session, needing base game (`skipped`), or requiring interactive checkout/CAPTCHA is **parked** as `needs_action` with a specific `actionReason` (e.g., `"Sign in required"`, `"Interactive checkout or CAPTCHA required"`) **without** stealing tab focus mid-batch.
  - **Pass 2 (Interactive Tab Queue):** Once the silent pass completes, any parked `needs_action` items remain queued in the popup with **"Open Action Tab"** (per item) and **"Open Pending Tabs"** (opens the next interactive tab on demand) buttons. Single-item clicks on **Claim** can open the visible tab immediately when `claimDirect()` falls back to `claimViaTab()`.
- **Tab Fallback (`claimViaTab`):** Opens a visible tab to `claimUrl` and attaches the store's lightweight content script.
  - Content script clicks safe non-challenge "Get" / "Claim" / "Add to Account" buttons when present, and **immediately yields to the user** with an unobtrusive in-page banner whenever login, 2FA, order confirmation, or CAPTCHA appears.
  - Tab completion listener detects successful ownership/thank-you state or user confirmation -> marks `claimed` (and saves/handles any revealed key) and advances to the next pending item.

### 5.5 Popup & Dashboard UI
- **Popup (`400x580`):**
  - **Header:** App title, total unclaimed badge, **Refresh** button, Settings/Dashboard icon.
  - **Store Status Strip:** Compact pills for all 6 stores showing active session (`Connected` / `Sign in`) + enabled toggle/filter.
  - **Primary Action Bar:**
    - **"Claim All Giveaways"** (runs the two-pass hybrid queue for all `unclaimed` primary items).
    - **"F2P Vault"** (special highlighted button/drawer to view & batch-claim permanently free-to-play titles).
  - **Game List:** Cards with thumbnail, store badge, title, original worth, countdown/expiry, status pill (`Unclaimed`, `Claiming...`, `Needs Action`, `Claimed`, `Owned`, `Skipped`), revealed key + Copy / 1-click **"Redeem"** button (for Prime third-party codes), and quick per-item **Claim** / **Open** / **Skip** buttons.
  - **Needs-Action Banner:** After a batch pass parks interactive items (e.g., Epic checkout/CAPTCHA or missing store login), displays the count and **"Open Action Tab"** / **"Open Next Pending"** controls without closing the popup unexpectedly during silent claims.
- **Options / Full View:**
  - Storefront enable/disable toggles.
  - Polling interval & desktop notification toggles.
  - Toggle for whether **Notable Permanently Free** (`notable_free`) games appear in the main feed alongside limited-time giveaways (defaults to **ON**).
  - Claim history & Reset/Clear cache controls.

---

## 6. Phased Implementation Roadmap

### Phase 1 — Project Scaffold & Core Contracts
- Initialize `package.json`, TypeScript, Vite MV3 build (`manifest.json` with `alarms`, `storage`, `cookies`, `notifications`, `tabs`, `scripting`, and storefront `host_permissions`), Vitest, and React + Tailwind CSS.
- Define core domain types (`FreeGameItem`, `ClaimResult`, `StoreAdapter`, `QueueState`, `UserSettings`) and persistent `chrome.storage.local` repository helpers.

### Phase 2 — Discovery & Normalization Engine
- Implement feed fetchers for Epic (`freeGamesPromotions`), Steam (`specials=1&maxprice=free`), GOG, and GamerPower API.
- Build deduplication, normalization, expiry filtering, and the bundled curated **F2P Vault** catalog.
- Write unit tests for normalization, deduplication, and expiry edge cases.

### Phase 3 — Storefront Adapters (Direct + Tab Fallback)
- Implement `StoreAdapter` modules for all 6 stores:
  - **Steam:** Cookie/session check, app/subid resolver, `POST /checkout/addfreelicense` direct claim, tab fallback.
  - **GOG:** Session check, `gog.com/giveaway/claim` direct claim, tab fallback.
  - **Prime Gaming:** Session/CSRF extraction + `gaming.amazon.com/graphql` claim attempt, tab fallback for external key/linking flows.
  - **Epic Games Store:** Session/ownership check + visible guided checkout tab fallback with CAPTCHA/login pause detection.
  - **itch.io & Humble Bundle:** Session check + direct claim attempt where eligible, guided tab fallback for key redemption/checkout/CAPTCHA.
- Add lightweight content scripts for guided tab fallback & completion/CAPTCHA detection.
- Unit-test direct-claim parsing, session checks, and fallback triggers.

### Phase 4 — Queue Orchestrator, Polling & Notifications
- Build the MV3 background service worker: queue runner, pause/resume on `needs_action`, tab lifecycle tracking, `chrome.alarms` polling, unread badge updater, and `chrome.notifications` alerts.
- Unit-test queue transitions (`unclaimed -> claiming -> claimed / needs_action -> resumed`).

### Phase 5 — Popup & Options UI
- Build the React + Tailwind popup UI (store status strip, **Claim All Giveaways**, **F2P Vault** modal/view, game cards, queue banner, per-game actions) and Options page (store filters, polling interval, notification preferences, cache/history reset).

### Phase 6 — Verification & Packaging
- Run full TypeScript typecheck (`tsc --noEmit`), Vitest suite, and production MV3 `vite build`.
- Load/inspect unpacked `dist/` manifest & entrypoints to verify MV3 compliance (no inline scripts, valid permissions, clean popup/options/background assets) and provide step-by-step browser load instructions (`chrome://extensions` -> Load unpacked).

---

## 7. Left to the Builder

- Visual polish, typography, color palette, and extension icons (`16/48/128` PNG/SVG).
- Exact initial curated list of Steam/GOG F2P Vault packages (suggested: 15–30 well-known free-to-play Steam packages with verified `subid`s + ability to add/paste custom Steam `subid`s).
- Exact DOM selectors inside store content scripts (designed defensively with multiple fallback selectors and zero-error graceful degradation so storefront DOM updates only trigger manual user completion rather than crashes).
- Exact Vite build plugin choice (`@crxjs/vite-plugin` vs. multi-entry Rollup/Vite config—whichever builds cleanly without MV3 HMR/CSP issues in production).
