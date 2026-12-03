# DetailList

DetailList shows a record's fields as label and value rows. Source: `DetailList` in `src/components/ui.jsx`.

**Props**: `items` ([{ label, value }]; falsy items are skipped; a null value shows a faint "—").

- Labels 150px wide in `muted` 12px, values in `body`. Stacks to one column on phones.
- Put it straight inside a Card, under a CardHeader.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
