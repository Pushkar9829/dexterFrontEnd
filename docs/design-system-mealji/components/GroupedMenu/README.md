# GroupedMenu

GroupedMenu is the side menu inside a page (Settings, kitchen reports), beside a scrolling detail column. Source: `GroupedMenu` and `MenuDetailLayout` in `src/components/kit.jsx`.

**Props**: `groups` ([{ title, icon, tile, items: [{ key, label, hint }] }]), `current`, `onSelect(key)`, `label` (its `aria-label`).

- Group headings are bold with a coloured tile; items hang under a guide line, the current one `brand-50` with a `brand-500` notch.
- MenuDetailLayout puts it in a 240px column that stays put while the detail scrolls (from 1024px).

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
