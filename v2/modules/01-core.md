# Module 1 · Shell + Core (sign-in, navigation, dashboard, notifications, my account)

Scanned 2 Dec 2026 on the local stack as Super Admin.

## Issues found in the current UI

### Sign-in
1. The login card carries 11 demo-role buttons, a demo-device checkbox, the demo password, mobile/email tabs, the form and the captcha, all in one box. Real users only need identity + password.
2. The left panel shows made-up live figures ("1,284 active kiosks", "₹18.4 Cr reconciled", "18 min field SLA"). They look like real data but are not.
3. A new device asks for **two codes in a row** (sign-in code, then a "verify this new device" code). Both screens look different and give no sense of progress.
4. Field-level guidance is thin: wrong code errors appear as banners; no "Step x of y".

### Navigation
5. The sidebar has 12 items. Each opens a hub of big tiles, and some tiles open more hubs (380 routes in total). Users must learn where things live.
6. No menu search. The header search ("Search across workspace") covers pages, but people look in the menu.
7. Hubs repeat their own tiles in "Quick access" panels.

### Header
8. "Mobile App Demo" button, a date pill and a notification bell showing 32. The bell has no list of what needs attention, only a count.

### Dashboard
9. A "Sponsored" advert pop-up.
10. The "Project status" card shows software build progress (HRMS 75%, WhatsApp CRM 45%), not business data.
11. Quick access repeats the sidebar.
12. KPI cards don't open the matching list.
13. The heavy name watermark sits over everything (a security-policy feature: keep it, make it light).

### Work queue
14. There is no single place to see "what is waiting for me". Tasks are split into 9 tiles (my tasks, today, overdue, blocked, approval pending…), and approvals live in each module.

## v2 decisions (Module 1)
- **Sign-in**: MealJi auth layout (brand panel + one form). Identity field accepts mobile or email (no tabs). Demo accounts moved into a small, collapsible "Demo accounts" section shown only when the server is in demo mode. Codes use the MealJi OTP input and a clear "Step 2 of 3 · Sign-in code" / "Step 3 of 3 · New device" header on one consistent screen.
  - *Backend merge of the two codes into one* is a security-policy change: **needs your decision** (not done).
- **Shell**: MealJi sidebar: grouped direct links, collapses to icons, pins open, menu search (`/` or Ctrl+K), only links your role can open. Light watermark kept when the security policy asks for it. Idle logout, heartbeat and session-ended handling are reused from the current app.
- **Overview › Dashboard**: real KPIs from `/dashboard/summary`, each opening its list; "My work" preview; notices; complaints by status; money summary; recent activity. No advert, no build-progress card, no duplicated quick links.
- **Overview › My work** (new): one inbox from `/workflow/tasks?mine=true` with tabs Open / Overdue / Done, SLA time left, priority, module and reference.
- **Overview › Notifications**: list from `/notifications`, mark read / mark all read.
- **My account**: profile details, change password (`/auth/password/change`), sign out.
- Modules not yet rebuilt in v2 show an "Open in the current app" card, so nothing is lost while v2 grows.

## Built (2 Dec 2026) and checked in the browser
- Sign-in → sign-in code → new-device code → dashboard works end to end (Super Admin, local stack).
- Bug found and fixed while testing: after a correct code the screen briefly saw the next step and bounced back to sign-in. Each code/session/password step now checks its step only on arrival.
- Dashboard: if nothing is assigned to you (e.g. administrators), the work card shows "Overdue across the team" instead of an empty box.
- My work: "Everyone's tasks" switch; empty state offers "Show everyone's tasks"; Mark done (needs Tasks › Close).
- Dev: v2 calls the API through the Vite proxy (`VITE_API_URL=/api/v1` → localhost:4310), so the backend CORS list did not need changing.

## Change requested 2 Dec 2026: keep Dexter's own look
- Colours: Dexter India palette from the current app (primary #1e3f95, hover #19347c, soft #eaf0fb, bright #0066ff, red accent #e52429, surface #f6f8fc, lines #d9e0ec). MealJi layout and components stay; only the colours changed.
- Sign-in, sign-up and password screens: the current app's own pages, reused as-is (Login, sign-in code, new device, session conflict, forced password change, forgot/reset, "Authentication successful").
- Logo: the Dexter India badge (dexter-logo.png) in the sidebar; the navy "D" mark (favicon) when collapsed and as the browser icon.

## Parity checklist (current app → v2)
| Current feature | v2 |
|---|---|
| Sign-in, OTP, new device, session conflict, forced change, forgot/reset, success | Same pages, reused as-is |
| Header bell + unread count | Sidebar "Notifications" with red unread count (refreshed every minute) |
| Header "Mobile App · Demo" button | Overview › Mobile app (demo) |
| Header "Search across workspace" | Menu search (`/` or Ctrl+K) |
| Header date pill | Dashboard header shows "Updated <date, time>" |
| User menu: role, email, sign out | Sidebar account menu + My account page (adds change password) |
| Notices page: total/unread counts, search, read/time/priority/category filters, rows per page | Notifications: counts in tabs + header badge, same filters (kept in the URL), rows per page |
| Notices: select rows, mark read / mark unread, mark all read, CSV export, refresh | Same (mark unread is view-only, as in the current app) |
| Notices: details dialog, "Proceed to module" | Row click opens details; "Open in <module>" |
| Dashboard KPIs, approvals, queues, money, notices, activity | Same data, every card opens its list |
| Task tiles (my, today, overdue, blocked, approval pending…) | My work tabs + module filter + Everyone's tasks; full task screens still under Communication › All tasks |
| Idle logout, heartbeat, session-ended handling, watermark | Same |

## Re-check (2026-12-03, second pass)
Fresh read-only parity audit of every module + a browser sweep of all 282 static v1 routes (no errors; every redirect matches v1). Fixed:
- Operations: EOD list/history Clear keeps tab/ledger/day; NCR mark dialog resets error/date/search on open; stray empty CashForm.tsx removed. Payouts: run CSV no longer exports empty on a failed line load.
- Finance: approve/reject note no longer carries between records; leaving edit mode drops `?mode=edit`. Admin: "Export Activity Log" report gated like the audit trail.
- Sites/Service: report mode (`source=report`) kept on Projects/Insights links, drills and row links, complaints view tabs and overview links; "Open site" hidden without Master Data access; complaint record never shows the previous complaint while switching; bulk-assign selection clears on filter/page change and keeps only failed ids; "Last opened" complaint button.
- People/Dashboard: tasks show Expected outcome; broadcast legacy `?tab=` mapped; attendance can mark future dates; bulk reassign retries only failed ids; dashboard "View all" links + users KPI trend.

## Third pass (2026-12-03) — bug-class sweep, fixed in place
Each module checked for: report mode kept on links, Clear keeping tabs (one update), stale records on id change (pages keyed on URL id), bulk retry of failed ids only + selection clearing, dialogs resetting on open, swallowed errors, permission parity, legacy URL params.
- Shell: new `shell/PageBoundary.tsx` around the page outlet (keyed on path) — a crashing page now shows an error card with Retry instead of blanking the whole console (neither app had one).
- `/franchisee-app`: v2 gate (`legal/FranchiseeAppGate.tsx`) waits for legal records; the unchanged v1 screen crashed when opened directly.
- EOD history opened from Reports (`?source=report`) showed no rows (source filter collision) — fixed.
- Permissions tightened to v1: task Approve/Return needs the Approve right; GST mark paid needs Approve; franchise Edit profile / Change status role limits; bank account no. masked on applications.
- Security actions (logout, end sessions) now wait for the server before showing success.
Left by design: payout run/release actions show success before the server answers (v1 data layer, read-only); Tasks Export is gated by the Export right (stricter than v1).

## Role test (2026-12-03)
Every nav page was opened while signed in as each role. Pages that are blocked on the client match v1, because both use the same routeBlock.
- **Roles with no crashes:** Finance, Legal, Operations, MIS, Engineer, Project Head, Sub-Admin and Franchisee. Franchisee only gets the dashboard and My privacy, the same as v1.
- **Server refused pages still shown in the nav:**
  - Governance security pages (users-access, devices, live-sessions, login-history, alerts, security-audit) are requireSecurityAdmin.
  - /operations/franchise-uploads is UPLOAD_REVIEWERS.
  - Fixed by `shell/serverGates.ts`, which is used in the AppShell nav filter and the blocked card. It only tightens the client.
- **Field Officer / TL not swept:** the seeded account forces a password change on first sign-in. Changing it would alter the demo login, so it was skipped. A new device for this role also needs Admin approval; tick "Use the pre-registered demo device".

## Final conversion round (2026-12-03, late)
- All remaining v1 screens converted by agents: sites hub + installation, new `setup` module, franchise (transfers/exits/network/registrations/approvals/register/profile/wizard/employee form/Apna/SD/KYC upload), payouts (registers/reports/rules/audit/accounts/TL/mapping/BM/plan wizard/analytics), operations (TDS/WLA/Txn/ALF/monthly EOD/HAMP/RP rolls/ops intel/CBR reports/cash overview/BM+ALF forecast/site expenses/Daak), new `reports`, `account`, `workflow` modules, service (create complaint, dashboards, dispute records/forms) and people (case email, broadcast reports, notices, push).
- Server actions now awaited in payouts (plans incl. re-activation maker-checker, accounts, TL, mapping) and sites (site/project/legal/TIS/mapping/installation).
- Check: tsc clean, vite build OK, backend 335/335; browser sweep of all 282 v1 paths as Super Admin — 0 crashes / 0 load errors.
- Still browser-only (banners on screen): network registrations, mapping/entity requests, profile PAN/GST/bank, Apna app, Setup SLA/escalation/org units, address master, checklists, notification schedules, staff remap, mobile CBR, alert reviews, demo AI panels, sample report figures, support tickets (/user/tickets, still v1).

## Browser-only data moved to the server (2026-12-03, "according to you")
- New backends + v2 wiring: support tickets (/support, /user/tickets), network registrations (/netreg, single-use activation links; SMS/email honestly "not sent" without a provider), franchise profile PAN/GST/address/bank (masked), document versions, mapping/entity/staff-remap change requests (maker-checker), Setup config (/setup-config: SLA rules, escalation contacts, org units, notification schedules; address master + checklists reuse existing endpoints; jobs now read stored SLA/escalation/schedules), Apna app (/apna-app; password stored hashed only), payout alert reviews, ops "Run escalation rules" → server (Admin only, confirm), master/super-master application rule fixed.
- Kept as labelled demo: AI/insight panels, sample monthly report figures, mobile CBR simulator, SF checklist tab. Financial sheets and payout data stay view-only (v1 never reached editing).
- Not possible from here: Field Officer demo account forced password change (local DB edit was blocked by permission check) — user to decide. Activation-link landing page not built. Complaint SLA hours still hard-coded.

## Fix-everything round: SLA, netreg, plans, reassign, activation
- Complaint SLA from Setup › SLA rules: new SLA category **Complaint Resolution** (backend `SLA_CATEGORIES`, v2 /setup/sla-rules). The active rule of that category whose severity equals the complaint priority sets the resolution hours (lowest rule code wins if several); a priority without an active rule keeps the built-in hours (Critical 24, High 48, Medium 72, Low 120). Read on the server (`complaints/sla.ts` → `setupcfg.slaHoursBySeverity`) on create, on a priority change (PATCH) and on reopen; `slaDueAt` is stored at that moment, so the breach job and SLA state follow the rule that applied. GET /complaints/meta returns `slaHours` (rules over defaults) + `defaultSlaHours` + `slaRuleCategory`; v2 Create complaint shows the server hours in API mode, Complaint master prefills new categories from them. No rules are seeded (existing numbers unchanged). Meta is cached per page load, so a rule change shows in the complaint UI after a reload.
- Netreg → franchise documents: approving a registration copies each uploaded KYC document (entries with a stored `fileId`) into `franchise_documents` through the franchise document service (versioning, file binding, audit, note "From network registration REG-…"). Idempotent: a fileId already on the franchise is skipped; name-only entries are skipped as `no-file`. Exported `copyRegistrationDocs(regId, frId, docs)` can be re-run safely.
- Payout plans: list rows carry `pendingReactivation` ({ version, reason, requestedByName, requestedAt } or null, for any version of the code); `GET /payout/plans?reactivationPending=true` lists only versions waiting. v2 /finance/payouts/plans shows a "Re-activation pending" badge (tooltip: who/why); the plan page hides Activate while any version of the code is pending (the server already refuses with PENDING_EXISTS / NEWER_VERSION). Hook: `modules/payouts/pendingReactivation.ts`.
- Workflow task reassign: POST /workflow/tasks/:id/assign now requires `reason` (3–500 chars). Stored in the task history ("Reassigned A → B: reason") and the audit (action "Task reassigned", detail with the reason). v2 /work-management/workflow-tasks reassign dialog sends the required Reason field. NOTE: the read-only v1 app (`frontend/src/data/workflow.ts assignTask`) sends no reason and now gets 400.
- Activation landing page: public route `/activate/:token` (App.tsx, outside AppShell, v1 auth layout like /login) → `~/pages/Activate.tsx`. Peeks GET /netreg/activation/:token (company + tier + reference only), then "Activate registration" → POST …/redeem (single use). The redeem contract sets no password, so the page has no password fields and prefills nothing; on success it lists the required KYC documents. Handles unknown/revoked (404), used/expired (410), locked (409), rate limit (429); without a backend it says activation needs the server.
- Tests: backend `tests/fix-round.test.ts` (4 tests). Earlier "not possible" items for the activation page and hard-coded complaint SLA are now done.

## Fix-everything round: ops dashboard & MIS
- Complaints › Operations dashboard (/operations/complaints/operations): follow-up tasks, field visits, vendor and spare dependencies now live on the server — new backend module `opsdash` (collection `ops_dash_items`, one doc per item, `kind` task/visit/vendor/spare, ids CFT-/FV-/VD-/SP-). Endpoints: `GET /ops-dash/items` (filters kind, complaintId, owner, engineer, status, open=true; Complaints View), `GET /ops-dash/items/:id`, `POST /ops-dash/items` (per-kind validation, complaint must exist and not be Closed; Complaints Edit), `PATCH /ops-dash/items/:id` (only the item's own kind's fields; `done`, `status`, `chase:true` (logs "Chased by …"), spare moves one step at a time; Complaints Edit). Engineers see/change only items of complaints assigned to them; franchisees blocked; every change audited (entity OpsItem). v2 page (API mode) loads items from the server, awaits each action and toasts only on success (error toast otherwise); without a backend it keeps the browser-only store behind a "Demo data" banner. Server task ids are not workflow tasks, so they are not linked to /tasks/my in API mode. No "add item" UI on the dashboard yet (POST exists; the complaint record screen still adds local-only items).
- Monthly TXNs (/reports/monthly-txns): `GET /reports/monthly/txns-daily?month=YYYY-MM&siteId&atmId&model&frId` — per ATM × day count / amount from Transaction Data (returned-for-correction records left out, pending-verification days counted and flagged), model from Site Master, cash-live date from the installation, franchise name; returns available months + filter options. v2 shows it (unverified badge, totals, honest "No transaction data for <month>" state); sample figures only without a backend.
- Monthly CBR MIS (/reports/monthly-cbr-mis): `GET /reports/monthly/cbr-mis/detail?month&from&to&siteId&atmId&frId&status&eod&deno&minDispense` — from the daily denomination-wise CBR (`cbr_daily`): one line per denomination + TOTAL per ATM-date, amounts = notes × deno (₹), status from the CBR master record (best status) or the CRM EOD of that date, else "Uploaded"; EOD ref in the remark. Cash in cassettes, deposit and cash in hand have no source and show "-". All filters run on the server; empty month says so.
- DLR2 / DLR3: `GET /reports/dlr/:kind` (every Site Master ATM; Uploaded once a sheet has rows, latest sheet date; older summary-only rows still show their CBR date), `GET /reports/dlr/:kind/:atmId` (sheet rows, sorted; DLR3 by date then 100/200/500), `PUT /reports/dlr/:kind/:atmId` `{ rows }` (replaces the ATM's sheet, old rows soft-deleted, DLR3 needs date + deno 100/200/500 with no duplicates; Reports Create or Finance Edit; audited). v2 summary + ATM sheet read from the server (loading / error / "no rows saved yet"); still view-only (report mode) — rows get in via the PUT or the sheet import.
- Tests: backend `tests/opsdash-mis.test.ts` (9 tests). Backend typecheck clean, v2 tsc + vite build OK.

## Fix-everything round: sites, photos, ATM lookup
- **Site Master state on the server** (new backend module `sitemeta`, mounted at `/site-meta`, staff only):
  - `GET /site-meta`: custom field definitions, hidden columns and the "stuck" threshold. These are org-wide, as the Admin column manager was. Custom values come back only for the full and project parts.
  - `PUT /site-meta/columns` (Super Admin / Admin) and `PUT /site-meta/stuck-days` (full access).
  - `PUT /site-meta/values/:siteId` (project part + Edit). Unknown fields are refused and every change is audited.
  - `GET/POST /site-meta/reminders` (full access). These are the Task-department reminders on Overview › Pending alerts.
  - `GET /site-meta/drafts`, `GET/PUT/DELETE /site-meta/drafts/:key` are per user. Used by Add site, account/engineer/manager/staff mapping and categories. Account numbers are stripped on the server too.
  - v2 wiring is in `modules/sites/siteMeta.ts`. Every save is awaited and toasts only on success. Without an API, the old browser stores are used.
- **Installation photos:** new `modules/sites/installation/PhotoStrip.tsx` replaces v1's PhotoStrip.
  - It awaits `POST /files` and then `POST /installations/:id/photos`, as well as review and `DELETE` (soft delete with a reason).
  - Each file gets a spinner tile while uploading. A failed file stays on screen with Retry or Dismiss.
  - Thumbnails load the stored file (`/files/:fileId/download`). Desk uploads no longer send a made-up GPS value in API mode.
- **ATM / site lookup:** new `~/lib/siteRef.tsx` has a DS-based `SiteRef` and `AtmIdLookup` with the same props and behaviour, and re-exports the v1 data helpers. All 10 v2 imports of `@/lib/siteRef` now use it.
- **Account mapping reject:** the reject dialogs (site record › Account tab and Master Data › Account mapping) already required a remark, but it was never sent. It now goes to `POST /sites/:id/account/decision { remark }` (300 characters max) and is stored in the audit detail.
- **Legal file names (follow-up):** the Legal tab now sends the uploaded `fileId` with `PATCH /sites/:id/legal/:doc`. The server checks that the file exists and keeps `fileId` plus the original `fileName` on the site's legal track; the File column reads it from there. The `siteMasterStore.legalFiles` browser store is kept only for the no-backend demo.
- **Staff remap:** already on the server in API mode before this round (`/franchises/:frId/requests` type `staff-remap`, decided at `/franchises/change-requests/:id`). The requester cannot approve their own request, approval applies the remap, and everything is audited. A new test covers the self-approval refusal. The hub store is the no-backend fallback only.
- **Reminders → notifications:** when "to" matches exactly one active user (case-insensitive name), that user also gets an in-app notification (module "Master Data"). Otherwise the reminder is recorded only. The reminders table shows "Notified in-app" or "Recorded only", and the page says which.
- Checks: backend typecheck clean, `tests/site-meta.test.ts` 10/10 (plus rbac and security-hardening-ops 31/31 after the legal change), v2 typecheck and build OK.
- Follow-up (same round): Complaint Record now uses the same `/ops-dash/items` data as the dashboard. `ComplaintRecord` loads `useOpsItems(apiEnabled, complaintId)` and shares it through `RecordOpsContext` (`dash-data.ts`). In API mode the following call the server (each awaited; success toast only after the server accepts; the server's error shown in the dialog or as an error toast): Schedule visit (POST visit), visit Confirm / Complete (PATCH), follow-up task Mark done (PATCH), Add action with a linked follow-up task (POST task after the action is saved; if the task fails, a separate error says so), and AI "accept recommendation" (POST task). New **Vendor & spare dependencies** card (workflow tab) with an **Add dependency** dialog (vendor follow-up / spare part), Chase / Received and the spare step buttons. Without a backend all of these keep writing the browser store. Task IDs from the server are not linked to /tasks/my.
- DLR2 / DLR3 sheets are now editable for users with Reports Create or Finance Edit (same check as the server's PUT). **Edit sheet** opens `financial/DlrEditor.tsx`: add, edit or remove rows, then Save. API mode sends PUT /reports/dlr/:kind/:atmId and reloads; without a backend it writes the browser store (`saveDlr`). The client checks dates, DLR3 date + denomination 100/200/500 and duplicate date × denomination before saving, and the server's row errors are listed. Everyone else still sees "View-only report mode".
- Follow-up 2 (same round): the remaining browser-only Complaint Record state is now stored on the server.
  - **Checked first:** the complaints backend already had the escalation level, the escalations list and the history; manual escalation reuses them. It had no endpoints for notes, the email log or the AI review.
  - **Backend:** new `complaints/extras.ts`, mounted on the complaints router, with collection `complaint_record_state`.
    - `GET /complaints/:id/record-state` (Complaints View) returns the last action, remark, reminder, email log and AI review. The last action is whichever is newer: the stored note or the newest complaint update.
    - `PATCH /complaints/:id/notes` takes `{ lastAction?, remark?, reminder? }`.
    - `POST /complaints/:id/emails` always logs the email and sends it through `providers.email`. With `EMAIL_PROVIDER=console` it is marked "Not sent" with the same wording netreg uses. IDs are `CEM-00001`.
    - `POST /complaints/:id/escalate` takes `{ reason }`. It raises the level by one, up to L3. It adds to the complaint's own `escalations` and `history`, with "to" taken from the department's escalation matrix.
    - `POST /complaints/:id/ai-review` takes `{ decision: Reviewed | Accepted, result, acceptedTask? }`. It stores the computed result plus who reviewed or accepted it and when; a recommendation can only be accepted once.
    - Writes need Complaints Edit. Franchise users get 403. An Engineer can only reach complaints assigned to them. Every change is audited.
    - `/ops-dash` item changes also update the last action on the server.
  - **v2 (API mode):**
    - `record-state.ts` adds `useRecordState` and a context, and lays the server state over the record.
    - Escalate now, Compose email (success toast, or a warning "logged — not sent" with the server's message), AI Mark reviewed and Accept, the Add action remark and reminder, the Edit details "last action" and the resolution remark all await the server and show its errors.
    - Without a backend, the browser store is used as before.
  - **Still local:** redressal and outcome dates, the evidence flag, and the workflow-hierarchy escalation of a workflow task (the workflow module's store). These moved to the server in follow-up 3.
  - **Tests:** `tests/opsdash-mis.test.ts` now has 13 tests.
- Follow-up 3 (same round): the last browser-only pieces of the Complaint Record now use the server.
  - **Resolution details:** `PATCH /complaints/:id/notes` also takes `redressalDate` / `outcomeDate` (YYYY-MM-DD, not in the future, `null` clears) and `evidence` (boolean). They are returned by `record-state` and recorded in the audit's before and after. In API mode, the Update resolution dialog (Save progress and Record resolution) and the Verify and close dialog read and write them there; if this save fails after the resolution itself was saved, an error toast says so. The outcome date now also refuses future dates on the client.
  - **Workflow task escalation:** the workflow module had only the automatic overdue escalation (`runEscalations` job) and no manual endpoint. New `POST /workflow/tasks/:taskId/escalate { reason }` (Tasks Assign; `workflow/escalate.ts`) works only on an open task. It moves the task one level up the module's escalation matrix (WorkflowConfig, or the default L1–L5 ladder), returning 409 `MAX_LEVEL` at the top. It emails the assignee's reporting-chain person at that level plus the module's escalation contacts at that level, through the workflow mailer (EmailLog event "Escalated"). It also adds to the task's history and emailRefs and writes the audit entry "Task escalated (manual)". In v2, "Escalate via hierarchy" opens a reason dialog, posts to this endpoint and reloads the tasks. Without a backend it keeps the local wfStore escalation.
  - **Tests:** `tests/opsdash-mis.test.ts` now has 16 tests, and `tests/workflow.test.ts` still passes (27/27 together). Backend typecheck, v2 typecheck and v2 build are clean.

## Fix-everything round: verification (3 Dec 2026)
- Backend: 417/417 tests in 45 files; typecheck clean. v2 typecheck clean.
- Reassign reason: optional on the wire (v1 sends none), required in the v2 dialog; blank refused.
- Browser sweep, Super Admin: all 284 paths load, no crash or empty page. Fixed two duplicate React keys (dashboard activity rows; AI dashboard modals).
- Role test (every menu link): Finance 70, Legal 66, Project Head 67, Operations 65, MIS 69, Engineer 64, Sub-Admin 70, Admin 82, Franchisee 3: no crashes.
  - Site expenses is now server-gated (Super Admin, Admin, Sub-Admin, Finance, MIS), because the server refuses payout data to the other roles.
  - Open: Operations and Engineer still see "Some payout data could not be loaded" on BM cash forecast / ALF forecast. The page works, but the payout parts need a server RBAC decision.
- Field Officer / TL: sign-in reaches the forced "Set a new password" screen (the seed sets mustChangePassword on USR-010). The menu has not been tested.
- /activate/:token: an invalid link shows "Activation link not found".

## Final gaps round: UI
Narrow screens (375–768 px): cards no longer scroll sideways. Tables scroll inside their own wrapper; headers, filters and button rows wrap. Layouts at 1024 px and wider are unchanged.
- **Reviewed (earlier, interrupted pass):** `ds/ui.jsx` (Card `min-w-0`, CardHeader and PageHeader wrapping, DataTable width set from the column count, at most 720px, instead of a fixed 720px), `index.css` (`overflow-wrap: break-word` on body), `shell/DeskFrame.jsx`, `franchise/FranchiseDossier.tsx`, `operations/cbr/DailyCbr.tsx`, `operations/business/*`. These were kept as they were.
- **Shared components (`ds/ui.jsx`, `ds/kit.jsx`):**
  - Input, Textarea, Select and SearchInput get `min-w-0`, so a control in a flex row shrinks instead of widening the card. A `min-w-*` passed in still wins.
  - CardHeader `action` and PageHeader `actions`: a group passed as one `<div>`/`<span>` now wraps too. With `singleLine`, it still stays on one line from `lg`.
  - Alert: below `sm`, the action drops under the text.
  - DateRange, ImageUpload buttons: wrap. BarList label: `min-w-0`.
- **Date-range filters now wrap:** TicketsPage, admin/shared (filter bar), finance/RegisterList, franchise ApnaApp, Applications, ExitList, TransferHistory, TransferList, legal/PvcList, CashRegister, EodHistory, EodList, RpRollsList, TxnList, hrms/Expenses.
- **Button rows now wrap:** SiteExpenses (approve and reject), AlfForecast and BmCashForecast (search and reset), KycUpload (submit bar), Kyc (decision buttons), DlrEditor, Mailbox (sort and actions), ExpenseMaster, setup/workflow/shared toolbar, WorkflowTasks, DisputesPage (two toolbars), complaints record-panels (vendor dependency), CbRecord (evidence), TourPage, payouts Analytics (filter buttons).
- **Grids:** label/value grids with one `1fr` column now use `minmax(0,1fr)`, so a long email or ID breaks instead of widening the card. Files: EmailTemplateForm (test-mail modal), RunRecord, PlanRecord, BroadcastRecord, TaskRecord, MailRecord, AccountPage.
- **Tables:** payouts/SiteDetail expenses and payments tables are now in an `overflow-x-auto` wrapper. Every other hand-written `<table>` with a `min-w-[…]` already had one.
- **Not changed:** action cells inside table rows (`flex justify-end gap-1`) keep `nowrap`, because the table scrolls. Tabs keep their own sideways scroll. Fixed-width popovers (`w-72`) fit at 375 px.
- Checks: `npx tsc --noEmit -p tsconfig.json` clean; `npm run build` passes. Not checked in a browser this round.

## Final gaps round: data
- **Reminder recipient picker** (Master Data › Overview › Pending alerts):
  - "Send reminder" now opens a dialog with a searchable list of active users. The list comes from `GET /users?status=Active`, which needs Users › View. By default every staff role has it, the RBAC matrix can remove it, and franchisees are blocked.
  - The assignee is preselected when exactly one user has that name. The picked user goes to the server as `toUserId` together with the name.
  - "Remind all High" sends `toUserId` for each assignee that matches exactly one user. Unmatched assignees are sent by name only, and the dialog says how many of each there are.
  - Name fallback: if the list is refused (403) or there is no backend, the dialog shows a name field. The server then uses its exact-name match, which also still covers older clients.
  - Backend (`sitemeta`): `toUserId` wins over the name. The user must exist and be Active, otherwise the whole call returns 400 (`RECIPIENT_NOT_FOUND` / `RECIPIENT_INACTIVE`) and nothing is recorded. The recipient's real name is stored as `to`, and that user gets the in-app notification.
  - Code: `siteMeta.ts` (`useRecipients`, `uniqueByName`), `hub/RecipientPicker.tsx`.
- **One-time import of browser-only items:** new page `/user/import-local` (`modules/account/ImportLocalPage.tsx` + `localImport.ts`). It is linked from My account (card "Browser-only data") and the user menu ("Import browser-only data").
  - **What it does:** for each kind it lists what this browser holds, with counts (not imported / imported / already on server). "Import to server" sends each item through the existing endpoint, awaiting every call, then shows imported, skipped and failed with the reasons. Server refusals show as "Refused by the server (no permission): …".
  - **Marks, not deletes:** imported and already-on-server items are marked in `dexter.v2.localImport.v1`. Failed items stay unmarked so they can be retried. "Clear imported local data" (with a confirmation) removes only the marked items from the browser store.
  - **Kinds (browser store → endpoint, duplicate key):**
    - Complaint tasks / visits / vendors / spares (`dexter.api.complaints.v1`) → `POST /ops-dash/items`, then PATCH to carry the status (task done, vendor Received, spare steps one at a time). Duplicates are matched by content per complaint: task title + owner, visit time + engineer, vendor + item, part + model. Ids `CFT-/FV-/VD-/SP-` are already server items and are not listed.
    - Complaint remark and reminder → `PATCH /complaints/:id/notes`. Only fills values that are empty on the server; a different server value is kept.
    - Complaint email log → **new** `POST /complaints/:id/emails/import`. The existing `POST …/emails` would send the mail again, and the browser lines have no recipients or body. The line is logged as "Not sent" (provider `browser-import`) with its original time, and nothing is sent. `importKey` is the browser id, so a repeat returns 200 `imported: false`.
    - Complaint AI review / accept → `POST /complaints/:id/ai-review`. Skipped if the server already has the review or acceptance. The original reviewer and time are kept in the stored result.
    - Site custom fields and hidden columns (`dexter.siteMaster.v1`) → `PUT /site-meta/columns` (Super Admin / Admin). The server list is kept and fields are added; a field is skipped when its key or label already exists. Hidden columns are merged.
    - Site custom values → `PUT /site-meta/values/:siteId`. Only empty server fields are filled. A field the server does not have fails with a reason; import the fields first.
    - Master Data reminders (`dexter.masterHub.v1`) → `POST /site-meta/reminders` with **new** optional `importKey` + `at`. These are recorded with their original time, **never notify**, and are skipped if the key is already stored (unique partial index). Rows loaded from the server (they have `notified`) are not listed.
    - Master Data drafts (hub drafts + Add-site draft) → `PUT /site-meta/drafts/:key`. Skipped if you already have a server draft for that form. Account numbers are dropped.
    - DLR2 / DLR3 rows (`dexter.reports.dlr{2,3}-detail.v1`) → `PUT /reports/dlr/:kind/:atmId` with the server rows plus the missing browser rows. Rows match by date, plus denomination for DLR3. Note that the PUT re-saves the whole sheet: server rows get new row ids, and the old ones are soft-deleted as usual.
    - Network registrations (`dexter.networkMgmt.v1`, seed REG-2611-001/002 ignored) → `POST /netreg` as Draft, with the form and document names only. Duplicates match on tier + mobile / email (or company name). Registrations Approved or Rejected only in the browser are not imported (failed, with a reason). Activation links must be generated again.
    - Franchise mapping / entity / staff-remap requests (`dexter.networkMgmt.v1`, `dexter.masterHub.v1` staffRequests) → `POST /franchises/:frId/requests`, Pending ones only. Decided ones are skipped (nothing to import). The server's 409 `REQUEST_PENDING` / `NO_CHANGE` counts as already on the server.
    - Apna app (`dexter.apna_app.registrations.v1`, seed ids ignored) → `POST /apna-app`. Duplicates match on ATM ID + user ID. An S.N. clash fails with a reason.
  - **Nothing to import:** support tickets (the old screen kept them only in page state) and the AI dashboard demo stores (still demo, no server storage). The page says so.
  - Without a backend the page lists the data but import is disabled.
- **Tests:** `tests/site-meta.test.ts` (14: picked user notified and stored, unknown / inactive 400 with nothing recorded, name fallback, reminder import with original time, no notification and skip on repeat). New `tests/local-import.test.ts` (2: email import logged not sent, repeat skipped, rights, 400 / 404). `tests/opsdash-mis.test.ts` still passes (32/32 across the three files). Backend typecheck is clean, and v2 tsc and `npm run build` pass.
- **Not done:** not checked in a browser. The import cannot recover browser items that earlier API-mode visits already overwrote: `loadSiteMeta` / `loadReminders` replace the site-meta and reminder stores with the server copy. Vendor chase log lines are not carried over (no endpoint takes past log lines).
