# Pagination

Pagination sits under a DataTable: the range shown, rows per page and page numbers. Source: `Pagination` in `src/components/ui.jsx`.

**Props**: `page`, `limit`, `total`, `onPage(n)`, `onLimit(n)` (adds the rows-per-page picker), `limits` ([10, 25, 50, 100]).

- Shows the first, last and two pages either side of the current one, with "…" between.
- The current page is a `brand-600` square; the range reads "Showing 1–25 of 312".

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
