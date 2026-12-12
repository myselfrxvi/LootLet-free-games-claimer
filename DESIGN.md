# LootLet Design System (`DESIGN.md`)

**Visual Direction:** Crisp Daylight Utility — pure white surfaces, deep navy ink, structured cobalt blue navigation, and flat solid orange for claiming actions.

---

## 1. Color Tokens

| Token | Hex | Role |
|---|---|---|
| `--ll-bg` | `#F6F8FC` | Outer page & tab canvas |
| `--ll-surface` | `#FFFFFF` | Cards, header, drawers, inputs, and in-page guided banner |
| `--ll-surface-subtle` | `#EEF3FB` | Secondary pill backgrounds, key code wells, inactive badges |
| `--ll-border` | `#DCE5F2` | 1px structural hairline borders & dividers |
| `--ll-ink` | `#0F1F3D` | Primary headings, game titles, and body copy |
| `--ll-ink-muted` | `#4E607D` | Store metadata, timestamps, secondary helper copy |
| `--ll-blue` | `#1D4ED8` | Cobalt blue — active navigation, F2P Vault structural accents, links, focus rings |
| `--ll-blue-hover` | `#1E40AF` | Hover state for blue controls |
| `--ll-blue-soft` | `#EFF6FF` | Soft blue tint for active filter tabs and informational containers |
| `--ll-orange` | `#F97316` | **Solid orange** — primary claiming CTAs (`Claim All`, `Claim`, `Open Next`, `Redeem`) & toolbar badge |
| `--ll-orange-hover` | `#EA580C` | Hover state for solid orange CTAs |
| `--ll-orange-soft` | `#FFF7ED` | Soft warm tint for `Needs Action` alerts |
| `--ll-green` | `#15803D` | `Claimed` / `Owned` text and connected session indicators |
| `--ll-green-soft` | `#ECFDF5` | Soft mint tint for claimed badges |
| `--ll-red` | `#B91C1C` | `Failed` / feed error alerts on `#FEF2F2` |

**Rules:**
- Solid flat fills only for buttons and badges — no decorative multi-stop gradients.
- Reserve solid orange (`#F97316` / `#EA580C`) strictly for primary claiming & redemption actions and active user-action prompts.
- Keep blue (`#1D4ED8`) for structural filtering, navigation, and F2P Vault identity.

---

## 2. Typography

- **Font Family:** `Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
- **Monospace (Redemption Keys / IDs):** `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`
- **Hierarchy:**
  - Popup Header Title: `15px` bold (`-0.01em` tracking)
  - Options Page Title: `20px` bold
  - Card Title: `13px` semibold (`#0F1F3D`)
  - Metadata / Expiry / Store: `11px` medium (`#4E607D`)
  - Badges / Pills: `10px` semibold (sentence case / title case, no forced all-caps)

---

## 3. Layout & Surface Geometry

- **Popup (`420px × 580px`):** Full-bleed inside the browser popup; centered framed card (`border: 1px solid #DCE5F2`, `rounded-xl`, crisp subtle elevation) when opened in a full browser tab.
- **Border Radii:** `12px` for cards/containers, `8px` for primary buttons and inputs, `9999px` for storefront filter pills and status dots.
- **Spacing:** `12px` outer horizontal padding, `8px` vertical card gap, `10px` internal card padding.
- **In-Page Guided Banner:** Pure `#FFFFFF` surface, `2px solid #1D4ED8` border, `10px` radius, subtle shadow (`0 10px 28px rgba(15, 31, 61, 0.18)`), high contrast on both light and dark storefront pages.
