# Badge

Badge is a small pill label for a state or a category. Source: `Badge` in `src/components/ui.jsx`.

**Props**: `tone` (`success` · `danger` · `warning` · `info` · `brand` · `neutral`, plus the accents `violet` · `teal` · `sky` · `indigo`), `dot` (a leading 6px dot), children (the label).

- Status tones mean something (see StatusBadge); accent tones only tell categories apart.
- Text is `badge` style, a 1px inset ring in the tone at 20%. Keep labels to one or two words.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
