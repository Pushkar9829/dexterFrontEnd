# EmptyState

EmptyState fills a list or card that has nothing in it; ErrorState fills one that failed to load. Source: `EmptyState`, `ErrorState` in `src/components/ui.jsx`.

**EmptyState props**: `icon` (default `inbox`), `title`, `description`, `action`. **ErrorState props**: `title` ("Could not load this"), `message`, `onRetry` (adds "Try again").

- An empty state says what will appear and how to add the first one: "No coupons yet" / "Create a coupon to offer a discount at checkout."
- A failure is never shown as empty: use ErrorState with the server's message and a retry.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
