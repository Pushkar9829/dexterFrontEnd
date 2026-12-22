# Toast

Toast confirms that an action finished, bottom-right, for a few seconds. Source: `ToastProvider` in `src/context/ToastProvider.jsx`, called through `useToast()`.

**Call**: `toast({ tone, title, description })` with `tone` success, error or info.

- The title repeats the action's verb in the past: button "Approve refund", toast "Refund approved".
- Errors that need a fix stay on the page as an Alert or a field error; a toast is for the outcome.
- Paper card, `shadow-pop`, slides in over 220ms.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
