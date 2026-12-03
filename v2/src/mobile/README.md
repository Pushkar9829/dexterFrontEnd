# v2 franchise app (`/mobile`)

A rebuild of the v1 franchise app (`../src/pages/mobile`, still at `/mobile-v1`) with a new design and
simpler flows. The **features, data and API calls are the same as v1**; only the screens change.
The Android app (Capacitor, repo `dexterMobileApp`, branch `v2`) packages this with `VITE_APP_SHELL=mobile`.

## Files
- `ui.tsx`: the mobile design kit. Build every screen from it (and `lucide-react` icons).
- `nav.tsx`: screen registry (`SCREENS`), `useMobileNav()` (`go`, `back`, `params`, `setParams`), `useView()`.
- `MobileApp.tsx`: shell (top bar, bottom tabs, sign-in gate, urgent-circular popup).
- `screens/<Name>.tsx`: one default-exported component per screen, **no props**. Larger screens put their parts in
  `screens/<name>/…` (e.g. `screens/accounts/GstTab.tsx`). Keep files under about 300 lines.

## Data: reuse v1, never copy it
Import the same hooks and actions the v1 screen uses: `@/pages/mobile/data/*` (session, feeds), `@/data/*`,
`@/lib/api`. Do not edit anything under `@/` (`../src`, the v1 app, shared with the live site). Same API calls,
same validation rules, same permissions as v1. If v1 has a feature, v2 has it too.

## Design and ease of use: the rules
1. **One job per screen, one main button.** Put the main action in `MActionBar` or as a block `MButton` at the bottom
   of a form. Secondary actions: `variant="secondary"` / `"soft"`.
2. **Start with what matters now.** Top of a screen: an `MHero` or a row of `MStat`s answering "what's my status /
   what do I need to do?" Then lists. Due, overdue or rejected items come first.
3. **Lists → record → form**, using `useView()`, so the phone's Back button closes the inner view. Forms that
   are short (≤ 5 fields) go in an `MSheet`; long ones get their own view, split into steps if > 8 fields.
4. **Colour means something.** Use `toneOfStatus()` / `MPill` for status words. Tones: emerald = done or money in,
   amber = waiting, rose = problem or overdue, brand/sky = neutral info. Each module has its colour in `SCREENS`.
5. **Touch-friendly.** Rows ≥ 60 px, inputs and buttons ≥ 44 px (the kit already does this). No hover-only UI, no
   tables wider than the screen: show records as `MList`/`MRow`/`MCard` with `MFacts`.
6. **Plain words.** Short labels, sentence case, Indian number format (`inr()`, `toLocaleString('en-IN')`), dates
   like `03 Dec 2026`. Explain empty states (`MEmpty`) and errors (`MBanner tone="error"`) in one sentence that says
   what to do next.
7. **Confirm before anything that saves and can't be taken back** (submit, delete, acknowledge) with `MConfirm`.
   After saving, show a toast (`useToast()` from `~/ds/useToast`: `toast.success(title, text?)`) and return to the
   list with the new item visible.
8. **Loading and offline:** `MSkeleton` while loading; an `MBanner` with a "Try again" button when a call fails.
9. **Search and filters:** `MSearch` on lists with more than ~10 items, `MSegment` for 2–4 status filters.
