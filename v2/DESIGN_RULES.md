# frontend-v2 rules (agreed 2 Dec 2026)

## 1. No feature is removed
- Every module is rebuilt from a feature inventory of the current screens (buttons, filters, exports, bulk actions, dialogs, statuses, permissions).
- Each module file in `modules/` ends with a **parity checklist**: current feature → where it lives in v2. A module is done only when every line is ticked.
- What changes is the *flow*: fewer clicks, fewer hub pages, one place per job, clearer wording and data display. Not the capabilities.
- Anything not rebuilt yet stays reachable through "Open in the current app".

## 2. Look and feel: MealJi Admin design system, Dexter colours
- Components, spacing, typography (Inter 13px, 32px controls), tables, headers, filters, toasts, modals and the sidebar are MealJi's, used as-is (`src/ds/*`, `src/shell/DeskFrame.jsx`).
- Only the colour tokens differ: Dexter's original palette (`src/index.css`): primary `#1e3f95`, hover `#19347c`, soft `#eaf0fb`, bright `#0066ff`, red accent `#e52429`, surface `#f6f8fc`, lines `#d9e0ec`.
- Logo, favicon and the sign-in / sign-up / password screens are the current app's own, unchanged.

## 3. List pages (MealJi pattern)
- Page root `<div data-fill className="flex min-h-0 flex-1 flex-col">`: the page fits the window and only the table scrolls.
- `PageHeader` with `singleLine`: title, a count `Badge` as meta, search + filters + page actions on the right.
- One `Card` (`flex min-h-72 flex-1 flex-col overflow-hidden`) holding: optional tab strip, optional selection bar, `DataTable` (sticky header row), `Pagination` footer with rows-per-page.
- Filters, tab, page and rows-per-page live in the URL (`src/lib/listState.ts`), so back/forward and shared links keep the view.
- Empty states say why the list is empty and offer the next step (clear filters, widen the view).

## 4. Writing
Sentence case, IST 24-hour times, ₹ with Indian grouping, plain words.
