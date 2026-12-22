# Module 3 · Service (complaints, disputes & charge-backs, postal & courier, franchise uploads)

Scanned 2 Dec 2026 from source (current app `frontend/src/pages/complaints`, `pages/operations/recon2`, `pages/operations/daak`, `/operations/franchise-uploads`) and the backend modules `complaints`, `workflow`, recon/disputes, daak and franchise uploads. No servers or browser were used.

## Issues found in the current UI

### Complaints
1. The Complaint 360 page shows site contacts (FR mobile/email, SSM, RM, engineer, ATM model, serial, installed date, battery) from **mock per-state data**, not the Site Master.
2. Many record actions run **only in the browser** and never reach the server: tasks, compose email ("demo · not delivered"), field visit schedule/confirm/complete, vendor and spare-part dependencies, AI review/accept, **Escalate now**, "Escalate via hierarchy", "Run escalation check", and the linked follow-up task in Add action.
3. Escalation on the server is **automatic only** (L2 at the SLA deadline, L3 once another half SLA has passed). There is no endpoint for a manual escalation, so the manual buttons do nothing real.
4. The Management dashboard footer says "Illustrative data", and `NETWORK_ATM_COUNT = 1284` is hardcoded.
5. The Operations and AI dashboards are built on local mock data.
6. The Project filter depends on mock ATM data; the complaints API has no project filter.
7. The list, record and dashboards are separate pages with their own headers; the record has no clear SLA / assignment / escalation view.

### Disputes and charge-backs
8. Failed transactions and charge-backs are two separate lists under a reconciliation hub of tiles.
9. The "Acting as" persona switcher is mock-only.
10. The disputes stores are seeded with mock rows until the API load finishes, so the lists can briefly show fake disputes.
11. `useReminderProcessor` does nothing in API mode (reminders are server-side).

### Postal & courier (daak)
12. "Cheques in custody" shows `SEED_CHEQUES` mock data even in API mode.
13. The "Acting as" persona switcher is mock-only.
14. Lists use hand-built tables, hex/raw Tailwind colours and lucide icons.

### Franchise uploads
15. The approve and reject buttons are shown with no clear signal of who may review. Reject without a reason fails only on the server.

## v2 decisions (Module 3)
- **Complaints list** (`/operations/complaints`): one page with view tabs **Complaints | Overview | Operations | Assets | AI insights**. Operations, Assets and AI open v2 dashboards at their own paths (`/operations/complaints/operations|assets|ai`), see "Leftover screens" below.
  - Status tabs Open (default) / Awaiting closure / Closed / All, with counts.
  - Filters: search, priority, category, department, state, SLA state, date range, and "Assigned to me".
  - Columns: complaint, ATM / franchise, issue, priority, owner, SLA time left, escalation level, status.
  - Bulk assign on the Open tab; CSV export from the server (`/complaints/export.csv`).
- **Overview** (`?view=overview`): the Management dashboard rebuilt on **live** data (`/complaints` pages). Filters are date range, 7/30-day presets and state; there is no project filter (not in the API).
  - Content: KPI cards linking to the filtered list, a breach alert, received/closed per day, open by state, needs attention, recurring issues, escalation load and turnaround (median, P90, within SLA).
- **Complaint record** (`/operations/complaints/:id`): header with status, priority, SLA and escalation badges, plus the actions Edit details, Assign / Reassign, Add action, Record resolution, Verify and close, Reopen and Export CSV.
  - Tabs:
    - Overview: issue, SLA, assignment and escalation chain with the next automatic level, and site and franchise data from the **real** Site Master (`/complaints/assets`).
    - Timeline.
    - Tasks & emails, from the workflow API.
    - Asset history: other complaints and maintenance tasks.
    - AI assist: read-only; "Use as an action" pre-fills Add action.
  - Field visit, spare part and vendor follow-up are recorded as real complaint updates (`/updates`) instead of browser-only lists.
- **Disputes** (`/operations/reconciliation`, `/failed-txns`, `/charge-back`): one Disputes page with tabs Failed transactions | Charge-backs.
  - Lists show only after the API load, so no mock rows flash.
  - Each row opens the v2 dispute record (`FtdRecord` / `CbRecord`).
  - Raising a dispute (`FtdForm`) and importing an NPCI / bank notice (`CbImport`) are v2 forms.
  - The persona switcher is kept in mock mode only (as in v1 it does nothing with a server).
- **Franchise uploads** (`/operations/franchise-uploads`): a review queue with tabs To review / Approved / Rejected / All, search, type filter, file download, a detail panel with history, and an Approve / Reject dialog (a reason is required to reject).
  - Only Super Admin, Admin, Sub-Admin and Operations Team see the review actions; others get a view-only notice.
- **Postal & courier**: **current screen, unchanged** in this pass. It is a six-tab hub (dashboard, inward, outward, address master, linked expenses, cheques) with create, edit, custody, status, approval and HRMS-expense flows. It needs its own full rebuild, so it was left whole rather than half-done.
- The same API calls and permission checks as the current screens: `useCanIn('Complaints')` + `opsCan('Complaint','Assign')`, workflow Tasks / Email rights from the server, `canCrmAct` for disputes, and reviewer roles for uploads.

## Needs your decision
- **Manual escalation**: the current "Escalate now", "Escalate via hierarchy" and "Run escalation check" are browser-only. v2 shows the automatic chain only. Should the backend add an escalate endpoint?
- **Complaint emails**: compose is a demo that never sends. v2 lists the emails the server logs (`/workflow/emails`). Should real compose be built?
- **Follow-up task from Add action**: browser-only today. Should the backend add task creation from a complaint?
- **Operations / AI dashboards**: now v2 screens but still browser-only / demo data (see Leftover screens). Should the backend add tasks / visits / vendors / spares and an AI model, or should they be removed?
- **Hardcoded values**: `NETWORK_ATM_COUNT 1284` and "Illustrative data" (old Management dashboard; v2 Overview no longer uses them). Cheques in custody in daak uses `SEED_CHEQUES`.
- **Project filter**: the complaints API has no project filter.
- **Postal & courier v2**: should it be scheduled as its own rebuild?

## Parity checklist (current app → v2)
| Current feature | v2 |
|---|---|
| **Complaints** | |
| Complaints list with status tabs and counts | Complaints › status tabs Open / Awaiting closure / Closed / All |
| Search, priority, category, department, state, SLA, date filters | Complaints list filters (same API query params) |
| "My complaints" / assigned to me | "Assigned to me" switch (`mine=true`) |
| Project filter | Not available (mock-only; API has no filter): needs decision |
| CSV export | Export (server `/complaints/export.csv`, Export right) |
| Bulk assign | Bulk select + Assign on the Open tab (Assign right) |
| Log complaint (`/operations/complaints/new`) | v2 `CreateComplaint.tsx` (all 5 sections, draft autosave, API register → assign → note → resolve/close) |
| Management dashboard | Complaints › Overview (live data) |
| Operations dashboard | v2 `OperationsDashboard.tsx` |
| Assets dashboard | v2 `AssetsDashboard.tsx` (Site Master in API mode) |
| AI insights dashboard | v2 `AiDashboard.tsx` (labelled demo in API mode) |
| Complaint 360: summary, SLA, priority, status | Record header + Overview tab |
| Edit details (Open only, reason) | Record › Edit details (`PATCH /complaints/:id`) |
| Assign / reassign with note | Record › Assign (`POST /:id/assign`) |
| Add update / action, sub-status, impact, evidence files, proposed fix | Record › Add action (`POST /:id/updates`, files via upload) |
| Field visit schedule / confirm / complete | Add action type "Field visit" (real update); schedule board was browser-only |
| Spare part / vendor dependency | Add action types "Spare part" / "Vendor follow-up" (real updates) |
| Record resolution (outcome, replacement, downtime) | Record › Record resolution (`POST /:id/resolve`) |
| HD validation and close, FR sign-off | Record › Verify and close (`POST /:id/close`) |
| Reopen with reason | Record › Reopen (`POST /:id/reopen`) |
| Timeline / history | Record › Timeline |
| Escalation level and chain | Record › Overview › Assignment and escalation (automatic levels) |
| Escalate now / via hierarchy / run check | Not available (browser-only today): needs decision |
| Tasks linked to complaint | Record › Tasks & emails (workflow tasks, Mark done) |
| Emails / compose | Record › Tasks & emails (server email log); compose needs decision |
| Repeat count / asset history | Record › Asset history (other complaints, stats) |
| Maintenance tasks (create, mark done) | Record › Asset history (`/complaints/maintenance`) |
| AI suggestion | Record › AI assist (read-only `/ai`, "Use as an action") |
| Site / franchise contacts | Record › Overview › Site and franchise (real Site Master) + "Open site" |
| Single complaint CSV | Record › Export CSV |
| **Disputes** | |
| Reconciliation hub | Disputes page (tabs) |
| Failed transactions list: search, status counts, funding, raised via | Disputes › Failed transactions |
| Failed transactions summary and CSV export | Disputes › Failed transactions (summary strip, Export) |
| Raise dispute (`/failed-txns/new`) and edit (`/:id/edit`) | v2 `FtdForm.tsx` (`FtdCreatePage` / `FtdEditPage`) |
| Failed transaction record (`/failed-txns/:id`) | v2 `FtdRecord.tsx` (all stages, maker-checker, responses, follow-ups, audit) |
| Charge-back list: stage counts, funding, overdue | Disputes › Charge-backs |
| Open ₹, overdue, due < 4 h, reminders today, next reminder | Charge-backs summary strip |
| 24 h response timer | Charge-backs "Response" column |
| Charge-back CSV export | Charge-backs Export |
| Import NPCI / bank notice (`/charge-back/new`) | v2 `CbImport.tsx` (email / file, AI extraction, editable preview) |
| Charge-back record (`/charge-back/:id`, `/:id/edit`) | v2 `CbRecord.tsx` (verification, evidence, finance review, submission, follow-up, reminders) |
| "Acting as" persona switcher | Kept in mock mode only |
| **Postal & courier** | |
| Dashboard, Inward, Outward, Address master, Linked expenses, Cheques | Current screen, unchanged (`/operations/daak`) |
| Address master (`/setup/address-master`) | v2, owned by the setup module (`modules/setup/workflow/AddressMaster.tsx`) |
| **Franchise uploads** | |
| Uploads list with status filter | Franchise uploads › tabs To review / Approved / Rejected / All |
| Search, type filter | Search + type filter |
| Download file | Download (authenticated) |
| Upload detail and history | Detail panel |
| Approve / reject with remark | Review dialog (reason required to reject, reviewer roles only) |

## Files
- `src/modules/service/routes.tsx`: routes; `nav` is empty because Service menu entries already exist in the shell.
- `src/modules/service/lib.ts`: shared types, SLA helpers, fetch helpers, meta/employee hooks.
- `src/modules/service/complaints/`: `rights.ts`, `dialogs.tsx`, `ComplaintsPage.tsx`, `Overview.tsx`, `ComplaintRecord.tsx`.
- `src/modules/service/complaints/`: also `CreateComplaint.tsx`, `OperationsDashboard.tsx`, `AssetsDashboard.tsx`, `AiDashboard.tsx`, `dash-ui.tsx`, `dash-data.ts`.
- `src/modules/service/disputes/`: `DisputesPage.tsx`, `shared.tsx`, `FtdForm.tsx`, `FtdRecord.tsx`, `CbImport.tsx`, `CbRecord.tsx`.
- `src/modules/service/uploads/FranchiseUploadsPage.tsx`.

## Gap review (2 Dec 2026): independent v1 ↔ v2 comparison, all closed
- **Complaints list** (`ComplaintsPage`, `Overview`, `list-tools.tsx`, `list-data.ts`):
  - Filters: Project multi-select, State multi-select, date presets (Today / Last 3 / Last 7 / Prior 7 / Last 30), quick filters (Needs attention / At risk / At risk or breached / Escalated), column filters (ATM, Owner, Sub-category).
  - Columns: sortable headers, a column chooser, an ATM ID link to the site, Site / State / Docket columns.
  - Export: the CSV is built in the browser with v1's exact columns.
  - Report mode (`?source=report`) is honoured, and the view-only note is back.
  - The Overview total uses `limit=1`, and the default range is written to the URL.
  - SLA breached now uses the live rule (open and past due).
  - Filters the API doesn't support run in the browser, over up to 5,000 rows, with a notice when the cap is hit.
- **Complaint record** (`ComplaintRecord`, `dialogs`, `record-*.tsx`):
  - `setLastOpened`, plus a not-found finder with the recent open complaints.
  - Customer and complainant card.
  - Escalate now / via hierarchy / Run escalation check.
  - Field visits: schedule, confirm, complete.
  - Compose email, plus links to the inbox, `/tasks/my/:id` and the asset record.
  - Follow-up task on Add action.
  - AI review / accept / confidence badges.
  - Last action status.
  - Resolution: redressal and outcome dates, the evidence tick, "Save progress".
  - Close rules as in v1: Resolved, redressal date, FR sign-off, HD validation.
  - Maker-checker for all roles.
  - Workflow card, and a reassign list limited to Ops/Admin staff.
  - Download errors now show a toast.
  - As in v1, visits, follow-up tasks, emails, the AI review and manual escalation are saved in the browser only (there is no backend endpoint).
- **Disputes and uploads:**
  - Reconciliation Overview tab: stage bars, the top-5 urgent charge-backs with countdowns, the overdue badge.
  - 6 next reminders.
  - ATM links to the site.
  - "Signed in as" line and a Retry alert.
  - Mock-mode reminder processor.
  - Uploads: CSV export, date range, search on FR ID / remarks / file name (in the browser, because the API lacks these).

## Leftover screens converted (3 Dec 2026)
All v1 screens under the Service paths now render v2 (DS) components; same paths, query params, endpoints, permissions and mock behaviour.
- **Log complaint** (`/operations/complaints/new`, `complaints/CreateComplaint.tsx`): all 5 sections, ATM typeahead with Enter-resolve, Site Master mapping, Complaint Master category auto-fill (component / department / priority / team / assignee), category SLA + due, escalation chain (server matrix with a server), attachments (photo / PDF 5 MB, video 25 MB), Open / Close (Close needs Complaint › Close), closure fields, reminder + linked task, draft autosave / Save draft / Cancel. API: register → assign → remark note → resolve + close; toast only after success (a warning if a follow-up step failed). Mock: v1 local complaint, workflow task / email, saveLink, audit.
  - With a server, the per-state **demo contacts** (complainant, FR mobile / email, SSM, RM, model / serial, project name) are **not shown**; Site Master facts (site, franchise, state, project ID, machine type, engineer, manager) are shown instead. Mock mode shows v1's fields.
  - With a server, a restored draft drops its attachments (a draft keeps only file names, which v1 then showed as attached but never uploaded). Mock mode keeps the names as v1 did.
- **Operations dashboard** (`complaints/OperationsDashboard.tsx`): every v1 panel and action. The user queue defaults to the signed-in user in API mode (v1 hard-coded "Paras Dubey"). Tasks / visits / vendors / spares remain browser-only, as in v1 (noted on screen).
- **Assets dashboard** (`complaints/AssetsDashboard.tsx`): every v1 panel, filter and the maintenance dialog. In API mode network size, projects and asset facts come from the Site Master (`NETWORK_ATM_COUNT 1284` and demo model / install data are not used).
- **AI insights** (`complaints/AiDashboard.tsx`): every v1 panel and action. In API mode a "Demo only" notice is shown: there is no server model, so recommendations and model figures are the sample set. Recurring patterns use the real period instead of v1's hard-coded 1–6 Oct.
- **Disputes**: `FtdForm.tsx` (raise / edit, reason required on edit), `FtdRecord.tsx`, `CbImport.tsx`, `CbRecord.tsx`, shared bits in `disputes/shared.tsx`. Records show only after a fresh server fetch in API mode (no mock flash); reason dialogs reset on open; actions are awaited and toast success only on success.
- **Address master**: owned by the setup module (`/setup/address-master`); the Daak tab stays the current screen with the rest of `/operations/daak`.

- Update 2026-12-03: the Daak register (/operations/daak, incl. its Address Master tab) is now a v2 screen owned by the operations module (see 04-operations.md).
