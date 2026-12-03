# OtpInput

OtpInput is the six boxes for a sign-in code, one digit each. Source: `OtpInput` in `src/components/AuthLayout.jsx`.

**Props**: `value`, `onChange`, `length` (6), `invalid`, `disabled`, `autoFocus`. Pasting a whole code fills every box; typing moves to the next box, Backspace to the previous.

- Only on the sign-in and verify screens, under the AuthLayout.
- After a wrong code the boxes clear and focus returns to the first.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
