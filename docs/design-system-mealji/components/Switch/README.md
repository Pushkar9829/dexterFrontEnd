# Switch

Switch turns one setting on or off immediately. Source: `Switch` in `src/components/ui.jsx`.

**Props**: `checked`, `onChange(next)`, `disabled`, `label` (becomes `aria-label` when no visible label sits beside it), `id`.

- On is `success-600`, off is `line-strong`. It saves on change: use a checkbox inside a form that has a Save button instead.
- Put the setting's name to the left, and the effect as a hint: "Open 24 hours", "Accepting orders".

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
