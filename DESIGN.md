# Design System — Người Việt SJ

Committed direction: **Warm Editorial × Tactile Pass** (light mode only).

## Palette

Defined in `panda.config.ts` under `html:root` (overriding `@quanttrinh/qui` defaults):

- **Ground:** `#fffaf3` (`surface`)
- **Elevated cards:** `#ffffff` (`surfaceContainerLowest`) with `1px` `#e6dace` (`outlineVariant`) borders
- **Primary (terracotta):** `#b63817` (`primary`) / `#ffe3d8` (`primaryContainer`)
- **Confirmed / success (jade):** `#2f6b49` (`tertiary`) / `#d8ecdf` (`tertiaryContainer`)
- **Awaiting payment / warning (gold):** `#87641a` (`secondary`) / `#fbecc4` (`gold.100`) / `#3f2e05` (`gold.900`)
- **Ink:** `#1c1917` (`onSurface`) and `#57534e` (`onSurfaceVariant`)

## Typography

- **Display / headings / titles:** `Literata` serif (`var(--font-literata), Georgia, serif`) with Vietnamese diacritics.
- **UI & body:** system sans-serif from `@quanttrinh/qui`.
- **Numbers & prices:** `font-variant-numeric: tabular-nums` (`text.tabular`).

## Modes

- **Public pages (Warm Editorial):** generous spacing, crisp hairline dividers, terracotta headers for events, and tactile pass/payment cards on status and confirmation screens.
- **Staff app (Calm Precision):** horizontal event tab bar, semantic status badges, and high-contrast full-width outcome banners on door check-in.

## Component Conventions

- **Status badges:** `success` (jade) for confirmed/checked-in/open, `warning` (gold) for awaiting payment/reported/partly paid, `neutral` for cancelled/closed, `error` for failures.
- **Payment & confirmation:** one-tap `CopyButton` for e-Transfer email and registration reference; primary action above the fold on phones.
- **QR pass:** terracotta header band, dashed ticket divider, high-contrast white QR frame, attendee name and ticket count beneath.
- **Browser surfaces:** themed text selection (`primaryContainer`), terracotta caret, logical CSS properties only.
