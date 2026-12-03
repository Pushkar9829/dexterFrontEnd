# Alert

Alert is an inline message about the section it sits in. Source: `Alert` in `src/components/ui.jsx`.

**Props**: `tone` (`error` default · `success` · `warning` · `info`), `title`, children (the detail), `action` (a small button on the right), `onDismiss` (adds a close button). Error alerts are `role="alert"`, others `role="status"`.

- Use for a state of the page ("This kitchen is paused. Customers can't order from it."), not for a result: results are toasts.
- Title in bold says what; the detail says what to do next.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
