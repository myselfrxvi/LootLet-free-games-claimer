# LootLet Design System (`DESIGN.md`)

**Visual Direction:** Crisp Daylight Utility — White, Cobalt Blue, and Solid Orange, structured around [designwithjack.dev](https://designwithjack.dev/#r19) 20 Universal Design Rules.

---

## 1. Applied Design Rules (`designwithjack.dev`)
- **Rule 19 (F-pattern, top-left):** Primary headline metric (`N Ready` / `N Action`) and main solid-orange CTA sit in the top-left 160px attention zone; secondary controls stay quiet and right-aligned.
- **Rules 1–3 (Cognitive Load):** Max 4 visual chunks per view; glanceable in under 3 seconds.
- **Rules 4–5 (Whitespace & 5% Safe-Zone):** Generous breathing room with consistent `16px` (`p-4`) outer safe margins.
- **Rules 6–9 (Typography):** Distinctive pairing — **Bricolage Grotesque** (headings, display numbers, brand mark) paired with **Instrument Sans** (body copy, metadata, controls). Locked to 4 modular sizes (`18px`, `14px`, `12px`, `11px`) with `1.4–1.5` line-height.
- **Rules 11–14 (Color & Contrast):** 60% `#FFFFFF` surface, 30% `#F1F5FB` / `#1E40AF` blue structure, 10% `#EA580C` solid orange CTA. AAA text contrast (`#09152B` on `#FFFFFF` > 16:1; `#334155` > 9:1). Never hue-only meaning (status dots paired with `✓` / `!` glyphs and explicit labels).
- **Rules 15–17 (8pt Grid & Proximity):** All spacing/padding snapped to `4px / 8px / 16px / 24px`. Related controls sit `8px` apart; distinct sections separate by `16px`.
- **Rules 18 & 20 (Data-ink >= 80%, One Mode):** Pure light mode only; remove decorative chrome and redundant banners.

---

## 2. Color Tokens

| Token | Hex | Role |
|---|---|---|
| `--ll-bg` | `#F1F5FB` | Canvas & secondary containers (30% structure) |
| `--ll-surface` | `#FFFFFF` | Primary cards, header, drawers (60% dominant) |
| `--ll-border` | `#D5E0F0` | 1px structural hairline borders |
| `--ll-ink` | `#09152B` | Primary headings & titles (AAA 17:1 on white) |
| `--ll-ink-muted` | `#334155` | Metadata & timestamps (AAA 9.7:1 on white) |
| `--ll-blue` | `#1E40AF` | Cobalt blue — active navigation, links, F2P Vault |
| `--ll-blue-soft` | `#EFF6FF` | Soft blue tint for selected tabs & info pills |
| `--ll-orange` | `#EA580C` | **Solid orange** (10% accent) — primary claim CTAs |
| `--ll-orange-hover` | `#C2410C` | Hover state for solid orange CTAs |
| `--ll-orange-soft` | `#FFF7ED` | Soft tint for `Action` status pills |
| `--ll-green` | `#15803D` | `Claimed` / `Owned` text |
| `--ll-green-soft` | `#ECFDF5` | Soft mint pill for claimed items |
