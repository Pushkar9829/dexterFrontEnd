# Dexter v2 — UI / UX design system rules

Version 2 · 22.12.2026 · logo colours and IBM Plex Sans
The reference pages are the **Identity & Access** and **System Configuration** sections, which follow every rule below. When a rule and a page disagree, the rule wins. Fix the page, or bring the case here first.

---

## 0. The cleanup rules (always first)

UI work changes **only how things look**. Ask the owner before you:

1. add, remove or rename a **form field**;
2. change the **order** of form inputs;
3. rename a **table column**;
4. change a **feature or flow**: what a button does, adding or removing a control, adding or removing a step.

Wording that is not a field or column name (placeholders, counts, help text, button labels) may follow this guide, but list such changes in your summary. Adding controls (Refresh, Filters, Columns, links) is rule 4, so ask first.

---

## 1. Tokens

### Colour (from `src/index.css`)

| Use | Token | Value |
|---|---|---|
| Main text | `ink` | `#101828` |
| Secondary text, labels | `ink-soft` | `#344054` |
| Hints, meta, counts | `muted` | `#475467` |
| Card / input background | `paper` | `#ffffff` |
| Hover / quiet fill | `sunken` | `#f1f5f9` |
| Borders | `line` / `line-soft` / `line-strong` | `#d9e0ec` / `#e8edf5` / `#c3cbd9` |
| Brand (main actions, selection) | `brand-600` / `-700` / `-800` | `#243d8f` / `#1d3276` / `#16275d` |
| Brand tint (selected rows/items) | `brand-50` | `#eef1fa` |
| Risky actions | `danger-700` | `#b3161a` |
| Success / warning | `success-700` / `warning-700` | `#047857` / `#b45309` |
| Page behind crisp cards | — | `#eef1f8` |
| Card border (crisp) | — | `#cdd5e1` |
| Table header / grey bars | — | `#f4f6fa`, border `#dfe5ee` |
| Inner dividers | — | `#e5e9f0` |

- **Logo colours:** the blue `#243d8f` and red `#ee2022` come from the Dexter India logo. Every section uses the logo blue for its icon, boxes and breadcrumb chip; sections no longer have their own colours. The logo red (`logo-red`) is only for the mark on the open menu item and the menu count badges, never for buttons or text.
- **Blue means main, open or selected; amber means edit; green means approve; red means cancel or risky; white / grey means neutral tools.** Do not invent other meanings.

### Type
- **Font:** IBM Plex Sans (`font-sans`). Monospace (`font-mono`) only for IDs, keys and codes.
- **Text scale:**

  | Use | Size / weight |
  |---|---|
  | KPI numbers (`text-stat`) | 24px / 700 |
  | Record and page headings (`text-page`) | 20px / 700 |
  | Card and popup titles (`text-title`) | **16px / 700** |
  | Body, table cells, inputs, page name in the breadcrumb (`text-body`) | **14px / 400**, breadcrumb 600 |
  | Field labels, meta lines, small buttons (`text-label`, same size as `text-xs`) | 13px / 500 |
  | Table headers (normal case, 600, `ink-soft`), badges, hints (`text-caption`) | 12px |

- **These six are the only sizes.** Nothing under 12px, no half sizes, and never `text-[Npx]` in a screen. The values live in one place: `src/index.css`.
- To change the font for the whole app, change `--font-sans` in `src/index.css` and the font link in `index.html`.
- The franchisee phone app (`modules/franchiseApp`, `mobile/`) and the sign-in pages keep their own sizes.

### Shape and spacing
| Thing | Radius |
|---|---|
| Cards | **14px** |
| Inputs, md buttons | 8px |
| sm buttons | 6px |
| Chips, tags | 6px |
| Pills, avatars | full |

- **Gaps:** 12px between cards in a column (`space-y-3`), 16px between page blocks (`gap-4`).
- **Padding:** card padding 16px (`px-4 py-3.5`); toolbar padding `px-3 py-2.5 sm:px-4`.
- **Card shadow:** `0 1px 2px rgb(15 23 42/.06), 0 8px 22px -14px rgb(15 23 42/.35)`.

---

## 2. Page shell

### Addresses
- Pages live under their **section**: `/communication-hub/...`, `/identity-and-access/...`, `/system-configuration/...`. A page opened from a section box uses that section's address.
- When a page moves, add the pair to `MOVES` in `lib/pathAlias.ts` (Identity & Access and System Configuration still use `PATH_MOVES` in `shell/pathMoves.tsx`). The old address forwards (keeping `?query` and `#hash`) and access checks keep using the old path. Update every link in `src` to the new address, and also update the module's `nav` array in its `routes.tsx`.

### Header: `PageHeader`
- **One format everywhere:** `[Section chip] › [Page name] (i)`, then meta pills, then actions on the right.
- The page description goes in the **(i)** popover (`info`), never as a paragraph under the title.
- No second "back" or "All pages" button that goes where the breadcrumb already goes.
- **Header actions:** Refresh (secondary) and then the page's main action (primary, e.g. `+ Add user`). Both are `sm`.
- **Overview pages:** `Section › Overview` with the "Updated hh:mm" pill and Refresh.

### Full-height pages
- A list or record page fills the screen and **only the rows scroll**:
  - The page root gets `data-fill` and `className="flex min-h-0 flex-1 flex-col"`.
  - The card gets `flex-1 min-h-0`; the header, toolbar and pager stay put.
- **Split views** (list + details): both columns fill the height and **each scrolls on its own** (`lg:min-h-0 lg:overflow-y-auto`). The page itself never scrolls.

### Crisp pages
- Every cleaned-up page root carries **`data-crisp-page`**. That attribute alone gives:
  - the `#eef1f8` page background;
  - the standard table header;
  - the 16px card titles.
- **Crisp card classes:**
  - `CRISP_CARD` for one card;
  - `CRISP_SCOPE` for a wrapper whose cards and tables should all be crisp;
  - `<CrispSection tone icon>` for a card with an icon header and coloured top strip (settings forms).
- If a card's own rounding wins over yours, use the `!` forms (`rounded-[14px]!`).

---

## 3. Cards

- 14px radius, `#cdd5e1` border and the crisp shadow, on a white background.
- **Card header** (`CardHeader`): title 16px/700, optional one-line description in `muted`, actions on the right. Inside a `CrispSection` it also shows a 36px logo-blue icon tile.
- **Coloured top strip:** only on **settings-form cards** (Security policy, Company settings), using `CrispSection`. Never on lists or record pages.
- **Grey footer bar** (`bg-[#f6f8fb]`, top border `#e5e9f0`) for card-level actions such as "Save roles", or for summary lines such as "Who acts".
- **Section boxes** (`HubTiles`): the popup format in the logo blue. 36px icon tile, title 16px/700, two-line description 14px `muted`, every box the same height.
- **Notes inside a card** (e.g. "You cannot change your own access") go in a grey box (`rounded-lg border #e5e9f0 bg #f6f8fb`), not as loose grey text.

---

## 4. Tables

| Rule | Detail |
|---|---|
| Header | Grey `#f4f6fa`, 12px, **600, normal case**, `ink-soft`, border `#dfe5ee`. Automatic: lists use `DataTable`, every other table uses `Table` from `@/ds/Table` (`dense` in popups and typing grids). Never style a raw `<table>`. |
| **S.N. first** | Every list starts with "S.N.". Give `DataTable` the rows before this page: `numberFrom={(page - 1) * limit}`. It is on screen only, not in the CSV. |
| Sorting | `SortHeader` from `@/ds/SortHeader` |
| Cells | 14px, `ink`; secondary line 12px `muted` |
| Row hover | `brand-50` tint |
| **Identifier stays in view** | The column that says whose row it is (ATM ID, Site ID, record no.) is frozen on the left with S.N. `DataTable` picks it by itself; `id: true` on a column names another one. A hand-built table uses `pin-sn-id`, `pin-id` or `pin-cell`. |
| **Actions column** | Always the **last** column and **pinned right**. Use `PIN_ACTIONS` (or `pinAct()` in admin lists). Header "Actions". Only a history list keeps "Action" for the column that says what was done. |
| No empty Actions column | Add the column only when the viewer can act: `...(canEdit ? [col] : [])` |
| Horizontal scrollbar | Hidden (`no-hscrollbar`); sideways scrolling still works |
| Pager | Always visible at the bottom of the card |
| Names of people | Link to their user record (`/identity-and-access/users-access/:id`) |
| Empty | `EmptyState` with an icon, title and one line of help |

---

## 5. List toolbar (inside the card, top)

**Always use `ListBar` (`@/ds/ListBar`). Never hand-write this row.** It fixes the order, spacing, height and count text:

```tsx
<ListBar
  count={rows.length} of={all.length} noun={['site', 'sites']}   // "12 of 40 sites"; count={null} while loading
  view={<Select … />}                                             // the one main dropdown, or the view chips
  search={{ value: q, onChange: setQ, placeholder: 'Search site, ATM' }}
>
  <FiltersButton count={n} onReset={reset}>…</FiltersButton>
  <ColumnsButton … />
  <Button variant="secondary" size="sm" icon="download">Export CSV</Button>
</ListBar>
```

- `note` adds short text after the count, `title` adds a heading, `summary` replaces the count, `loading` shows a spinner, `hint` is a tooltip.
- `onSubmit` makes the bar a form, for the few lists that search only when asked.
- `FiltersButton`, `FilterField` and `FilterText` come from the same file.

**Order, left to right:**

```
[N items]  ·····spacer·····  [main dropdown or view chips] [Search 240px] [Filters] [Columns] [Export CSV] [+ main action]
```

- **Count:** "**N** nouns", or "**N** of **M** nouns" when filtered. The number is `font-semibold ink`, the noun `muted`, at 14px. Use the real noun ("addresses", "versions", "values"), never "total".
- **Search:** **240px** (`w-60`); placeholder "Search …" with no trailing "…" ("Search name, organisation, city, PIN"). Side-list searches (split views) fill their column.
- **Filters:** a `FiltersButton` popover holding the selects (`FilterField`). Don't put loose selects in the bar; one main dropdown (status, month, view) may stay before the search.
  - Use `cols={2}` for 5 to 7 filters and `cols={3}` for more. Text and number filters use `FilterText`.
  - Filters apply as soon as they are chosen. No separate filter card, and no Search / Apply button; Reset is inside the popover.
- **Columns:** a `ColumnsButton` on long lists; the first column and Actions can't be hidden.
- **Export:** label **"Export CSV"** with the `download` icon.
- **Refresh:** in the page header, not the card.
- Ready-made lists that draw `ListBar` for you: `ClientList` / `LocalList` (admin), `TableBar` (sites hub), `ListToolbar` (setup), `XTable` (payouts).
- The bar stays on **one line**: the search shrinks (`min-w-36 shrink`) before anything wraps.

---

## 5a. Shared pieces: use these, never a copy

If a page needs one of these, import it. Do not draw it again in the module. If it cannot do something you need, add that to the shared piece.

| Need | Use | From |
|---|---|---|
| Ask for a reason or remark (reject, return, delete, close) | `ReasonDialog` | `@/ds/ReasonDialog` |
| Yes / no question | `ConfirmDialog` | `@/ds/ui` |
| Money, dates, times, months, file sizes | `fromPaise`, `fromRupees`, `fmtDay`, `fmtTime`, `fmtDayTime`, `fmtMonth`, `fmtSheetDay`, `todayIso`, `fmtSize` | `@/lib/format` |
| A status word | `StatusBadge` | `@/ds/StatusBadge` |
| A number card / a slim line of figures | `StatCard` / `Strip` + `StripItem` | `@/ds/ui` / `@/ds/Strip` |
| History, activity, approval trail | `Timeline` | `@/ds/Timeline` |
| Audit trail of a record | `AuditPanel` | `@/modules/common/AuditPanel` |
| Choose a file in a form / from a button / show a chosen file | `FileDrop` / `PickFile` / `FileRow` | `@/ds/FileDrop` |
| The bar on top of a list, its filters | `ListBar`, `FiltersButton`, `FilterField` | `@/ds/ListBar` |
| Choose which columns (or groups) show | `ColumnsButton`, `useColumns` | `@/ds/columns` |
| Another button that opens a small panel | `Popover` | `@/ds/Popover` |
| A card with a heading | `Panel` | `@/ds/Panel` |
| Label and value boxes | `Facts`, `Fact` | `@/ds/Facts` |
| The steps of a flow or a wizard | `Stepper` | `@/ds/Stepper` |
| A table that is not a list | `Table` | `@/ds/Table` |
| A sortable column heading | `SortHeader` | `@/ds/SortHeader` |
| A rupee box | `MoneyInput` (paise); `GroupedMoney` and `RupeeText` for payout plans and forecasts | `@/ds/RupeeInput` |
| Show a file on the page / in a popup | `FilePreview` / `FileViewer` | `@/modules/common/FileViewer` |
| The history tab of a mapping page | `HistoryTab` | `@/modules/sites/hub/kit` |

- **Money:** finance, payouts, franchise, HR and closure store paise (`fromPaise`); cash, EOD, disputes, postal and sites store rupees (`fromRupees`). Paise are shown only when there are any.
- **Dates** are always India time: "22 Dec 2026", "22 Dec 2026, 14:05". Use `todayIso()` for today; `new Date().toISOString().slice(0, 10)` gives yesterday until 05:30.
- **Upload:** the shared pieces only choose and show files. The page keeps its own upload call and limits.
- **Not moved on purpose:** photo tiles, the HR expense form, the charge-back form and the franchisee phone app.

---

## 6. Tabs and switches

- **Page tabs** (`<Tabs chips>`): grey chip bar `#e6ebf2`, radius 10px. The selected chip is white with brand text. In a header row pass `className="!mb-0"`.
- **View switches** (List / Hierarchy, Live / History, All / Active / Inactive): the same chip look. `Segmented` gets the **`neutral`** prop, so the section tint never applies.
- The tab state lives in the URL (`?tab=`, `?view=`) so links and Back work.

---

## 7. Buttons

### Sizes
| Where | Size | Height | Radius | Text |
|---|---|---|---|---|
| Every action button (header, toolbar, row, card) | **`sm`** | **28px** | 6px | 13px |
| Save bars and dialogs only | `md` | 32px | 8px | 14px |
| Icon-only (move up/down, pager) | `icon-sm` | 28×28 | 6px | — |

### Colour = meaning
| Variant | Use for |
|---|---|
| `primary` (solid blue) | The **one** main action: Add / New, Save, Submit, and the final "yes" in a popup |
| `brand-outline` (blue outline) | Open, View, History, Details, Save draft |
| `edit-outline` (amber outline) | Edit, Change, Reset, Replace, Reassign, Reopen, Return / Request correction |
| `success-outline` (green outline) | Approve, Verify, Activate, Accept, Resolve on a page or row |
| `danger-outline` (red outline) | Cancel and Discard (icon `x`), Delete, Remove, Reject, Deactivate, Block, Disable, End session |
| `secondary` (white) | Neutral tools: Refresh, Filters, Columns, Export CSV, Print, Download, Previous / Next |
| `danger` (solid red) | Only the final "yes" inside a danger confirm dialog |
| `ghost` | Avoid in new UI (low contrast) |

### Content
- **Every action button has an icon**: plus, refresh, download, edit, eye, trash, check, x, power, history, externalLink, userPlus.
- **Same word, same button:** Back = white, `arrowLeft`. Close = white, `x`. Approve and Verify = green, `check`. Reject = red outline, `x`. Return = amber, `arrowLeft`. Reset = amber, `refresh`. Save = `check`. Submit = `send`. Save draft = blue outline, `file`. Open and View = blue outline, `eye`.
- Labels are verbs in sentence case: "Add user" (never "Create user"), "Export CSV", "Discard changes".
- Group buttons as: routine first, then a divider, then risky ones last.
- No bare characters as buttons ("×", "↑", "+ sign-off"). Use an icon button with an `aria-label`/`title`.
- A link that looks like a button is a `LinkButton`.

---

## 8. Forms and save bars

- **Form pages** end with the pinned bottom bar (`FORM_BAR`): Cancel on the left, then Reset, Save draft and Submit on the right. All are `md` (32px).
- **Popups** all use the shared `Modal`, which sets one format:
  - 4px top edge, soft grey header, 36px icon tile, title 16px/700, description 14px `muted`, grey footer;
  - slate edge and tile normally; red (`tone="danger"`) when the popup deletes, blocks or rejects;
  - the icon comes from the title ("Add …" is a plus, "Edit …" a pencil); pass `icon` to choose another;
  - Cancel (red outline, ×) and then the main button, bottom right. Footer buttons are always 32px with an icon.
  - Form popups use size `lg` with fields in a `FormGrid` (two columns, 12px gap).

- **Full-page forms** fill the page width. Fields go in `<FormGrid page>`: one column on phones, two on tablets, three on desktop, 12px gap.
- **Form sections are numbered** "1. Site", "2. Document" in the card title; numbered cards always get the blue icon. Side panels (history, templates, totals) are not numbered.
- Every input has a **label** (`Field`) above it; placeholders are examples, not labels.
- Inputs and selects are 32px tall with 8px radius at 14px. Checkboxes use `accent-brand-600`.
- **Choice lists** (roles, levels, panels, actions) use `Choice`: bordered chips with the checkbox inside. A ticked chip turns `brand-50` with brand text.
- **Inline "add" forms** sit in a grey area under the list, titled "ADD A …" (12px uppercase), with the button on the same row on wide screens.
- **Settings pages** end with a **sticky save bar** at the bottom:
  ```
  You have unapplied changes.        [× Discard changes] [Save draft] [✓ Apply changes]
  ```
  - All three buttons are `md` with icons: Discard is red outline, Save draft blue outline, Apply primary.
  - A saved draft shows a warning `Alert` naming who saved it and when.
- Risky saves ask for a **reason** (`ReasonDialog`, at least 3 characters).

---

## 9. Split views (list + details)

- **Left list:**
  - width 18rem (`lg:grid-cols-[18rem_1fr]`);
  - a search at the top, then rows with a divider between each;
  - group labels 12px bold uppercase.
- **Selected item:** `bg-brand-50`, `text-brand-800`, and a 3px brand bar on the left (`shadow-[inset_3px_0_0_var(--color-brand-600)]`). This is the same in every split view.
- **Right side:** the record heading (18px bold) with ID and role tags, then one card per part.
- Each column scrolls on its own; nothing scrolls inside a card unless that card is a long table.

---

## 10. Status, tags and messages

- **Status:** always `<StatusBadge value={status} />`. It knows the colour of every status word, so the same word looks the same on every page. Add a new word to the list in `ds/StatusBadge.tsx`, not to the page.

  | Tone | Meaning | Examples |
  |---|---|---|
  | success | done or fine | Active, Approved, Completed, Closed, Paid |
  | warning | someone must act | Pending, On hold, Returned for correction |
  | info | moving along | In progress, Submitted, Dispatched |
  | danger | refused, failed or late | Rejected, Failed, Overdue, Expired, Blocked |
  | neutral | not started or no longer in use | Draft, Inactive, Cancelled |

  Pass `map` only where the word means something else (Operations: "Verified" is blue, because "Approved" still follows).

- **Facts** (key / module / amount): small grey tags `rounded-md border #e5e9f0 bg #f6f8fb px-1.5 py-0.5 12px`.
- **Page messages:** an `Alert` under the header.

  | Tone | Use |
  |---|---|
  | info | read-only notices |
  | warning | drafts, demo data |
  | error | failures |

  One message per subject; no stacked repeats.
- **Toasts** for results ("Approval chain saved"); dialogs only for confirmations.
- **Loading:** `Loading` or `Skeleton` in place; **errors:** `ErrorState` with "Try again".

---

## 11. Wording

- Sentence case everywhere ("Users & access", not "Users & Access"), except section names, which are proper nouns ("Identity & Access").
- One name per thing across the app: "Add user", "Export CSV", "Actions", "Discard changes / Save draft / Apply changes".
- Counts use real nouns and the `en-IN` number format.
- Dates, times and money always go through `@/lib/format` (never hand-formatted), so every page shows them the same way.
- Keep "Today:" and legacy-rule lines in monospace and muted; they are reference, not content.

---

## 12. Checklist before calling a page "clean"

- [ ] Root has `data-fill data-crisp-page`; only rows or columns scroll, never the page.
- [ ] Header is `Section › Page (i)`; no duplicate back buttons; actions are `sm` with icons.
- [ ] Cards: 14px corners, crisp border and shadow; 16px bold titles; top strip only on settings forms.
- [ ] Table headers are grey, 12px, semi-bold, normal case; Actions is last, pinned, and hidden when the viewer can't act.
- [ ] Lists start with S.N.
- [ ] Toolbar: count, then search (240px), Filters, view chips, Columns, Export CSV, on one line.
- [ ] Buttons: 28px (32px in save bars), icons on all; solid blue = main, blue outline = open, amber = edit, green = approve, red = cancel / risky, white = tools.
- [ ] Tabs and switches use the grey chip look; `Segmented neutral`.
- [ ] Selected list items are brand-50 with a left bar.
- [ ] No field, field order, column name or flow changed without the owner's yes.
- [ ] Old addresses forward; links point to the section address.
- [ ] Type-check passes; the page was checked in the browser, signed in as both an editor and a read-only role.
