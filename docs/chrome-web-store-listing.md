# How to List LootLet on the Chrome Web Store

## 1. Build the Production Zip
Run:
```bash
npm run package
```
This runs `tsc --noEmit`, `vitest run`, builds `dist/`, and creates `release/lootlet-v1.0.0.zip` with `manifest.json` at the archive root.

---

## 2. Register a Chrome Web Store Developer Account
1. Go to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
2. Sign in with your Google account and pay the one-time **\$5 USD** registration fee.
3. Enable 2-Step Verification on your Google account (required by Google for publishing).
4. Complete your developer profile (public contact email / website).

---

## 3. Host Your Privacy Policy
Because LootLet declares `cookies` and storefront `host_permissions`, Google **requires** a publicly accessible Privacy Policy URL:
- Commit `PRIVACY.md` to a public GitHub repository (or host it on GitHub Pages / your site) and use its public URL (e.g., `https://raw.githubusercontent.com/<you>/<repo>/main/PRIVACY.md` or your GitHub Pages URL).

---

## 4. Upload & Fill Out Store Listing
Click **New Item** in the Developer Dashboard and upload `release/lootlet-v1.0.0.zip`.

### Store Listing Tab
- **Title:** `LootLet — Free Games Claimer` (max 75 chars)
- **Summary (max 132 chars):**
  `Discover and claim limited-time free games across Steam, Epic Games, GOG, Prime Gaming, itch.io, and Humble Bundle in one place.`
- **Description:**
  ```text
  LootLet tracks limited-time 100%-off game giveaways and notable freebies across 6 major PC storefronts—Epic Games Store, Steam, GOG, Prime Gaming, itch.io, and Humble Bundle—and lets you claim them from one clean popup.

  Key Features:
  • Direct-First Claiming: Claims Steam, GOG, and Prime Gaming giveaways silently using your active browser session, while parking interactive checkouts or CAPTCHAs in a Needs Action queue for quick manual completion.
  • Guided Tab Helper: Opens login or checkout pages directly, redirects back to the game after sign-in, and lets you step through pending games with one click.
  • Prime Gaming Key Vault: Saves revealed third-party codes (such as GOG keys) with Copy & 1-click Redeem buttons in both the popup and Claim History.
  • F2P Vault: Dedicated batch-claimer for permanently free-to-play Steam titles and custom AppIDs/SubIDs—kept separate from daily giveaway alerts.
  • Background Alerts: Configurable polling interval, toolbar badge count, and desktop notifications when new giveaways drop.

  Privacy First:
  LootLet runs 100% locally in your browser with no external servers, no analytics, and no password storage.
  ```
- **Category:** `Productivity` (or `Shopping` / `Fun`)
- **Language:** `English`

### Graphic Assets Needed (Upload in Store Listing)
- **Store Icon:** `128×128` PNG (already built at `public/icons/icon128.png`).
- **Screenshots (at least 1, up to 5):** `1280×800` or `640×400` PNG/JPEG (no alpha) showing:
  1. LootLet popup with active giveaways & Store Status Strip.
  2. Needs Action / Guided Tab banner on a storefront.
  3. F2P Vault drawer + Options Claim History.
- **Small Promo Tile (optional but recommended):** `440×280` PNG/JPEG.

---

## 5. Privacy Practices Tab (Copy-Paste Justifications)
Chrome Web Store reviewers reject extensions with `cookies` or broad `host_permissions` unless every permission has a clear, single-purpose explanation:

- **Single Purpose Description:**
  `Discover active free PC game giveaways across supported storefronts and help the user claim them using their existing browser sessions.`
- **`alarms`:**
  `Schedules periodic background checks for newly published free game promotions.`
- **`storage`:**
  `Stores discovered free game lists, claim history, revealed redemption keys, and user preferences locally on the user's device.`
- **`cookies`:**
  `Checks whether the user has an active session cookie on supported game storefronts and includes browser session tokens when executing user-initiated direct claim requests.`
- **`notifications`:**
  `Displays optional desktop alerts when new limited-time free games are discovered.`
- **`tabs`:**
  `Opens storefront login or checkout tabs when the user clicks to sign in, redeem a key, or complete an interactive claim.`
- **Host Permissions (`gamerpower.com`, `epicgames.com`, `steampowered.com`, `gog.com`, `gaming.amazon.com`, `amazon.*`, `itch.io`, `humblebundle.com`):**
  `Required to fetch public free-game promotion feeds and perform user-initiated claim or session-status checks on each supported storefront.`
- **Data Usage Disclosures:**
  Check that you do **not** collect or sell user data; all session/claim data remains strictly in local browser storage.

---

## 6. Submit for Review
1. Click **Save Draft** -> **Submit for Review**.
2. Typical Chrome Web Store review takes **1–3 business days** (slightly longer on first submission due to `cookies` + multi-host permissions).
3. If reviewers ask for a demo/screencast, record a 30-second video showing: opening the popup -> clicking **Refresh** -> clicking **Claim** on a free game -> opening the Settings page.
