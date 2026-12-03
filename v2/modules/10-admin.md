# Module 10 · Access control, privacy, settings and reports (key `admin`)

Scanned 2 Dec 2026 from the code of the current app: `pages/governance/**` (security, privacy), `pages/setup/**`,
`pages/user/**`, `pages/reports/**`, `pages/operations/intel/Permissions.tsx`, and the backend `users`, `security`,
`rbac`, `opsperm`, `privacy`, `reports`, `workflow` routes. v2 code: `src/modules/admin/`.

## Issues found in the current UI

### Access control
1. **Users and permissions live in two places each.** Users & access (Governance) holds account status actions; per-user
   Operations rights (role mapping + overrides) live in Operations › Permissions. Role rights live in Governance › Roles &
   permissions, the Operations matrix in Operations › Permissions, linked by a note.
2. Users & access opens a "Manage" pop-up holding status, actions and a nested login-history grid. There is no user record
   page: devices, sessions and alerts of one person are on three other screens.
3. Every security screen opens with four big stat tiles and a blue note, then a grid. The tiles repeat what the filters show.
4. Governance is a hub of 17 tiles in upper case. Push notifications (Communication) sits in the same hub.
5. `/governance/security` ("Security policies & access controls") shows **hard-coded demo data** (made-up sessions,
   audit entries and policies). The real policy page is Security administration.
6. Removing an Operations override and resetting the Operations matrix use the browser's `window.prompt` for the reason.
7. Filters, page and search are lost on back/refresh (component state only).

### Privacy (DPDP)
8. DPDP is a dashboard plus seven pages reached from tiles; grievances, breaches and rights requests are lists hidden
   behind it.
9. Lists show big stat tiles above the grid; open records only through a small "Open" button.

### Reports
10. Reports & MIS is a hero banner (skyline photo), five category cards of links, a "Quick access" box repeating four of
    them, and a footer.
11. The 44 data reports the backend can run (`GET /reports`, `GET /reports/:id`) are **not reachable**: the hub's preview
    grid only opens for items with a `reportId`, and none has one. Schedules list them, but you cannot open them.
12. "Saved" always saves the fixed report `cash-reconciliation` with range "month", whatever you were looking at.
13. `data/reportsHub.ts` holds **made-up KPI strings** per category ("₹12.8 Cr settled", "1,284 partners", "98.7% ATM
    uptime") and sample rows for reports the server does not run (shown as preview data).
14. Backup & recovery: **the backend has no backup endpoints**. Runs, restores and sizes are demo records in the browser.

### Setup and user pages (not rebuilt, noted for later)
15. SLA rules (866 lines), escalation hierarchy (918), org units (847) and email templates are long single pages with
    their own forms; Setup, Business settings and Escalation matrix are tile hubs.
16. `/user`, `/user/my-account` and `/user/help-support` are tile hubs; v2 already has My account (`/account`).

## v2 decisions
- **Users & access** (`/governance/users-access`): one list (tabs All / Locked / Blocked or disabled / MFA not enrolled;
  role and status filters; search; CSV export). A row opens the **user record** (`/governance/users-access/:id`):
  header actions Unlock, Block/Unblock, Disable/Enable, Set default password, Reset MFA, Force sign-out (same rules as the
  Manage dialog, same reasons and one-time password dialog); tabs Overview, **Rights** (role action rights, data scope,
  Master Data access, Operations roles, effective Operations rights per module, per-user overrides with add/remove),
  Devices (approve/reject/deactivate), Sessions (end), Login history, Security events.
- **Roles & permissions** (`/governance/roles`) is the one place for every layer: tabs Action rights, Module rights, Data
  scope, Master Data, **Operations** (the §17 matrix, matrix overview, user → Operations role mapping, all overrides,
  access check, change history). `/operations/permissions` sends Admin/Super Admin there; other roles keep the current
  view-only screen (Roles & permissions is Admin-only by `routeBlock`, unchanged).
- **Security logs** as filterable lists with URL filters, date range and CSV: Devices, Sessions, Login history, Security
  alerts, Audit log. Stat tiles replaced by tabs with counts and a small fact line (policy values).
- **Security policy** (`/governance/security-admin`) is a settings page: side menu of sections, every field and limit kept,
  sticky apply bar listing the unapplied changes, Save draft (same browser key, so drafts carry over), Discard, Reset to
  defaults. **No policy behaviour changed**; only the layout.
- **Backup & recovery**: list + Run backup now + Restore (type RESTORE + reason). A warning says the records are demo
  data while the server has no backup service.
- **DPDP lists**: Privacy grievances, Data breaches and Rights requests are v2 lists (tabs, filters, date, CSV); rows open
  the current record pages. Rights requests are created and updated in v2 dialogs. Auto-escalation of overdue
  grievances still runs when the list is open.
- **Reports** (`/reports`): one catalogue list of 33 module registers + the data reports and financial sheets (tabs,
  category filter, search). Data reports open a **report view** (`/reports/view/:id`): date range (today, 7 days, this
  month, last month, financial year, custom), search, rows table, Export CSV (Reports › Export), Save view, Schedule,
  Open module. Live rows from `GET /reports/:id`; when the server does not run a report, sample rows are shown under a
  clear "sample data" warning (same fallback as the current preview).
- `/governance` (tile hub) redirects to Users & access; `/governance/security` (demo data) redirects to Security policy.

## Needs a decision
- **Backup**: no backend endpoints; the screen is a demo. Build the service or hide the page.
- **Reports sample data**: reports the server does not run show generated sample rows (marked). Remove them, or build
  the missing server reports (`kind: 'external'` in `backend/src/modules/reports/service.ts`).
- **Made-up KPI strings** in `data/reportsHub.ts › CATEGORIES` are no longer shown in v2.
- **Route overlap**: `/operations/permissions` is also in the Operations group. If the Operations module agent adds a v2
  route at that path, keep one (this module's redirect keeps the merge).
- Changing a user's role / employee link (`PATCH /users/:id`) has no screen in the current app; not added.

## Parity checklist (current app → v2)
| Current feature | v2 |
|---|---|
| **Users & access** stats (accounts, locked, blocked/disabled, MFA not enrolled) | List tabs with counts |
| Users grid: search name/ID/role, role / status / MFA filters, download | Search, role + status filters, MFA tab, Export CSV |
| Masked email and mobile in the user column | Same (PersonCell secondary line) |
| Manage dialog: status, failed attempts, MFA, live sessions, lock reason | User record › Overview + lock alert |
| Unlock / Block / Unblock / Disable / Enable (reason; min 3 chars for block/unblock/MFA in API mode) | User record header actions, same reasons and rules |
| Set default password → one-time password dialog with Copy | Same |
| Reset MFA, Force logout (ends live sessions) | Same |
| Per-user login history (filter by status, download) | User record › Login history |
| **Roles & permissions** · action matrix with highlight of changes, role search, "roles with X" filter, save, discard, download | Action rights tab, same |
| Module rights per module, capped marking, view-only for non-admins, reset to defaults (server reset), download | Module rights tab, same |
| Data scope per role, save/discard, download | Data scope tab, same |
| Master Data visibility (read-only, filter, download) | Master Data tab (search, export) |
| Link to Operations permission matrix | Merged: Operations tab |
| **Operations › Permissions** · matrix per module with spec wording, view-only for non-admin | Roles & permissions › Operations; non-admins keep the current screen at `/operations/permissions` |
| Matrix overview (all modules × roles) | Operations tab |
| User → Operations role mapping | Operations tab + user record › Rights |
| Per-user overrides: add (employee, module, effect, actions, reason), list, remove (reason) | Operations tab + user record › Rights (reason dialog replaces `window.prompt`) |
| Access check (employee × module × action) | Operations tab |
| Permission change history | Operations tab |
| Reset matrix to §17 defaults (reason) | Operations tab › Reset (reason dialog) |
| **Devices** · registry / pending tabs, platform / status / attestation filters, search, download | Devices list (tabs: registry, waiting for approval, rooted) |
| Approve (blocked for rooted when policy says so), Reject (reason), Deactivate (reason) | Same, also on the user record |
| Device stats + rooted-policy note | Fact line |
| **Live sessions** · status / role filters, date range, search, download | Sessions list (tabs Live / Idle / Ended / All) |
| Terminate one session / all of user (reason) | End / All of user (reason) |
| Idle timeout, second-system, token lifetimes note | Fact line |
| **Login history** · status / user filters, date range, search, download, location note | Login history list, same |
| **Security alerts** · kind / severity / status filters, date, download, recipients note | Alerts list (status tabs + filters) |
| Acknowledge, Resolve (note), Block user (reason; API: disables) | Same |
| **Security audit** · admin actions + login events merged, action / user / source filters, date, download, retention note | Audit log list, same |
| **Security administration** · every field, limits, pending-decision badges, MFA per role | Security policy settings page, same fields |
| Save draft, Submit & apply (validation, change list), Reset to defaults (confirm), last applied by/at | Save draft, Apply changes, Discard, Reset to defaults, header badge |
| **Backup** · stats, list with scope/status/type filters, date, download | Backup list + fact line |
| Run backup now (scope, note), Restore (type RESTORE + reason) | Same |
| Governance hub tiles | Sidebar links; `/governance` → Users & access |
| `/governance/security` demo view | Redirects to Security policy |
| **DPDP grievances** list: stats, SLA note, status/category/priority/department/escalation filters, date, download, Register, Open/Continue, auto-escalation | Privacy grievances list (status tabs), same filters, Register, row opens record, auto-escalation kept |
| Grievance register / record / workflow / communications | Current screens, unchanged |
| **Data breaches** list: stats, Rule 7 note, severity/status/source/board filters, date, download, Register, Open | Data breaches list, same |
| Breach register / record (containment, investigation, notifications, closure) | Current screens, unchanged |
| **Rights requests** list: stats, right/status/source filters, date, download, New request, Update (status + response) / View history | Rights requests list, New request dialog, row opens update/view dialog |
| DPDP dashboard (contact, timelines, module list), Consent, Retention & deletion, Vendors, My privacy | Current screens, unchanged |
| **Reports hub** · 5 categories of module links, search (`?q`), clear search | Reports catalogue (tabs, category filter, search) |
| Hub preview grid of a data report, Export CSV (Reports › Export), Go to module | Report view page (date range, search, Export CSV, Open module) |
| Scheduled exports: list, pause/resume, remove (reason in API mode), add (report, frequency, time, format, recipients) | Scheduled exports dialog (catalogue + report view), same rules |
| Saved reports: save current view, open, remove | Save view on the report view; Saved views dialog (open, remove) |
| Monthly TXNs, Monthly CBR MIS, charge-back, financial sheets, DLR2/DLR3, sheet records | Current screens, unchanged (opened from the catalogue) |
| Setup: SLA rules, escalation matrix / hierarchy, org units, business settings, email templates (+ new / edit / log), workflow hierarchy, notifications, address master, checklists, workflow audit, workflow tasks | Current screens, unchanged |
| User: profile, change password `/user`, `/user/my-account`, `/user/profile`, `/user/change-password` | New module `account/AccountPage.tsx`: profile from the session, same password rules (8+, upper case, digit, special, match), `/auth/password/change` in API mode, sign out. The v1 profile fields that were hard-coded (department, location, joined, manager, level, 2FA) and the local-only Edit profile are not carried over |
| Help centre `/user/help-support`, `/user/help-center`; tour `/user/tour` | `account/HelpPage.tsx` (search + category in the URL), `account/TourPage.tsx`. "Download manual" / article links were toast-only in v1 and are not carried over |
| Support tickets `/user/tickets` (status cards, date / status filters, export, new ticket, view + status update) | `account/TicketsPage.tsx` + `account/TicketRecord.tsx` on the new `/support` API (see Support tickets below). Without a backend the current screen is shown unchanged |
| Push notifications | Communication group, unchanged |

## Gap review (v1 vs v2, 2026-12-03)
Bugs fixed: override dialog shows success only on success; security events match the exact user id (U1 ≠ U10); sample reports anchor date presets to 14 Oct 2026 ("Sample data · as of …"); security policy disabled + "Loading from the server…" until the server copy loads (Retry on failure) — no overwrite before load; device CSV masked IMEI; saved `quarter` views map to "This quarter".
Features: user record login history / devices / sessions with search, status filter, CSV, paging (`LocalList` in shared.tsx); "MFA enrolled" tab; grievance status filter; breach status filter + Open / Critical-High open / Board overdue / Closed tiles; Roles master-data access filter + paging; schedules Next run + Created by; "Notifications broadcast" report → `/work-management/broadcast/all?source=report`.
Security: Audit Trail and User Access & Sessions reports restricted to Super Admin/Admin (routeBlock of /governance/security-admin + their v1 paths); Settlement & Payouts gated by routeBlock('/finance/payouts'); blocked reports hidden, unschedulable, and `/reports/view/:id` shows "You don't have access" without fetching. Users search matches only displayed (masked) values.
Unchanged by design: front-end role gating of users/devices/sessions (same as v1, backend enforces); backup is browser-only (banner).
Browser-verified: security policy, user record login history, reports catalogue; no console errors.

## Report screens rebuilt (module `reports`, 2026-12-03)
v2 code: `src/modules/reports/` (`routes.tsx` exports `routes`, `nav = []`; the catalogue at `/reports` stays in `admin`).
Same paths and query params as the current app (`pages/reports/routes.tsx`); `?source=report` is carried on View / ATM links.

| Path | Current app | v2 |
|---|---|---|
| `/reports/monthly-txns`, `/reports/txn-data-report` | `MonthlyTxnsReport.tsx` | `reports/MonthlyTxns.tsx` |
| `/reports/monthly-cbr`, `/reports/monthly-cbr-mis` | `MonthlyCbrMis.tsx` | `reports/MonthlyCbrMis.tsx` |
| `/reports/charge-back`, `/reports/chargeback-disputes` | `operations/ChargeBackDisputeList.tsx` | service module's `disputes/DisputesPage` (`kind="chargeback"`) |
| `/reports/financial` | redirect → `bs` | same (keeps the query string) |
| `/reports/financial/:report` (bs, axis-icd, ffm-eod, overage-deposit) | `financial/ReportPages.tsx` ReportList | `reports/financial/SheetPages.tsx` |
| `/reports/financial/:report/:recordId` (incl. sd / clf records) | ReportRecord | `SheetPages.tsx` |
| `/reports/financial/dlr2`, `/dlr3` and `/:atmId` | `financial/Dlr.tsx` | `reports/financial/Dlr.tsx` |
| `/reports/financial/sd`, `/clf` lists | finance SdList / ClfList | already the finance module's report lists (unchanged) |

- **Monthly TXNs** and **Monthly CBR MIS** have no server source in the current app (generated / hard-coded rows). Kept with every
  filter, Search / Reset, the "Add filter option" dialog (CBR), rows-per-page choices, all columns and the CSV / "Excel"
  download (Reports › Export, guarded), behind a **"Sample data — not saved to the server"** banner. Applied filters, page and
  rows per page live in the URL. As in the current screen, only ATM ID, denomination and minimum dispense narrow the CBR rows.
- **Financial sheets** read `GET /reports/sheets/:sheet` in API mode (loading, error + Retry, "Record not found"), and the
  browser store without a backend. Kept: tab strip, F.Y. / month chooser, deposit-date range, allowed-value filters, column
  letters, band headers, group row, search, per-column sort and filter, show / hide columns, export, pagination, notes, footers,
  attachment preview. Scope, date range and filters live in the URL.
- **View-only**: every `/reports/*` path is report mode in the current app (`useReportMode`), so "Add record", Update and Save
  never show on these sheets; v2 is view-only with the same "View-only report mode" badge. Editing these sheets would need a
  non-report path (none exists in either app).
- **DLR2 / DLR3** are browser-only in the current app (`data/reportsDlr`, no server call): kept behind the sample-data banner.
  The summary export is now gated by Reports › Export (the current grid exported without a check).

## Support tickets (module `account`, 2026-12-03)
The v1 page had 5 hard-coded tickets and kept new ones in component state. It is now a real feature.
- **Backend** `backend/src/modules/support/{model,service,routes}.ts`, mounted at `/support` for every signed-in user
  (Franchisee included). Ticket numbers `TKT-<year>-0001` (counter per year). Statuses Open, In Progress,
  Waiting on user, Resolved, Closed. Ticket types = the v1 list. Priorities High / Medium / Low with the v1 SLA (4h / 24h / 48h →
  `dueAt`; a reopen restarts the clock).
- **Who sees what**: the support desk (Super Admin, Admin, Sub-Admin) sees every ticket, writes internal notes, assigns
  (only to active desk users), changes any status and exports CSV on the server. Everyone else sees only their own tickets
  (someone else's ticket answers 404) and never sees internal notes or attachments added with them.
- **Requester rules**: close their own ticket from any status; reopen their own Resolved / Closed ticket within 7 days, with a
  reason (back to Open); no other status changes. A requester reply on "Waiting on user" moves the ticket to In Progress; a desk
  public reply on Open moves it to In Progress and records the first response. Closed tickets take no replies (reopen first).
- **Notifications** (in-app): new ticket → desk; desk reply / status change → requester; requester reply / close / reopen →
  assignee (else desk); assignment → assignee. Every write leaves a ticket history entry and an audit entry.
- **Attachments**: uploaded through `POST /files` (purpose `support-ticket`); only your own uploads can be attached;
  downloaded through `GET /support/tickets/:no/attachments/:fileId`, which applies the ticket's own access check.
- **v2 screens**: list `/user/tickets` (status tabs with counts = the v1 status cards; priority, type, assignee, "raised by
  me", created-date range, search, sort and paging in the URL; `?new=1` opens the New ticket dialog with the v1 fields +
  attachments). Export CSV: desk → server export with the same filters; others → their own tickets built in the browser.
  Record `/user/tickets/:ticketNo`: details, description, conversation with reply box (desk: internal-note switch), history,
  Assign / Change status (desk), Close / Reopen (requester). Every action waits for the server; success toasts only on success.
- v1 statuses "Pending" and "On Hold" map to "Waiting on user"; there is no data to migrate (v1 tickets were never stored).
