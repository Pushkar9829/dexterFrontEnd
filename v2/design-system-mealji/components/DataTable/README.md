# DataTable

DataTable lists records with a sticky header; rows can open the record. Source: `DataTable` in `src/components/ui.jsx`.

**Props**: `columns` ([{ key, header, cell(row), align, className, headerClassName }]), `rows`, `rowKey(row)`, `loading` (skeleton rows), `empty` (an EmptyState), `onRowClick(row)` (clicks on links, buttons, inputs and switches inside a row are ignored), `skeletonRows` (6), `minWidth` (720; the table scrolls sideways inside its card below that).

- The header band is `brand-50` with `brand-800` 11px semibold text, sentence case. Rows hover `brand-50` at 50%.
- First column is the record (PersonCell or a bold name with a muted second line); money and counts align right in tabular figures; status is a StatusBadge.
- On pages marked `data-fill`, the page fits the screen and only the table scrolls; Pagination sits under it.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
