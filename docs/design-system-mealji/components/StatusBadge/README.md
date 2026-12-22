# StatusBadge

StatusBadge shows a record's status with the one label and tone the console uses for it everywhere. Source: `StatusBadge` in `src/components/kit.jsx` with the maps in `src/lib/format.js`.

**Props**: `map` (a status map), `status` (the raw value), `dot` (default true). Unknown values show the raw value with underscores as spaces, neutral.

Order statuses: Awaiting payment (neutral) → New (brand) → Accepted, Preparing (info) → Ready, Out for delivery (warning) → Delivered (success); Payment failed and Cancelled are danger.
Plus subscriptions: Active (success); Pause scheduled, Paused, Cancelling (warning); Past due (danger); Cancelled, Expired (neutral).
People: Active (success), Invited (warning), Suspended (danger), Closed and Deleted (neutral). Kitchens: Active, Onboarding (warning), Paused (danger).

- Never pick a tone by hand for a status that has a map; add it to the map.
- Warning means "needs someone soon", not "bad": an order that is ready or on the road.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
