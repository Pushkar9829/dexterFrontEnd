# Module 6 · Payouts (overview, payout runs, plans, bank accounts, business model)

Scanned 2 Dec 2026 from the current app's code (`frontend/src/pages/payout/**`, `data/payout.ts`, `data/payoutApi.ts`)
and the backend routes (`backend/src/modules/payout/**`). v2 code: `frontend-v2/src/modules/payouts/`.

## Issues found in the current UI

### Navigation and structure
1. Payouts sit 4–5 levels deep (Workspace › Finance › Payouts › Account Mapping › Beneficiary Accounts). The sidebar only had the
   hub; runs, plans and accounts had no direct menu entries.
2. Every payout page carries a bar of nine fixed-width tab buttons (168 px each) that scrolls sideways on a laptop and mixes
   work lists (Monthly payout, Plans) with registers and the AI overview.
3. Business Model is a hub of six big tiles that only link onwards; two of them leave the Payouts area for /operations.
4. Account Mapping's first tab ("Payout data") is a whole Finance page embedded inside the payout frame with its own breadcrumb hidden by CSS.
5. There is no single place to see what is waiting for a checker. Approvals are spread over run detail, adjustment rows,
   failure confirmations in the release table, plan view, site-wise mapping, account approvals, team leader rules and shares, and BM sites.

### Monthly payout
6. `/finance/payouts/monthly` is three things at once: the processing form (file / manual / auto), mode buttons, and the
   payout history list underneath. The list (what people open every day) is below a long form.
7. The batch detail page is one long scroll: summary, trail, source file, a 40-column line table (2 600 px wide), adjustments
   and the release table all stacked. The release table only appears far down after approval.
8. Validation in dialogs is shown as toasts that disappear (reason too short, amount unchanged), not next to the field.
9. Approve has no confirmation step. Dates are dd-mm-yyyy with 12-hour times; amounts are shown without "₹" in tables.

### Plans
10. Plan list repeats five KPI tiles above a table; status filter hides behind a "Filter" toggle with fixed 130 px buttons.
11. Plan view stacks status actions, version history, activity and a very long summary on one page.

### Accounts
12. "Account in force on a date" is a permanent panel taking a third of the screen, used rarely.
13. Approvals is a separate route with its own header; the KPI tiles repeat counts already in the filters.

### Overview
14. The overview opens with a 16-field filter form and 12 numbered KPI tiles before any list; the "AI Powered" chip and AI tab
    sit on the landing page. It is an analysis screen, not a work screen. (Data is real — computed from the stores — not hard-coded.)

### Data / backend observations
15. `data/payoutApi.ts` loads every batch's full detail and every batch's lines on page open (N+1 calls). Fine for the demo
    volume, slow at real volume. Not changed (shared data layer).
16. The backend has `GET /payout/batches/:id/releases/:releaseId/file` (bank payment file) and `POST /payout/batches/:id/bank-status/sync`,
    but the current UI exposes neither (the release adapter drops release ids). See "Needs a decision".
17. `COMPANY_ACCOUNTS` (debit accounts) are two hard-coded strings in `monthly/lib.ts`; the API release always uses the run's
    bank account or the first of these.

## v2 decisions
- **One Payouts area.** Every v2 payout screen starts with the same tab strip: Overview · Payout runs · Plans · Accounts ·
  Team leader · Business model · Registers · Reports. Sidebar (Money group) gets direct links: Payouts, Payout runs,
  Payout plans, Payout bank accounts.
- **Overview = approvals inbox** (`/finance/payouts`): one list of everything waiting for a checker across all payout areas
  (runs, adjustments, manual failure confirmations, plans, site mappings, bank accounts, team leader rules and shares, BM sites),
  filter by type, search, each row opens the record where the decision is made; "(you)" marks items you raised (you cannot
  decide them). Four figures: latest month net payout, waiting count, approved-not-released runs, released lines without UTR.
  Finance rules pending sign-off shows as an alert. The full analytics overview is at **/finance/payouts/analytics** (v2 since 3 Dec 2026).
- **Payout runs** (`/finance/payouts/monthly`): MealJi list. Status tabs (Drafts, Waiting for approval, To release, Released,
  Completed, On hold, Rejected) with counts, search, type / month / vertical filters, all in the URL. Row opens the run.
  "New run from file", "Manual entry", "Auto reconciliation" open the current processing workspace, now at
  `/finance/payouts/monthly/new?mode=…` (old `?mode=` links are forwarded there).
- **Run record** (`/finance/payouts/monthly/:batchId`): header with every workflow action (submit, approve with confirmation,
  reject, hold / release hold, adjustment entry, download lines, original file). Tabs: Summary · Lines · Adjustments ·
  Release & UTR (after approval) · Approval trail. Reasons and amounts are validated inline in the dialog.
- **Payout plans** (`/finance/payouts/plans`): list with status tabs (counts replace the KPI tiles), search, vertical filter,
  CSV, row actions edit / delete draft. Create plan opens the v2 wizard; site-wise mapping the v2 mapping screen.
- **Plan record** (`/finance/payouts/plans/:code?v=`): status actions in the header, tabs Plan details · Rates & slabs ·
  Versions & activity. Approve now asks for confirmation.
- **Bank accounts** (`/finance/payouts/accounts/beneficiaries` and `/approvals`): one page, tabs "All accounts" /
  "Waiting for approval"; filters in the URL; review dialog unchanged in substance; "Account on a date" is a dialog.
  Row opens the current account record; "New account" opens the current form; "Payout data" opens the current Payout data tab.
- **Business model** (`/finance/payouts/business`, `/business/sites`): the tile hub is replaced by the BM site list with the
  hub's four figures as stat cards and a tab strip to the other BM screens (current screens).
- Money in ₹ with Indian grouping (paise shown only when present), dates in IST, times 24-hour, sentence case.
- All business logic, permissions and API calls are the current app's own functions (`@/data/payout`, `@/data/payoutApi`,
  `@/pages/payout/{monthly/lib,plans/model,accounts/model,business/bmStore}`), so behaviour is identical. Route-level role
  rules (`routeBlock` for `/finance/payouts*`: Super Admin, Admin, Sub-Admin, Finance Team, MIS Team) apply to every v2 path
  because they all start with `/finance/payouts`.

## Built (2 Dec 2026)
Files: `src/modules/payouts/{routes.tsx, shared.tsx, Overview.tsx, Runs.tsx, RunRecord.tsx, Release.tsx, Plans.tsx, PlanRecord.tsx, Accounts.tsx, Business.tsx}`.
Type-checked with `npx tsc --noEmit`; not run in a browser (per brief).

## Built (3 Dec 2026): the leftover payout screens
All at the same paths and query params as the current screens (static segments outrank `:id` / `:code`).
| Path | v1 | v2 file |
|---|---|---|
| `/finance/payouts/franchise`, `/mf`, `/smf` (`?fy=&month=&vertical=…`) | overview registers | `Registers.tsx` |
| `/finance/payouts/reports?r=` | `ReportsPage` | `Reports.tsx` |
| `/finance/payouts/rules` | Finance rules | `Rules.tsx` |
| `/finance/payouts/audit` | payout audit log | `Audit.tsx` |
| `/finance/payouts/accounts` (`?source=report`) | `PayoutDataTab` (finance `PayoutList`) | `PayoutData.tsx` |
| `/finance/payouts/accounts/new` (`?from=`), `/accounts/:id` | `BeneficiaryRoute` | `AccountRecord.tsx` |
| `/finance/payouts/team-leader`, `/new` (`?from=`), `/:id` | `TlRules.tsx` | `TeamLeader.tsx` |
| `/finance/payouts/team-leader/calculation` | `TlCalculation.tsx` | `TlCalculation.tsx` |
| `/finance/payouts/plans/mapping` | `PlanMapping` + `MappingForms` + `MappingList` | `PlanMapping.tsx` |
| `/finance/payouts/business/sites/new`, `/sites/:code` | BM site form | `BmSiteForm.tsx` |
| `/finance/payouts/business/categories` | BM categories | `BmCategories.tsx` |
| `/finance/payouts/business/payouts`, `/new`, `/:id` | BM payouts list + form | `BmPayouts.tsx`, `BmPayoutForm.tsx` |
| `/finance/payouts/business/pnl` (+ site detail modal) | BM P&L | `BmPnl.tsx`, `SiteDetail.tsx` |
Shared pieces: `table.tsx` (XTable, ResultTable, GridTable, FSel, FIn, FileField), `bm.tsx` (BM tabs / frame).
- Record pages wait for the first server load, then mount keyed on the URL id (and `?from=`).
- Saves that go to the server (account create, TL rule, TL calculation, BM category / payout / site, mapping create,
  rules) await the API and toast success only on success. Approve / reject actions: see "3 Dec 2026 (later)" below.
- Not payouts paths (left to the operations owner): `/operations/site-expenses`, BM cash forecast, ALF forecast.

## Built (3 Dec 2026, later): plan wizard, analytics, awaited decisions
| Path | Screen | v2 file |
|---|---|---|
| `/finance/payouts/plans/new`, `/finance/payouts/plans/:code/edit` | Plan wizard | `PlanWizard.tsx`, `planWizardParts.tsx` |
| `/finance/payouts/analytics` | Payout analytics & reconciliation | `Analytics.tsx` (+ `charts.tsx`) |
- **Wizard** keeps every current feature: 4 steps (details + investment / transaction slab + deposit commission + plan
  category / incentives + incentive settings + rental-MG + guarantee type + UF model / preview with validity, fixed fee,
  TDS, issues per step with "Go to step n" and the summary); a step opens only when earlier ones are clean; grids edit one
  row at a time (✓ runs the row check, ✕ cancels, moving on is blocked while a row is open); flat-rate category keeps one
  row; UF toggle locks rental / MG; draft edits in place, Active / Inactive → next version draft (info banner), Pending →
  blocked page with "View plan"; taken code → next free code; Save draft needs a name; Submit only when every step is
  clean, then opens the plan. Plan list (search, vertical, status, CSV, reset, view / edit / delete draft) stays under it.
  API mode: waits for the first plans load before choosing new code / draft / version, and `actions.savePlanVersion`
  awaits create (`POST /payout/plans` or `/:code/versions`), update (`PATCH /:code/v/:n`) and submit (`POST …/submit`);
  the server's code / version are adopted (a later save updates that version); if create worked but submit was refused,
  the page says "saved as draft but not submitted" with the server message.
- **Analytics** keeps the 16 filters (dynamic per vertical, Apply / Reset), the Finance sign-off banner, 12 KPIs with
  their links / tabs, and every tab (consolidated, franchise, business, reconciliation, P&L, insights, MIS & reports) with
  their tables (search, filters, totals, CSV + export log), drill-downs (`FrDetail` from Registers, BM site P&L modal),
  chips, charts (own SVG / div charts in `charts.tsx`; the v2 app has no chart library) and links. Tab is in `?tab=`.
- **"AI" is not presented as AI**: it is fixed rules in `@/pages/payout/overview/ai.ts` run in the browser over the loaded
  records. Labelled "Rule-based insights" with a notice. **Alert reviews are on the server (3 Dec 2026)** in API mode:
  `backend/src/modules/payout/alerts/` (`payout_alert_reviews`, keyed by the alert id `type|month|ref`, with status
  Acknowledged / Dismissed, reviewer, note, at). GET `/payout/alert-reviews?month` (Finance › View), POST
  `/payout/alert-reviews { alertId, status, note, type, month, ref }` (Finance › Approve or Edit; one decision per alert →
  409 `ALREADY_REVIEWED`; dismiss needs a reason ≥ 3; audited as `PayoutAlertReview`, so it shows in the payout audit).
  The Alerts table and the open-alert count read the server; the review dialog awaits the POST and shows server errors.
  The "Demo only" banner shows only without a backend (browser `alertReviewStore`). Tests: `backend/tests/payout-alert-reviews.test.ts`.
- **Approve / reject now wait for the server** (`actions.ts`): `decideAccountOn` (Accounts review dialog),
  `decideTlRuleOn` (TL rule review), `decideTlShareOn` + `tlSharePayment` (TL calculation share dialog),
  `decideMappings` (plan mapping approve / reject, single or selected). API mode: same non-changing checks as the current
  model functions, then the same endpoint (`/payout/beneficiaries/:id/{approve|reject}`, `/payout/tl/rules/:id/…`,
  `/payout/tl/shares/:id/{approve|reject|payment}`, `/payout/plan-mappings/:id/{approve|reject}`), awaited; the server's
  message is shown in the dialog / report; success toast only on success; then the matching loader (+ payout audit) is
  reloaded. No API: the current local functions run unchanged.
- Plan status actions now wait for the server too: `planActionOn(plan, action, reason)` in `actions.ts` for submit /
  approve / reject / deactivate / re-activation / delete draft on `PlanRecord.tsx`, and delete draft on `Plans.tsx` and
  the wizard's plan list. Same pre-checks as the current view (status, incomplete steps, `approvalBlock` maker-checker,
  reason of 5+ characters); API: POST `/payout/plans/:code/v/:n/{submit|approve|reject|deactivate}` and DELETE
  `/payout/plans/:code/v/:n`, then plans + payout audit reload; the server's message is shown (inline in the
  reject/deactivate dialog). No API: the current local behaviour.
- Plan re-activation (API mode) is wired without touching the current data layer: `PlanRecord.tsx` reads the version
  straight from GET `/payout/plans/:code/v/:n` (`fetchPlanState`; `reactivation: { reason, requestedBy,
  requestedByName, requestedAt } | null`) whenever an inactive version is shown and after each action. Request:
  POST `…/reactivate { reason }` (3–500 chars; Edit right on the server). Decide: POST `…/reactivate/approve { note? }`
  / `…/reactivate/reject { reason }` (Approve right; maker-checker on the requester's userId, checked in the UI by
  `reactivationBlock` and by the server). "Re-activation pending" badge + panel with requester, time and reason;
  the Activate button hides while a request is pending. No API: the current one-click behaviour.

## Workflow tasks (Work management) — `src/modules/workflow`
| Path | Screen | v2 file |
|---|---|---|
| `/work-management/workflow-tasks` | Central workflow tasks | `modules/workflow/WorkflowTasks.tsx` (own `routes.tsx`, nav entry "Workflow tasks", group Work) |
- Same as the current screen: open / overdue / escalated L2+ / completed counts (last check note), the task + email flow
  legend, search (task ID, reference, site, ATM, title, assignee), module / status / priority / assignee / level filters
  (now in the URL), Reset, CSV of the filtered rows, all 15 columns with late due dates in red, row → task dialog
  (details, linked emails with mail view, history, workflow audit link, plus "Open <module>" via `screenFor`), Start
  (Pending), Reassign (assignee + reason ≥ 3), Complete (remark ≥ 3) — Edit right and open tasks only; "Run escalation
  check"; "Simulate module event" (Edit right, same validations). No API: escalation scan also runs every 60 s.
- API mode: start (`PATCH /workflow/tasks/:id`), assign (`POST …/assign`, body `{ assignedTo }` as today — the reason is
  required in the form but the server does not take it), complete (`POST …/complete`), escalation run
  (`POST /workflow/escalations/run`, server allows Super Admin / Admin) and simulate (`POST /workflow/events`) are awaited;
  the server message shows in the dialog; then tasks reload.

## Needs a decision
- **Bank payment file**: backend can return the release file (`…/releases/:releaseId/file`) and sync bank status
  (`…/bank-status/sync`); neither is in the current UI. Add "Download bank file" and "Sync bank status" buttons to the
  Release & UTR tab? (Needs the release id kept in the store adapter.)
- **Debit accounts** for release are hard-coded (`COMPANY_ACCOUNTS`); should come from Bank & settlement master.
- **Payout data tab** (`/finance/payouts/accounts`): now a v2 screen (`PayoutData.tsx`). The current list's "New payout
  record" and edit / view buttons pointed at `/finance/payout/…`, which the current app redirects to Payouts, so they were
  not carried over (rows open a read-only detail dialog instead). Decide whether that record needs a create / edit form.

## Parity checklist (current app → v2)
| Current feature | v2 |
|---|---|
| Payout tab bar (9 tabs) | Payouts area tab strip on every v2 payout screen + 4 sidebar links |
| **Overview** `/finance/payouts`: 16 filters, 12 KPIs, Consolidated / Franchise / BM / Reconciliation / P&L / AI / MIS tabs, detail modals, CSV exports, alert review | v2 page `Analytics.tsx` at `/finance/payouts/analytics` ("AI" relabelled rule-based; alert reviews saved on the server via `/payout/alert-reviews`, Demo only without a backend) |
| Overview "pending Finance rules" banner | Overview alert + "Review rules" |
| Overview links to File / Manual / Auto payout | Overview "New payout run"; Payout runs header buttons |
| MIS & reports, Finance rules, Audit log links | Area tab "Reports"; Overview header "Finance rules", "Audit log" (v2 `Rules.tsx`, `Audit.tsx`) |
| Registers: Franchise, MF, Super MF | Area tab "Registers" (v2 `Registers.tsx`) |
| **Monthly payout** processing: File upload panel (template download, drop zone, parse, validation, save / submit) | Current screen, unchanged, at `/finance/payouts/monthly/new?mode=file` |
| Manual payout panel (grid entry, auto-calc, save / submit) | Current screen, unchanged, `?mode=manual` |
| Auto reconciliation panel (create auto batch, variance table, resolutions) | Current screen, unchanged, `?mode=auto`; run record links "Resolve n mismatches" there |
| Mode buttons (File / Manual / Auto) | Payout runs header buttons; old `?mode=` links forwarded |
| Payout history: type filter | Payout runs: type filter (URL) + status tabs, month, vertical, search (new) |
| Payout history: S.N., name, month, type, file, records, net (with adjustments), payment date, status | Same columns (S.N. dropped; run id shown under the name) |
| Payout history: view batch | Row click → run record |
| Payout history: download lines CSV (Download / Export right) | Row download button, same right check |
| Payout history: collapse, pagination, page size | Pagination with rows per page (URL); collapse not needed |
| **Batch detail**: summary figures (records, gross, GST, TDS, net, adjustments, net after) | Run record › Summary › Amounts |
| Maker, checker, payment date / mode / bank account, site category, beneficiary | Summary › People and payment |
| Remarks | Info alert under the header |
| Submit for approval (Create/Edit right, needs lines) | Header "Submit for approval", same checks |
| Approve (approval block: right, maker-checker, no lines, unresolved mismatches) | Header "Approve" (disabled with reason) + confirmation dialog; block shown as alert |
| Reject (Approve/Reject right, not the maker, reason ≥ 5) | Header "Reject" → dialog, inline error |
| Hold (Edit, reason ≥ 5) / Release hold (Approve) | Header "Hold" / "Release hold" |
| Adjustment entry: line, Adjustment / Reversal, corrected amount, reason ≥ 5, no duplicate pending, unchanged check | Header "Adjustment entry" → dialog, same checks, inline errors |
| Download lines, Original file | Header "Download lines", "Original file" |
| Approval trail (incl. implicit "Created", "Checked") | Tab "Approval trail" |
| Source file card (name, type, size, kind, uploaded, by, status, note, validation counts) | Summary › Source file |
| Payout lines table (all 37 columns, recon flags, override badge), pagination | Tab "Lines", same columns, sticky header, pagination |
| Adjustment entries table; approve / reject (remark required) by a different checker; "your request" note | Tab "Adjustments", same rules; reject asks for the remark in a dialog |
| **Release & UTR** counts by payment and UTR state | Tab "Release & UTR" badges |
| Segregation-of-duties warning (maker / submitter / adjuster), pending-adjustment warning, on-hold warning | Same, as alerts |
| Release (Ready → Released, mirrored to the bank API) | "Release to bank" |
| Single UTR entry (8–22 chars) | Inline UTR input + Save in the row |
| Bulk UTR (ATM ID, UTR per line) | "Bulk UTR" dialog, errors inline |
| Mark reconciled | "Mark reconciled" |
| Line hold (reason ≥ 3) | "Hold" dialog |
| Mark failed (reason ≥ 3, never a reconciled line) | "Mark failed" dialog |
| Confirm failure by a second user (Approve right, not the marker) | "Confirm failure" in the payment cell → dialog |
| Back to ready / lift manual hold (different user) | "Back to ready" |
| Select rows / select page; actions apply to all when none selected | Checkboxes + "Clear selection" |
| **Plan list** KPI tiles (plans, active versions, pending, drafts, mappings pending) | Header badges + status tab counts + "Site-wise mapping · n waiting" |
| Search name / code, vertical filter, status filter, reset | Search, vertical select, status tabs, Clear (all in URL) |
| Download plan list CSV | "Export CSV" |
| View / Edit (blocked while waiting) / Delete draft (confirm) | Row click / edit icon / delete icon + confirm dialog |
| "vN Active" note on non-active rows | Same, under the status |
| Create plan (wizard) / Edit plan (`/plans/:code/edit`) | v2 wizard `PlanWizard.tsx` + `planWizardParts.tsx` (all 4 steps, row grid, summary, plan list) |
| Site-wise mapping (individual / bulk / rule-based, approve / reject mappings) | Current screen, unchanged (`/finance/payouts/plans/mapping`); pending mappings also listed on Overview |
| **Plan view**: Submit (complete steps only), Edit, Delete draft | Plan record header (Submit disabled with the incomplete list shown) |
| Approve / Reject (maker-checker block, reason ≥ 5) | Header; approve confirm dialog; reject dialog |
| Deactivate (reason, live mappings warning), New version, Map to sites | Header; deactivate dialog keeps the warning |
| Activate (re-activation request) for inactive latest version | Header "Activate" |
| Older-version notice; version history table with "View vN"; activity timeline | Info alert; tab "Versions & activity" (row opens that version) |
| Plan summary (details, investment, txn slabs, deposit slabs, incentives, rental / MG, guarantee) | Tabs "Plan details" and "Rates & slabs" |
| **Account Mapping › Payout data** (embedded Finance Payout list) | Current screen, unchanged (`/finance/payouts/accounts`); "Payout data" button |
| Beneficiary accounts KPIs (active, eligible, pending, superseded) | Header badge (eligible), tab count (pending), status option counts (active, superseded) |
| Search (ID, name, ATM, bank, IFSC, holder, last digits) | Same, URL |
| Filters: type, status, bank, payment eligibility | Same, URL |
| Download CSV (beneficiaries / approvals) | "Export CSV" (file name per tab) |
| New beneficiary account (Create right) | "New account" (same right) → current form |
| Account record / edit (`/accounts/:id`, `/accounts/new`) | Current screens, unchanged; row click / "Details" open them |
| Account in force on a date | "Account on a date" dialog, same rule |
| Approvals queue: search, type and maker filters, request type badge, KYC status, "(you)" | Tab "Waiting for approval", same |
| Review dialog: current vs proposed, KYC check, remarks, approve (supersedes) / reject, maker-checker block | Same dialog in v2 components |
| No-Approve-right notice | Warning alert on the approvals tab |
| **Team leader** rules list, rule form, approve / reject, monthly calculation, share approval, payment / UTR | Current screens, unchanged (area tab "Team leader"); pending rules and shares listed on Overview |
| **Business model hub** tiles and figures | BM site list with four stat cards (P&L, loss-making, incomplete expenses, draft forecasts) and BM tab strip |
| BM site master: search, approval / status / category filters, CSV, map BM site, open site | Same on `/finance/payouts/business` and `/business/sites` |
| BM site form, approve / reject, status change, history | Current screen, unchanged (`/business/sites/:code`); pending sites on Overview |
| BM categories, site-wise payout (+ form), P&L, site expenses, cash forecast, ALF forecast | Current screens, unchanged (BM tab strip) |
| Finance rules, payout audit log, MIS & reports | Current screens, unchanged |
| API-mode data loading banner / error | `PayoutDataNotice` alert on every v2 payout screen (same loaders) |
| Role gate for `/finance/payouts*` (`routeBlock`) | Unchanged; applies to every v2 path |

## Gap review (2 Dec 2026): independent v1 ↔ v2 comparison, all closed
- **Processing:** `/finance/payouts/monthly?mode=` and `/monthly/new` render the same component. Switching modes keeps the entered details, as in v1 (a typed batch name stays with its own mode). The analytics mode buttons and "Correct in Monthly Payout" links land on processing again.
- **Navigation:**
  - Analytics tab added to the area tabs.
  - "← Monthly payout" on the run record opens the run's own mode.
- **Run record:**
  - The Summary tab shows a "Release & UTR" card.
  - Adjustments with no status are labelled "Applied".
  - A wrong `?tab=` falls back to Summary.
- **Lists and labels:**
  - S.N. column in the runs and lines tables.
  - Business tabs show counts.
  - Vertical options come from `VERTICALS`.
- **Overview:**
  - Account rows open the review dialog (`?review=`).
  - Net payout counts only approved, released and completed runs.
- **Performance:** Runs and Overview use batch headers (`data.ts`) instead of loading every run's lines. RunRecord still uses the v1 loader.
- **Left for a decision (v1 code):** `COMPANY_ACCOUNTS` placeholder debit accounts, the fixed `BANKS` list, `FY_OPTIONS` 2025-28.
