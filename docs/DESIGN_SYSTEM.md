# SecondBoot Design System

Custom CSS Modules + CSS variables only. No Tailwind, shadcn, Radix, MUI,
Chakra, Ant Design or Bootstrap (spec §2/§4, ADR-010).

## Tokens (`src/styles/globals.css`, mirrored in `src/styles/tokens.ts`)

| Token | Value | CSS variable |
|---|---|---|
| Page | #F9F6EF | `--page` |
| Card / form | #FFFCF7 | `--card` |
| Elevated | #FFFFFF | `--elevated` |
| Text | #171D16 | `--text` |
| Secondary | #555D52 | `--secondary` |
| Border | #DCDDD2 | `--border` |
| Primary | #17482C | `--primary` |
| Hover | #23623E | `--primary-hover` |
| Soft green | #E8EFDC | `--soft-green` |
| Lime | #B7F85A | `--lime` |
| Focus | #346637 | `--focus` |
| Success | #1C6339 / #E5F4EA | `--success-text` / `--success-bg` |
| Warning | #704C08 / #FFF1CE | `--warning-text` / `--warning-bg` |
| Error | #9C2922 / #FBE9E6 | `--error-text` / `--error-bg` |

Spacing is a 4px scale (`--space-1`…`--space-10`); controls 8px radius,
cards 12px, hero 16px. Shadows are subtle (`--shadow-sm`, `--shadow-md`).

## Typography

Inter via `next/font/google` (`--font-inter`), with Noto Sans Bengali and
system-ui fallbacks. If the font CDN is unreachable at build time, the build
falls back to the system stack — the layout does not depend on the webfont.
Font weight never exceeds semibold (600) for body copy; headings 600–700.

## Primitives (`src/components/ui.tsx` + `ui.module.css`)

Button (primary/secondary/ghost/danger; sm/md/lg), Input, Textarea, Select,
Checkbox, Radio, Combobox, Modal (focus trap + Escape + focus return),
Drawer, Tabs, Toast (provider + `useToast`), Alert, StatusBadge, DataTable,
Pagination, Breadcrumb, Skeleton/LoadingSkeleton, EmptyState, ErrorState,
Upload. All labelled, `aria-invalid`/`aria-describedby` on errors, visible
focus (`outline: 3px solid var(--focus)`), 44px minimum touch targets where
practical, `prefers-reduced-motion` respected globally.

## Templates (`src/components/templates.tsx`)

PublicList, PublicDetail, ContentPage, AccountPage, AdminListPage,
AdminDetailPage (identity/status, permitted actions with confirm+reason,
related records, audit tabs), AdminFormPage (labels, help, field errors,
error summary, If-Match version handling, unsaved-change warning).
Plus `CatalogPage` (filters, chips, sort, pagination, mobile filter drawer),
`ProductCard`, `ProductDetail`, checkout flow components, account sections,
contact form.

## Layout

- Public: sticky header (brand, category nav, search with suggestions,
  compare, account, cart), footer. Container max 1440px, 24–32px gutters;
  16px gutters below 768px.
- Admin (`src/app/admin/layout.tsx`): 248px collapsible sidebar (64px
  collapsed, permission-filtered), 64px top bar with global search,
  breadcrumbs, 24px main padding; mobile drawer navigation.
- Account (`src/app/account/layout.tsx`): 240px side nav, stacked on mobile.

## Money, dates, identifiers

- Money: integer paisa only; display via
  `Intl.NumberFormat('en-BD', { currency: 'BDT' })` in `src/lib/format.ts`
  (`formatBDT`). Never floats.
- Dates: stored UTC, displayed Asia/Dhaka (`formatDhakaDate`,
  `formatDhakaDateTime`).
- Serials/IMEI: never shown in full publicly; `maskIdentifier` shows last
  4 characters only.

## Viewport tests

Playwright smoke runs at desktop 1440×900 and mobile 390×844
(`tests/e2e/smoke.spec.ts`). Recommended manual checks per spec §4/§17:
360, 390, 768, 1024, 1440 CSS px — no horizontal overflow except intentional
scroll containers (tables, tab lists).

## Accessibility rules enforced

- Skip link, landmarks, `aria-current` on breadcrumbs/pagination/tabs.
- Every form field has an explicit `<label>`; errors announced via
  `role="alert"`.
- Modals trap focus and return it; Escape closes modal/drawer.
- Status is never conveyed by colour alone (labels + StatusBadge text).
- No fabricated reviews, stock scarcity, inspection certificates or trust
  claims anywhere in the UI.
