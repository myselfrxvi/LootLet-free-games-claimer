# LootLet

A Chromium Manifest V3 extension that discovers and claims limited-time free games and permanently free-to-play titles across **Epic Games Store, Steam, GOG, Prime Gaming, itch.io, and Humble Bundle**.

## Features
- **Two-Pass Claiming:** Silently claims direct-capable storefronts (Steam, GOG, Prime Gaming) in the background first, then parks interactive stores (Epic, itch.io, Humble) in **Needs Action** for guided visible-tab completion.
- **No CAPTCHA Bypass:** Pauses cleanly whenever login, 2FA, checkout confirmation, or CAPTCHA verification is required so you complete it directly in the browser.
- **Prime Gaming Key Capture:** Saves revealed third-party codes (e.g., GOG keys) with one-click Copy & Redeem, plus automatic GOG redemption when signed in.
- **F2P Vault:** Dedicated section for bulk-claiming curated or custom Steam free-to-play packages without triggering giveaway notifications.
- **Background Polling & Alerts:** Configurable `chrome.alarms` polling, toolbar badge count, and desktop notifications for new limited-time giveaways.

## Development & Build
```bash
npm install
npm run typecheck
npm test
npm run build       # outputs unpacked extension in dist/
npm run package     # typechecks, tests, builds, and creates release/lootlet-v1.0.0.zip
```

## Load Locally in Chrome / Edge / Brave
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `dist/`.

## Publishing to Chrome Web Store
See [docs/chrome-web-store-listing.md](docs/chrome-web-store-listing.md) and [PRIVACY.md](PRIVACY.md).
