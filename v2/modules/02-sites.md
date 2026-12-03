# Module 2 · Sites & projects (site master, site record, projects)

Scanned 2 Dec 2026 from the code of the current app (`frontend/src/pages/masterdata/sites`, `masterdata/hub`, `projects`)
and the backend routes (`backend/src/modules/sites`, `projects`, `audit`). Rebuilt in `src/modules/sites/`.

## Issues found in the current UI

### Site Master (`/master-data/sites`)
1. The page opens with a 17-field filter form (6 columns of boxes) and Search / Reset / Download buttons, before any data. The list sits below it in a 65vh box, so the page scrolls twice.
2. Filters are not in the URL: back / forward or a shared link loses the view; nothing tells you a filter is on once you scroll.
3. "Download" appears twice (header "Export CSV" and the filter form "Download").
4. 30 columns at 11px, centred text, a "View" button on every row although the Site ID is already a link.

### Site Profile (`/master-data/sites/:siteId`)
5. Eleven equal-width tab buttons (Basic & Site, Project & Progress, Investment, Account, Payout, Legal, TIS, Engineer, Manager / RM, Custom Fields, History). Account / Payout and Engineer / Manager are split although they are worked on together.
6. The same site has a **second, separate record** under Projects (`/projects/active/:projectId`) with LOI, executive, dates, lifecycle, ownership and the completion steps again, and a **third page** for its activity and task history (`/projects/active/:id/audit`). Users jump between three pages and two breadcrumbs ("Master Data › Site Master" vs "Projects › Project Site Register") for one ATM site.
7. The History tab reads the Master Data audit only if the Master Data hub was opened earlier in the session (API mode): the tab is often empty.

### Projects (`/projects`)
8. `/projects` is a hub of three big tiles plus four count boxes that repeat the register's own numbers.
9. The register page stacks the AI overview, 7 summary tiles, 7 KPI boxes, 6 charts and a 12-field filter form above the list. The list (the daily job) is the last thing on the page.
10. Six paths (`/projects/active`, `complete`, `incomplete`, `closed`, `archived`, `other`, `other/closed`) are the same page with a preset status.
11. Row actions are five unlabelled icons plus a hover menu.

### Data
12. Demo / seed values (sites, people lists `ENGINEERS`, `MANAGERS`, `PROJECT_EXECUTIVES`, `deptUsers`) come from the shared data layer, the same in v2. No fake KPI tiles were found on the rebuilt screens. **Needs a decision**: engineer / manager / executive pickers use the fixed people lists in `@/data/network` and `@/data/siteInstallation`, not the employee directory from the backend.
13. TIS photos only count files (the files are not uploaded), same as the current app. Legal uploads send the file to `/files` but the legal PATCH does not carry the `fileId` (backend gap, unchanged).

## v2 decisions
- **Sites list** (`/master-data/sites`): MealJi list. Header: title + count, search, **Filters** dialog (all 17 current filters, limited by role as today), Overview (full access), Columns (Admin), Export CSV, Add site. A status tab strip that follows the role's part of Master Data: project status (Admin / Project), legal status (Legal), account mapping (Finance). Active filters show as chips. Filters, tab, page and rows per page live in the URL. Row click opens the site.
- **One page per ATM site** (`/master-data/sites/:siteId`, and the same page at `/projects/active/:projectId` and `/projects/archived/:projectId`): header with lifecycle + project status, a summary card (franchise, FR code, parent group, SMF, MF, team leader, ATM ID, project ID, LOI, location, completion), and tabs:
  - **Details**: basic and site details, investment (with all sites of the franchise), custom fields.
  - **Project**: consolidated pending modules, project details (LOI, site name / category, dates, edit), lifecycle (close / archive / restore), ownership (change), linked modules, completion dependencies, ownership and mapping history.
  - **Progress**: the 11-step pipeline with status / assignee changes (On Hold needs a remark).
  - **Installation**: the installation workflow at a glance (status, approval, current stage, 6 stages, photos to review), open or start the installation.
  - **Account and payout**: settlement account (map / change / approve / reject, settlement change request + decision, histories) and payout account (maker-checker).
  - **Legal**: LOI → Affidavit → Agreement → KYC → PVC, upload / verify / reject in sequence.
  - **TIS**, **Engineer and manager** (current + history of both).
  - **History**: one timeline (Master Data changes, project events, installation history, workflow events) with search, source and action filters and download; Tasks and emails; Mapping history.
  - Tabs follow the role exactly as today (`visibleTabs` / `canEditTab` from the current code). Roles without Master Data access reach the page only through Projects (`/master-data` stays blocked for them by `routeBlock`) and see Project, Installation and History only.
  - History for Admins loads the site's own audit (`GET /audit?entity=Site&ref=<siteId>`) instead of relying on the hub having been opened.
- **Projects list** (`/projects/active` and the other register paths): one list, lifecycle tabs with counts (the path picks the first tab, e.g. `/projects/incomplete`), search, pending-module filter, Filters dialog (franchise, MF, SMF, state, location, model, executive, created from / to), chips for chart drill-downs (completed in month, task age). Row icons: edit, activity, tasks, installation. "Insights" opens the KPIs, charts and AI overview (current screen at `/projects/ai-overview`). "Closed and archived" is `/projects/other`.
- `/projects` (hub of tiles) now goes straight to the list.

## Rebuilt 3 Dec 2026 (were still v1)
- **Master Data hub** (`src/modules/sites/hub/`, shared kit in `hub/kit.tsx`): `/master-data` and `/master-data/overview` → `MasterOverview.tsx`, `/engineers` → `EngineerMapping.tsx`, `/managers` → `ManagerMapping.tsx`, `/staff` → `StaffMapping.tsx`, `/categories` → `Categories.tsx`, `/legal-tracking` → `LegalTracking.tsx`, `/tis` → `TisRegister.tsx`, `/accounts` → `AccountMapping.tsx`, `/audit` → `AuditLog.tsx`.
- **Site installation** (`src/modules/sites/installation/`): `/projects/installation` → `InstallationList.tsx`; `/projects/installation/new`, `/projects/installation/:id`, `/projects/site-readiness/site-number` → `InstallationRecord.tsx` (new-installation search when there is no id, otherwise the record, keyed on the id).
- Projects › Insights (`/projects/ai-overview`) was already v2 (`ProjectsInsights.tsx`).

## Not rebuilt
- The ATM ID lookup component used by other modules (shared component, not a screen).

## Parity checklist (current app → v2)
| Current feature | v2 |
|---|---|
| **Site Master list** | |
| 30 columns by master access (project / finance / legal extras) | Same columns and access rules; Site ID cell also shows the ATM ID |
| Sr. No. column | Row position (Pagination); kept as "Sr. No." in the CSV |
| Admin column manager: add custom column, hide / show columns | Columns dialog (Admin), same shared store |
| 17 filters limited by role (search, Site ID, ATM ID, franchise, SMF, MF, TL, project type, plan, site type, account type, machine type, manager, engineer, project status, legal status, completion) | Search in header + Filters dialog with the same fields and role limits; status tabs; chips; all in the URL |
| Search / Reset buttons | Apply filters / Reset in the dialog; Clear in the tab strip |
| Export CSV + Download (needs Export or Download right; toast when nothing to export) | Export CSV, same rights, columns and file name |
| Add Site (Admin / Project Head / Project team) | Add site, same rule |
| Site ID link / View button | Row click |
| Pagination + page size | Pagination with rows per page (URL) |
| **New site** | |
| Identity, project, location and investment fields; franchise picker (FR tier) auto-filling state / district | Same fields, same picker and auto-fill |
| Validation (required, unique Site ID / ATM ID, ATM format, PIN, investment > 0) | Same, inline errors |
| Save draft (restored on return) | Save draft, same store |
| Submit → create → open the site | Create site → opens the site page |
| Access message for roles that cannot create | Same rule, empty state with back link |
| **Site Profile** | |
| Fixed franchise box (name, FR ID, parent group, SMF, MF, TL, Site ID, ATM ID, project ID, FR code, completion, project status) | Summary card + header badges (adds LOI and location) |
| Tabs by role (`visibleTabs`), edit by role (`canEditTab`) | Same rules; Account + Payout in one tab, Engineer + Manager in one tab, Investment + Custom fields under Details |
| Basic & Site: view, edit with validation, audit text | Details › Basic and site details |
| Project & Progress: step status / assignee, On Hold remark, auto installation / operational flags | Progress tab, same |
| Investment: edit, franchise total, sites of the franchise | Details › Investment |
| Account: map / change (reason), approve / reject (remark), settlement select (mock) or change request + approve / reject (API, maker-checker), settlement history, account history, masking | Account and payout tab, same |
| Payout: map / change, maker-checker request, approve / reject with remark | Account and payout tab, same |
| Legal: sequence, upload (PDF / image ≤ 5 MB), verify, reject with remark, file names | Legal tab, same |
| TIS: create / edit, "Other" name, photos count, verification, verified by, remarks, TIS step | TIS tab, same |
| Engineer / Manager: assign / change, type filter, history | Engineer and manager tab, same |
| Custom fields: edit values | Details › Custom fields |
| History: search, action filter, download, mapping history (accounts, engineers, managers) | History tab: Activity (search, source, action, download), Mapping history |
| Back button / breadcrumbs | Breadcrumbs (Sites or Projects) |
| **Projects hub** | |
| Tiles (register, installation, others) and counts (active, incomplete, pipeline, awaiting approval) | Removed; `/projects` opens the list (lifecycle counts in tabs); Site installation stays in the menu |
| **Project Site Register** | |
| AI overview, KPIs, 6 charts with drill-down | Current screen at `/projects/ai-overview`, linked as "Insights" |
| Summary tiles by lifecycle (click to filter) | Lifecycle tabs with counts |
| 12 filters + chips + clear all; filters in the URL | Search, pending module, Filters dialog; chips (incl. month / task age from drill-downs); URL |
| Path presets (complete, incomplete, closed, archived, other, other/closed) | Same paths, preset tab |
| Open in Master Data, Export (Export right), New site (Create right, not in report mode) | Export, Add site (also hidden when the role cannot open Master Data); the site page is the Master Data page |
| Row: view, edit (Edit right), activity history, task history, related modules (profile, installation, legal, finance account mapping, franchise network) | Row click; icons for edit, activity, tasks, installation; the other links are on the Project tab |
| Report mode (`?source=report` etc.) hides create / edit | Same (`useReportMode`) |
| **Project record** | |
| Consolidated status with links to modules | Project tab |
| Site identity, franchise mapping, contact, site, business details | Summary card + Project tab + Details tab |
| Edit LOI (unique), site name, category, start, target (`?edit=1`) | Project › Edit dialog; `?edit=1` still opens it |
| Change ownership (executive / owner, reason) | Project › Ownership › Change |
| Close / Archive / Restore with reason (Close right or Admin) | Project › Lifecycle |
| Integration (legal, agreement, onboarding, installation) | Project › Linked modules |
| Audit fields, completion dependencies, ownership and parent-group history | Project tab |
| **Project audit** (`…/audit`, `?tab=tasks`) | Redirects to History tab (Activity / Tasks and emails) |
| Activity: project events, Master Data audit, installation history, workflow events | History › Activity |
| Tasks (assignee, due, status, escalation, history) and emails | History › Tasks and emails |
| **Master Data hub (all pages)** | |
| Hub pages load sites only if another page loaded them first (often empty in API mode) | Each page loads what it needs (`useMasterLoad`) with Loading / error + Retry |
| Page tabs, search, filters, date filters, CSV download, pagination | Same tabs / filters / CSV columns and file names (kit `Tabs`, `TableBar`, `DataTable`) |
| Save draft / Submit forms, drafts restored | Same, same draft store (account numbers never stored in drafts) |
| Role rights (`useHubRights`: admin / project / finance / legal / full) | Same checks on every action |
| Overview: tiles (filtered by `routeBlock`), dept chart, pending, insights with stuck-days threshold, employee view, completion prediction, alerts + reminders | Same 6 tabs and tiles |
| Engineer / Manager mapping (4 tabs each), Staff mapping (4 tabs, approval dialog), Account mapping (3 tabs, masking) | Same tabs and dialogs; dialogs reset on open |
| Categories: tabs per category, Admin add / toggle | Same |
| Legal tracking: sequence check, upload (≤ 5 MB) / verify / reject / re-upload, legal report CSV | Same |
| TIS register: verify / reject with remark | Same |
| Audit log: filters, CSV | Same |
| **Site installation list** | |
| Tiles, KPIs, 4 charts with drill-down; filters q, fr, status, stage, st, approval, exec, history, item, aging (URL); chips + clear | Same, same query params; `?source=report` kept on links |
| Export (Export right); New installation (CRM roles, not in report mode) | Same rules |
| **New installation** | |
| Site / LOI / ATM search with suggestions, not-found message with Onboarding / Site Master links, auto-fetched site facts, running-installation guard, closed-site guard, start (executive, CRM executive, target date) | Same; start awaits the API and toasts only on success |
| **Installation record** | |
| Six-stage stepper; status banners; Info (reassign), Readiness / Equipment checklists (status, company name, photos, CRM verify / correction), Activation (Tech / Cash Live, dates, proof), Documentation, Final (validation, remarks, versions, history) | Same stages and fields; photo upload / review reuses the current `PhotoStrip` |
| Request correction, Submit to Admin, Approve & lock, Reject, Reopen, Reassign, item correction, version snapshot | Same dialogs; each resets on open |

## Gap review (2 Dec 2026) — independent v1 ↔ v2 comparison, all fixed
| Gap found | Fix |
|---|---|
| Projects hub counts incl. "Awaiting Admin approval" gone | `ProjectsInsights.tsx` (`/projects/ai-overview`): all counts incl. installations running / awaiting approval; list header shows "Awaiting approval (n)" |
| Summary tiles, KPIs, 6 charts, AI overview only on the old page | Rebuilt on Insights; every click opens the v2 Projects list with that filter |
| No control for "Completed in" month / task age | Both in the Filters dialog |
| "Open in Master Data › Site Master" button | "Site Master" in the Projects header |
| Row "Related modules" menu | Row menu: Site profile, Legal, Finance account mapping, Franchise network (`RowMenu.tsx`) |
| Address / PIN hidden on the record for roles without Master Data | "Address" fact shown for those roles |
| Master Data history only for Master Data roles | Shown to every role that opens the record |
| Admin history kept only the first changed field, dropped remarks | All changed fields + detail kept; CSV has Before, After, Source, Detail |
| Sr. No. column missing on screen | Back, fixed in the column manager |
| Investment allowed decimals / rounded | Whole rupees, digits only (`RupeeInput`) |
| Empty Projects list stuck on skeleton; site page stuck on Loading | `useSitesReady()` tells loading from empty |
| "Start installation" row link shown to every role | Only CRM roles (or when an installation exists) |
| "Add site" shown to Finance / Legal who can't add | Hidden unless Master Data access is full or project |
Kept as is: default 25 rows per page (MealJi standard; 10/25/50/100 to choose).

---

# Setup (`src/modules/setup/`)

Rebuilt 3 Dec 2026 from `frontend/src/pages/onboarding/SetupHub.tsx`, `pages/setup/*` and `pages/setup/workflow/*`. Same paths; `routeBlock` applies unchanged. No menu entries added (`nav = []`).

| Path | v2 file |
|---|---|
| `/setup` | `config/SetupHome.tsx` |
| `/setup/sla-rules` | `config/SlaRules.tsx` |
| `/setup/escalation-matrix` | `config/SetupHome.tsx` (`EscalationMatrixHub`) |
| `/setup/escalation-matrix/hierarchy` | `config/EscalationHierarchy.tsx` |
| `/setup/business-settings` | `config/SetupHome.tsx` (`BusinessSettingsHub`) |
| `/setup/business-settings/org-unit` | `config/OrgUnitList.tsx` |
| `/setup/email-templates`, `/new`, `/:code` | `workflow/EmailTemplates.tsx`, `workflow/EmailTemplateForm.tsx` (keyed on `:code`) |
| `/setup/hierarchy` | `workflow/Hierarchy.tsx` |
| `/setup/email-log` | `workflow/EmailLog.tsx` |
| `/setup/notifications` | `workflow/Notifications.tsx` |
| `/setup/address-master` | `workflow/AddressMaster.tsx` |
| `/setup/checklists` | `workflow/Checklists.tsx` |
| `/setup/workflow-audit` | `workflow/WorkflowAudit.tsx` |

## Data notes
- **Stored on the server (3 Dec 2026)** in API mode; without `VITE_API_URL` every screen keeps the current app's behaviour (sample rows / browser-local stores, with the banner or a "stored in this browser only" note). Server calls are in `config/api.ts`; every save / delete / status change awaits the server, shows the server's message (inside the dialog or as a toast), toasts success only on success, disables the button while in flight, then re-reads the list. Deletes go through a confirm dialog.

| Screen | Endpoint (backend) | Rights | Notes |
|---|---|---|---|
| SLA rules | `/setup-config/sla-rules` (GET list + `export.csv` + `/:code`, POST, PATCH `/:code`, DELETE `/:code`) | read: all staff; write: Super Admin / Admin | Target / warning are hours (numbers). Optional **workflow module** link: new workflow tasks of that module (when the caller gives no due time) are due after the target; one active rule per module. Rule code unique, locked after create. |
| Escalation matrix › Hierarchy | `/setup-config/escalation-contacts` (same shape, id `ESCC-nnn`) | same | Levels 1-5. Optional **workflow modules**: when the escalation job escalates an overdue task of that module to the contact's level, the contact (Active, with an e-mail) is added to the overdue e-mail. Hours per level stay in `/setup/hierarchy` › Escalation Matrix (`PATCH /workflow/config`), which the job already read. |
| Business settings › Organization units | `/setup-config/org-units` | same | Code unique + locked; name unique; parent = "Dexter India Ltd" or an existing unit, no loops; delete blocked while child units exist; a rename moves the children. Status editable. |
| Notifications › Schedules | `/setup-config/notification-schedules` (GET, `export.csv`, PATCH `/:key`) | same | Fixed keys `chargeback_franchise`, `chargeback_crm`. The chargeback reminder job sends `perDay` reminders spread evenly over the 24 h window (seeded from `CHARGEBACK_REMINDERS_*` env); the times are the reference schedule. |
| Address master | existing `/courier/addresses` (Dak desk, same rows as Outward Dak) | server: Postal / Courier rights | Edits need a reason and keep history; no delete, an address is deactivated (Active checkbox, Status filter). Duplicate check kept client-side. CSV is built in the page (no server export). |
| Installation checklists | existing `GET / PUT /installations/checklists` | PUT: Setup › Edit | The config installation records are scored against; saving PUTs both sections and refreshes the shared `checklistStore`. |

- Defaults: the first read of each `/setup-config` list inserts the current app's sample values once (a marker row prevents re-seeding after deletes). Every change is written to the audit log (`category: workflow`).
- Email templates, hierarchy, email log and workflow audit use the same data layer / endpoints as the current app; server actions await the API and toast success only on success.

## Changes vs the current app
- Dropped the hard-coded "Avg Resolution SLA 5.2h / 98.4%" card (no data source).
- Rule / unit codes are locked when editing (the current app let you type a new code and silently ignored it); the server refuses a changed code (`CODE_IMMUTABLE`).
- SLA target / warning are entered in hours (the current app stored free text such as "4 Hours"); escalation levels go up to 5, matching the server ladder.
- Write buttons are hidden for roles that cannot change the setting in API mode (Setup config: Super Admin / Admin).
- Required fields are enforced (the current app marked them but saved blanks).
- Escalation flow tree follows the active filters; filters live in the URL; deletes use a confirm dialog.
- `/work-management/workflow-tasks` (linked from the current Setup hub) is not under `/setup` and is not part of this module.

## Actions now wait for the server (3 Dec 2026)
The Sites screens used the current app's optimistic data-layer functions (store updated first, API call fired without
waiting), so v2 showed success even when the server refused. They now go through `src/modules/sites/actions.ts`, which
calls the same endpoint and body as the current data layer, awaits it, shows the server's message (inline in the dialog
or a toast), toasts success only on success, disables the button while in flight and then re-reads the server state
(`loadSite`, `refreshProject`, `refreshInstall`, `loadCategories`). The current function's pre-checks are kept. Without an
API (local demo) the current local functions still run.
- Site record › Details: basic / site details → `PATCH /sites/:id`; investment → `PATCH /sites/:id`.
- Site record › Progress: step status, On Hold (remark), assignee → `PATCH /sites/:id/steps/:key`.
- Site record › Account: map / change → `PUT /sites/:id/account`; approve / reject → `POST /sites/:id/account/decision` (+ step PATCH where the change sets one).
- Site record › Legal and Master Data › Legal tracking: upload / verify / reject / re-upload → `PATCH /sites/:id/legal/:doc` (+ legal step).
- Site record › TIS and Master Data › TIS register (verify / reject) → `PUT /sites/:id/tis` (+ TIS step).
- Site record › Engineer and manager, Master Data › Engineer mapping / Manager mapping → `PUT /sites/:id/engineer`, `PUT /sites/:id/manager` (+ engineer step).
- Master Data › Account mapping: approve / reject / map → `POST /sites/:id/account/decision`, `PUT /sites/:id/account` (+ account step).
- New site → `POST /sites`.
- Master Data › Categories: add → `POST /categories/:key`; activate / deactivate → `POST /categories/:key/:code/toggle`.
- Site record › Project: edit → `PATCH /projects/:siteId`; ownership → `POST /projects/:siteId/ownership`; close / archive → `POST /projects/:siteId/close`; restore → `POST /projects/:siteId/restore`.
- Installation record: checklist / documentation entry → `PATCH /installations/:id/entries/:stage/:key`; activation → `PATCH /installations/:id/activation`; final remarks → `PUT /installations/:id/final-remarks`; item verify / correction → `POST /installations/:id/entries/:stage/:key/review`; request correction → `POST /installations/:id/request-correction`; submit to Admin → `POST /installations/:id/submit`; approve / reject → `POST /installations/:id/decision` (Site Master re-read after approval); reopen → `POST /installations/:id/reopen`; reassign → `POST /installations/:id/reassign`.
- Already awaited before this change (unchanged): start installation (`POST /installations`), payout change request / decision, settlement change request / decision.

- Staff / team mapping (`hub/StaffMapping.tsx`, 3 Dec 2026): change requests are server change requests of type `staff-remap`. Raise uses POST `/franchises/:frId/requests` (Master Data full access; reason of at least 5 characters, effective date). The queue uses GET `/franchises/change-requests?type=staff-remap`. Decisions use POST `/franchises/change-requests/:id/approve|reject` (Admin / Super Admin; a reject remark needs at least 5 characters; maker-checker, so the requester cannot decide). On approval the server applies the remap with `remapParent` (mapping history keeps `approvedBy`), and the page reloads the network. The calls are awaited and server errors are shown in the dialog. With no backend, the hub store keeps working as before.

Still local or still on the optimistic v1 path:
- Custom field values and custom columns (`siteMasterStore`), legal file names shown in the table, hub drafts, stuck-stage threshold and reminders (`addReminders`): browser-local, no API.
- Installation photos (upload / review / delete) use the current app's `PhotoStrip` component, which still calls the optimistic `addPhoto` / `reviewPhoto` / `deletePhoto`.
- Account reject sends `{ decision }` only, as the current app does; the backend also accepts a `remark`.
