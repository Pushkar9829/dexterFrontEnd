# StatCard

StatCard shows one headline number with a label and a hint. Source: `StatCard` in `src/components/ui.jsx`; the smaller `Stat` is in `kit.jsx`.

**Props**: `label`, `value`, `hint`, `icon`, `tone` (otherwise picked from the label among violet, sky, teal, indigo), `to` (makes it a link that lifts on hover), `loading`.

- Lead a dashboard or report with three or four of them in a row; each links to the list behind its number.
- Values in `stat-value`, tabular, formatted Indian style ("₹1,24,560"); a missing value shows "—".
- Use `Stat` (uppercase `overline` label, 18px value) for compact grids on detail pages.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
