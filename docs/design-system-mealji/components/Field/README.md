# Field

Field wraps one form control with its label, hint or error. Source: `Field`, `Input`, `Textarea`, `Select`, `MoneyInput` in `src/components/ui.jsx` and `kit.jsx`.

**Field props**: `label`, `hint`, `error` (replaces the hint, red, with an alert icon, announced via `aria-describedby`), `required` (red asterisk), `htmlFor` (match the control's `id`). **Controls**: `invalid` turns the border red; everything else is the native attribute.

- Controls are 32px tall, `radius-lg`, `line` border, `line-strong` on hover, `brand-500` border plus a 2px `brand-500`/20% ring on focus.
- Labels are `label` style in `ink-soft`, above the control, sentence case, units in brackets: "Delivery radius (km)".
- Hints say format or limits ("JPG, PNG or WebP, up to 5 MB."). Errors say what to fix ("Enter a 10-digit number").
- Money is typed in rupees and stored in paise: use MoneyInput, which prefixes "₹".

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
