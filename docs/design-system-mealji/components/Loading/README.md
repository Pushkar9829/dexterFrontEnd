# Loading

Loading states: Spinner, Skeleton and the centred Loading line. Source: `Spinner`, `Skeleton`, `Loading` in `src/components/ui.jsx`.

**Props**: Spinner `size` (16); Skeleton `className` (set its size); Loading `label` ("Loading…").

- Tables and stat cards show Skeletons in the shape of what is coming; a whole page that has nothing yet shows Loading.
- Buttons use their own `loading` prop, not a separate Spinner.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
