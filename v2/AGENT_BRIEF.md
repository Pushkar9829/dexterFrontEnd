# Brief for module rebuild agents (frontend-v2)

You are rebuilding ONE module group of the Dexter India operator console in `C:\free\dexter\frontend-v2`.
Read first: `DESIGN_RULES.md`, `modules/01-core.md` (example of a finished module), `src/pages/Notifications.tsx` and
`src/pages/MyWork.tsx` (reference list pages), `src/ds/ui.jsx` + `src/ds/kit.jsx` (the only UI kit to use),
`design-system-mealji/README.md` (the MealJi rules: wording, layout, components).

## How v2 works
- Vite + React 19 + TS + Tailwind v4. Aliases: `@/…` = the CURRENT app's `../frontend/src/…` (shared data layer: `@/lib/api` get/post/patch/del/uploadFile, `@/data/*` stores and loaders, `@/lib/rbac` can/useRole/getServerRights/routeBlock, `@/lib/auth` getSession, `@/lib/export` downloadCsv). `~/…` = `frontend-v2/src/…`.
- Every current-app screen is already mounted inside v2 at its ORIGINAL path (`src/legacy/classicRoutes.tsx`), inside the v2 shell. A v2 route you add at the SAME path is placed before it and replaces it. Anything you don't rebuild keeps working unchanged. So never delete or break a feature: rebuild a screen fully, or leave it alone.
- Shared helpers: `~/lib/useApi` (useApi, Page<T>), `~/lib/listState` (useUrlFilters, useDebouncedSearch, usePageSize), `~/lib/dates` (fmtDate, fmtDateTime, dueIn, timeAgo, rupees), `~/ds/useToast`.
- The local API is running at http://localhost:4310 (v2 dev server :5320 proxies /api). Read the backend routes under `C:\free\dexter\backend\src\modules\<module>\routes.ts` for exact endpoints, filters and rights. You may call it with curl for shapes, but you can't sign in without a code; prefer reading the code. Do NOT change the backend.

## What to do
1. **Scan** every current screen of your module group (the `../frontend/src/pages/...` folders you were given and their route files). Write `modules/<NN>-<key>.md`, following the shape of `modules/01-core.md`:
   - issues in the current UI (confusing flows, duplicate screens, hub-of-tiles pages, data shown badly, fake/hardcoded data)
   - v2 decisions
   - a **parity checklist** table: every current feature (each button, filter, tab, export, import, bulk action, dialog, status change, approval step, print, upload, permission check) → where it is in v2, or "current screen, unchanged" if you did not rebuild it.
2. **Rebuild** in `src/modules/<key>/` using ONLY `~/ds` components and the MealJi patterns:
   - list pages: `data-fill` root, `PageHeader singleLine` (title, count Badge, search + filters + actions), one Card with tabs/selection bar, `DataTable` (sticky header), `Pagination` footer; filters in the URL.
   - detail pages: `PageHeader` with breadcrumbs + actions, `Tabs` with `param`, `Card`/`CardHeader`/`DetailList`, `MenuDetailLayout` for long records.
   - forms: `Field`/`Input`/`Select`/`Textarea`/`MoneyInput`/`ImageUpload`, inline errors, `Modal`/`ConfirmDialog` for confirm steps.
   - Replace hub pages full of tiles with direct lists; merge duplicate screens into one with tabs; open records from a list row.
   - Keep the same API calls, permission checks (`can(...)`, `routeBlock`, server rights) and business rules as the current screen. Same data, same actions.
   - Colours come from tokens (brand-* is Dexter blue). Never hard-code hex colours; no lucide icons, use `~/ds/icons` `Icon` names (add none).
   - Writing: sentence case, IST 24-hour, ₹ Indian grouping, plain words.
3. Export from `src/modules/<key>/routes.tsx`:
   ```tsx
   export const routes = (<>{/* <Route path="/same/path/as/current" element={<Page/>} /> … */}</>)
   export const nav = [ /* optional: { path: '/x', label: 'Label', icon: 'iconName', group: 'Sites & franchises', keywords: '…' } for new/renamed menu entries */ ]
   ```
   Use `lazy()` for pages. Do NOT edit any file outside `src/modules/<key>/` and your `modules/<NN>-<key>.md` (no App.tsx, nav.ts, index.css, ds/, shell/, lib/, legacy/, and never ../frontend or ../backend). If you need a shared helper, put a copy inside your module folder.
4. Check: `npx tsc --noEmit -p tsconfig.json` from `frontend-v2` must pass for your files (other agents are editing other folders at the same time; ignore errors that are only in their folders). Do not start servers, do not use a browser, do not commit.
5. Final report (short): files created, which current screens you rebuilt vs left unchanged, the `nav` entries, anything that needs a decision (e.g. hardcoded/fake data found, backend gaps).

Prioritise the screens people use every day (lists, queues, records, approvals). Rebuild fewer screens completely rather than many screens partly.
