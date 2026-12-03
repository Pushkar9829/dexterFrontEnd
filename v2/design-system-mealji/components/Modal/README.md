# Modal

Modal asks for a decision or a short form on top of the page; ConfirmDialog is the yes/no version. Source: `Modal`, `ConfirmDialog` in `src/components/ui.jsx`.

**Modal props**: `open`, `title`, `description`, `onClose`, `footer` (buttons), `size` (`sm` · `md` · `lg` · `xl` · `2xl`), `dismissible`. **ConfirmDialog props**: `title`, `description`, `confirmLabel`, `tone` (`danger` default or `primary`), `busy`, `onConfirm`, `onClose`.

- Focus moves into the dialog (first field, else the first button) and is trapped there; Escape and the backdrop close it unless `busy`.
- Destructive dialogs focus Cancel, so Enter cannot confirm by accident. The confirm button repeats the action: "Cancel order", never "Yes".
- Title as a question ("Cancel this order?"), description as the consequence.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
