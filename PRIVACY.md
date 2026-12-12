# Privacy Policy for LootLet

**Effective Date:** December 12, 2026

LootLet is a client-side browser extension that helps users discover and claim free game giveaways across supported storefronts (Epic Games Store, Steam, GOG, Prime Gaming, itch.io, and Humble Bundle).

## 1. Data Collection & Storage
- **No external servers or tracking:** LootLet does **not** operate any backend server, analytics service, telemetry, or ad network.
- **No credential collection:** LootLet never asks for, reads, or stores your passwords or login credentials.
- **Local browser storage only:** Discovered free games, claim status, revealed third-party redemption keys, and user preferences are stored exclusively on your device via `chrome.storage.local`.

## 2. How Permissions Are Used
- **`cookies` & storefront `host_permissions`:** Used locally in your browser to check whether you are already signed into a supported storefront and to submit user-initiated free-game claim requests using your existing browser session. Session cookies are never transmitted to any third party.
- **`alarms` & `notifications`:** Used to periodically fetch public free-game promotion feeds and notify you when new limited-time giveaways appear (configurable or disableable in Settings).
- **`tabs` & content scripts:** Used only when you open a storefront login or interactive claim tab, to guide you to the claim page and let you complete checkout or verification manually.

## 3. Data Sharing
LootLet does not sell, transfer, or share any user data with third parties. Public giveaway metadata is fetched directly from official storefront endpoints (Epic Games, Steam, GOG) and GamerPower's public giveaway API.

## 4. Contact
For questions or data-deletion requests (clearing local extension storage removes all extension data), open an issue in the project repository.
