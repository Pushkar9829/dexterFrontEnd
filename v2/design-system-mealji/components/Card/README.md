# Card

Card groups one topic on a page; CardHeader titles it. Source: `Card`, `CardHeader` in `src/components/ui.jsx`.

**CardHeader props**: `title`, `description` (one line, truncated), `icon` (puts it in a 24px coloured tile), `action` (a button or link on the right), `tone` (`brand` · `sky` · `violet` · `teal` · `indigo` · `neutral`).

- Without `tone`, the header takes an accent from its title, so the same card is the same colour on every page. The accents never use green, red or amber: those are kept for status.
- Pass `tone="neutral"` for a plain header (inside modals, nested cards).
- Card body padding is 16px; a table or DetailList inside runs edge to edge.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
