# Button

Buttons run an action; LinkButton looks the same and navigates. Source: `Button`, `LinkButton` in `src/components/ui.jsx`.

**Props**: `variant` (`primary` · `secondary` · `danger` · `danger-soft` · `success` · `ghost`, default `primary`), `size` (`sm` 28px · `md` 32px · `lg` 36px · `icon` · `icon-sm`), `icon` / `iconRight` (an icon name), `loading` (swaps the icon for a Spinner and disables the button), plus button attributes. LinkButton takes `to` instead of `onClick`.

- One `primary` per view: the action the page exists for ("Add kitchen", "Save changes"). Everything else is `secondary`; toolbar extras and "Remove" are `ghost`.
- `danger` only inside a ConfirmDialog footer; on a page use `danger-soft` ("Suspend account") and confirm.
- Labels say what happens, sentence case, verb first: "Approve refund", not "OK". While busy, pass `loading` and keep the label.
- Icon-only buttons need `aria-label`.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
