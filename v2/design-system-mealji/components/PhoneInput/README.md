# PhoneInput

PhoneInput takes an Indian mobile number: a fixed "+91" prefix and up to 10 digits. Source: `PhoneInput` in `src/components/ui.jsx`.

**Props**: `value`, `onChange(digits)` (non-digits are stripped, capped at 10), `invalid`, `id`, `autoFocus`, `disabled`.

- Use for every phone field (sign-in, staff invites, kitchen contacts). Show numbers back as "+91 98765 43210" in tabular figures.
- The placeholder is the format, "98765 43210".

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
