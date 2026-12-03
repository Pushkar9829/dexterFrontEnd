# SearchInput

SearchInput filters the list below it as the person types. Source: `SearchInput` in `src/components/ui.jsx`, debounced by `useDebouncedSearch`.

**Props**: `value`, `onChange(text)`, `placeholder` (default "Search"); a clear button appears once there is text.

- Placeholder names what is searched: "Search by name or phone", "Search orders by number".
- Sits first in the toolbar above a DataTable; filters and date ranges follow it.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
