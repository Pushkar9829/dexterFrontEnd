MealJi Admin is the console where MealJi staff run the platform: orders, kitchens, deliveries, Plus subscriptions, money, growth and access. The same frame serves the kitchen console, where a kitchen's own team handles today's orders, its menu and setup. It is a dense working tool used all day on a laptop, so it favours small type, tight rows, quiet surfaces and one orange that always points at what to do or where you are.

## Content fundamentals

- Write plainly, in sentence case, from the staff member's side: "Invite staff", "Menu approvals", "Message log". Never title case, never shouting.
- Buttons are verbs that say what happens: "Add kitchen", "Approve refund", "Send code". While working: "Signing out…" (with a real ellipsis character).
- Results are in the past tense of the same verb: "Refund approved".
- Errors say what failed and how to fix it, without apology: "Enter all 15 characters of the GSTIN". A load failure reads "Could not load this" with "Try again".
- Empty screens say what will appear and how to add the first one: "Nothing in the menu matches “biryani”." Access walls explain: "Your role does not include this screen. The sidebar lists everything you can open."
- Status words are the ones in the status maps, the same on every page: "Awaiting payment", "Out for delivery", "Pause scheduled", "Past due".
- India first. Money in rupees with "₹" and Indian grouping ("₹1,24,560"), entered in rupees, stored in paise. Phones as "+91 98765 43210". Times in IST, 24-hour ("07:00–23:00"). Ranges use an en dash.
- Uppercase appears in one place only: the small `overline` labels in the Stat grid. No emoji anywhere.

## Visual foundations

**Colour.** The ground is `canvas`; everything you work on sits on `paper` with a 1px `line` border. Text is `ink`, secondary text `muted`, labels `ink-soft`. `subtle` is for placeholders, icons and chevrons only: it is too faint for words.

The brand orange carries meaning and is rationed:
- `brand-600` fills the primary button and the current page number, and draws the active tab underline.
- `brand-50` with `brand-700` text marks the selected nav item, the selected grouped-menu item and the table header band (header text is `brand-800`).
- `brand-500` is the focus outline, the input focus ring (at 20%) and chart bars.
- Anything orange is either the action or "you are here". Don't use orange for decoration.

Status has its own four families, never mixed with the brand:
- `success`: done, on.
- `warning`: needs someone soon, such as an order that is ready or on the road.
- `danger`: failed, stopped or destructive.
- `info`: in progress.

Each family has a `-50` fill and a `-700` text, plus a `-600` dot and solid fill. Use them through Badge, StatusBadge and Alert.

Accent hues (`accent-violet`, `accent-sky`, `accent-teal`, `accent-indigo`, `accent-cyan`, `accent-pink`) only tell groups and cards apart: menu section tiles, CardHeader bands and StatCard icons. They are never status. A card picks its accent from its title, so it keeps the same colour everywhere.

**Type.** Inter (Google Fonts, 400/500/600/700) with the `cv11` and `ss01` features on. The base is `body`, 13px on 1.5, because the console is dense. Page titles are `page-title` (18px, 600, slightly tight). Card titles are `body-strong`. Labels are `label` (12px, 500). Hints, badges and table headers are 11px. Numbers that line up use tabular figures. JSON and raw payloads use `code` in the system mono stack.

**Spacing and size.**
- Steps are 4px multiples with half steps (`space-0.5` to `space-6`).
- Controls are 32px (`control-md`): inputs, selects, buttons and the sidebar search. Compact buttons and tabs are 28px. The sign-in button is 36px.
- Card headers pad `space-2.5` × `space-4`. Table cells pad `space-2` × `space-4`.
- The page gutter is 16px on phones, 20px on tablets and 24px on desktop. Content stops at `content-max`.

**Shape.**
- `radius-lg` (8px) on controls, cards, alerts and toasts.
- `radius-md` (6px) on small buttons, nav items and icon tiles.
- `radius-2xl` (16px) on modals only.
- `radius-full` on badges, avatars and the switch.

**Depth.** Borders separate; shadows barely do. Cards carry `shadow-card`, which is almost invisible. Only floating things get `shadow-pop`: modals, menus, toasts and the open drawer. Filled buttons get `shadow-sm`. Modals sit on `scrim` with a 2px blur.

**Layout.**
- A 192px `paper` sidebar on the left, then the page. On desktop the sidebar rests as a 56px icon strip and opens on hover or keyboard focus, pushing the page rather than covering it. It can be pinned open.
- Every page starts with a PageHeader.
- List pages are marked `data-fill`: the page fits the window, the toolbar stays, and only the table scrolls, with Pagination under it.
- Settings-style pages use a 240px GroupedMenu beside a scrolling detail column.

**Motion.** Three entrances, all short:
- fade-in, 160ms ease-out, for backdrops;
- pop-in, 180ms, rising 6px from 98% scale, for modals and menus;
- slide-in, 220ms from 16px right, for toasts.

Hovers change colour only. Everything drops to 1ms under `prefers-reduced-motion`.

**States.**
- Hover darkens a fill one step, or tints with `sunken` for quiet controls.
- Disabled is 50% opacity. Disabled inputs take `sunken`.
- Invalid inputs get a `danger-600` border.
- Keyboard focus is a solid 2px `brand-500` outline, 2px off the element. Inputs swap the outline for the border-plus-ring treatment.

## Iconography

- The console draws its own stroke icons: Lucide geometry on a 24px grid, kept inline in `src/components/icons.jsx`, so there is no icon package. They are drawn with `currentColor` at stroke width 1.75, rounded caps and joins.
- Sizes are 12–13 in badges and small buttons, 14–15 in buttons, inputs and the nav, and 18–20 in alerts, toasts and empty states.
- Every nav link and section has one. Icons never stand alone without a label or an `aria-label`.
- The files under Assets › Icons are those icons, fixed to `ink`.
- The mark is the `utensils` icon in white on a `brand-500` to `brand-700` diagonal gradient square (Assets › Logos). It sits beside the word "MealJi" set in type; there is no wordmark file.
- The sign-in screen's left panel is the one place a large brand gradient appears: `brand-600` through `brand-700` to a deep rust.

## Accessibility notes

Some pairs from the code miss WCAG AA. They are kept exact and flagged:
- White on `brand-600` (the primary button, 13px medium) is 3.56:1.
- White on `success-600` is 3.77:1.
- `subtle` on `paper` is 2.56:1, so keep it off readable text.

`muted` on `canvas` is 4.44:1, just under; keep muted text on `paper`. Everything else in this system meets 4.5:1 on its stated ground. Every status shows a word as well as a colour, so status never depends on colour alone.
