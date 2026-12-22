# Tabs

Tabs switch between views of the same record or list. Source: `Tabs` in `src/components/kit.jsx`.

**Props**: `tabs` ([{ value, label, icon, count }]), `value` / `onChange`, `param` (keeps the tab in the URL as ?tab=…, so it survives reload and can be shared), `inline` (a compact segmented control for a PageHeader's actions).

- Underlined tabs sit under the PageHeader; the active one has a `brand-600` underline and `brand-700` text.
- Use `count` for lists that split by status ("Pending 4").
- Use `inline` for two to four filters such as Today / Week / Month.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
