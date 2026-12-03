# Module 9 · People & communication (HRMS, team tasks, email, announcements)

Scanned 2 Dec 2026 from the code of the current app (`frontend/src/pages/hrms`, `tasks`, `email`, `broadcast`,
`work-management` and their route files) and the backend routes (`backend/src/modules/hrms`, `tasks`, `mail`,
`broadcast`, `employees/picker`, `files`). Rebuilt in `src/modules/people/`. `/my-work` (v2 `src/pages/MyWork.tsx`,
workflow tasks) is untouched; the screens here are the full team task management.

## Issues found in the current UI

### HRMS (`/hrms`, `/hrms/attendance`, `/hrms/leave`, `/hrms/expenses`)
1. `/hrms` is a hub of tiles that only links to the three screens.
2. Filters and tabs are kept in component state, not the URL: back / forward and shared links lose the view.
3. Expenses opens on an **Overview** of hardcoded numbers (256 claims, ₹8,72,450, donut charts) that never change with the data.
4. Expenses › **Payments** is a hardcoded disbursement register (VCH rows); nothing is read from or written to the backend.
5. Expenses › **Expense master** (heads list) lives only in local state: added or removed heads are lost on reload and never reach the backend.
6. A claim opens in a side drawer; there is no page (no link to share, no approval chain view).
7. Attendance falls back to `INITIAL_ATTENDANCE` mock rows in mock mode (not in API mode).

### Tasks (`/tasks`, `/tasks/my|today|daily|monthly|overdue|blocked|approval-pending`, `/tasks/command-center`, `/tasks/create`)
8. `/tasks` is a hub of tiles (my / today / overdue / blocked / approval pending) plus six workspace paths that are the same list with a preset.
9. Workspace and detail use a fixed persona (`CURRENT_EMPLOYEE` "Rahul Kumar", `VERIFICATION_TEAM`) in mock mode; the routine checklist is local only (empty in API mode).
10. An "AI risk score" column and sort are computed in the browser with made-up weights.
11. Command centre: the KPIs are real in API mode, but the "last month" trends (`LAST_MONTH`), the workflow list (`WORKFLOWS`) and the TSK-1048 "interventions" panel are hardcoded.
12. Create task: the linked-record picker is a hardcoded list of nine `ENTITIES`; reviewer / approver default to fixed names ("Priya Menon", "Meera Iyer"); the "future" check names a fixed date (06 Oct 2026).
13. "Send reminder" on a task only shows a toast; nothing is sent or logged.

### Email (`/email`, `/email/inbox|sent|drafts`, `/email/inbox/compose`, `/email/case/:trackerId`)
14. `/email` is a hub of tiles.
15. Mailbox is a three-pane layout with filters in a popover (account, department, status, date range, attachments, starred, priority, tracker, archived), all filtered in the browser over the first 5 pages per folder.
16. Compose has demo "AI" tools (canned replies, tone rewrite) and fake attachment sizes.

### Announcements (`/work-management/broadcast/*`)
17. Overview, all, scheduled, drafts, published and the approval queue are six pages for one list.
18. Create: `totalRecipients` is hardcoded to 319; the form is prefilled with fake defaults; audience "groups" are free-text labels mapped to the backend audience by keyword guessing (`toApiAudience`); the AI actions return canned text; "Edit" on a record only opens a blank create form.
19. Scheduled: "Reschedule" and "Cancel schedule" call the backend, which refuses a Scheduled broadcast (`LOCKED`); "Optimise to peak window" and the calendar filter are local only.
20. Overview "Send targeted reminder" only shows a toast.
21. Reports (`/work-management/broadcast/reports`): the KPI cards (4,892 reach, 86.2% read…), channel bars and department matrix are fixed sample figures; the date-range picker changes nothing.

### Case email, notices, push notifications
22. Case email (`/email/case/:trackerId`) reads four hardcoded sample trackers (`TRACKERS`) for the header, customer and related cases, even with a backend, so real record ids (CMP-…) show "not found". Documents only show a "demo attachment" toast.
23. Notices (`/notices`) is the same data as the bell notifications, on its own page.
24. Push notifications: create / activate / delete run in the background and report success before the server answers; delete uses the browser `confirm()`; no permission check in the page (the server needs Broadcast › Create / Edit).

## v2 decisions
- **Attendance** (`/hrms/attendance`): MealJi list for one day (date in the URL), stat cards (staff on roster, present, late punches, on leave / half day), status tabs, search and shift filter, punch in / out for the signed-in employee (HRMS › Create), **Mark attendance** dialog (HRMS › Edit, `POST /hrms/attendance/mark`), CSV export of the filtered day (as the current screen).
- **Leave** (`/hrms/leave`): one list with *Leave requests* / *Regularisations* views, status tabs (default Pending), type filter, "Only mine" for approvers, leave balance stats, approve / reject with remark (never your own), cancel own pending (and approved future leave, reason ≥ 3 chars), apply leave, regularise attendance, request details with history.
- **Expense claims** (`/hrms/expenses`): status tabs (Awaiting approval for approvers, All for others), search, segment / stage / source / month / mine filters, inline approve / reject, server CSV export; *Summary by head* view (`?view=summary`, from `/hrms/expenses/summary`) replaces the hardcoded overview. New pages: claim record `/hrms/expenses/:claimNo` (lines, receipts, approval chain, decide / edit / resubmit) and form `/hrms/expenses/new` and `/:claimNo/edit` (segment, any number of lines, receipt upload, declaration, save draft / submit). The fake Payments register and the local-only Expense master are dropped (see decisions).
- **Team tasks** (`/tasks`): one list with tabs: Open, Mine, Due today, Overdue, Blocked, Awaiting approval, To approve (mine), Created by me, Closed, All. Filters (priority, status, department, region, kind, sort) in the URL; the old paths open the matching tab (`/tasks/daily` and `/monthly` set the kind). Multi-select **bulk reassign** (Assign), server CSV export, links to the command centre and Create task. The AI risk score is dropped.
- **Task record** (`/tasks/my/:taskId`): lifecycle strip with SLA, a **Next step** bar that only offers what the backend allows (confirm assignment, start, put on hold, resume, submit for approval with evidence, approve / return — not by the assignee, close with blocker / approval checks), reassign, send reminder; tabs Overview, Evidence (upload to `/files` + verify / unverify + download), Comments (with @mention picker; mentioned people are notified), Dependencies (parent, blockers, waits-for, sub-tasks), History (audit).
- **Send reminder** is now real: it posts a comment that @mentions the chosen person (assignee, approver, reviewer or owner), so the backend notifies them and the audit trail records it.
- **Create task** (`/tasks/create`, `/tasks/new`): title, expected outcome, description, priority, department, kind; assignee / reviewer / approver from the employee directory (`/employees/picker`); due date in IST with 4h–7d presets and live TAT; parent task (open tasks), dependency note, linked record ID + name (free text instead of the fake list); attachments added as evidence after create; four templates; *Save and create another*.
- **Command centre** (`/tasks/command-center`): real KPIs only (tasks, overdue, awaiting approval, blocked, completion, SLA compliance, average TAT, open) for 24 h / 7 / 30 days, department and region filters in the URL, department × region matrix (closed / total, breaches, completion, SLA kept, average TAT), blockers by department linking to the tasks. Hardcoded trends, workflows and interventions dropped.
- **Email** (`/email/inbox`, `/email/sent`, `/email/drafts`): one MealJi list with folder tabs (Inbox, Starred, Sent, Scheduled, Drafts, Archived), unread count, server filters (search, status, priority, department, unread only) and pagination; bulk mark read / unread, star, archive / move to inbox, delete (trash) / discard drafts; star per row; case reference links to the case timeline. A message opens as a record (`/email/m/:mailId`): thread, attachments (download), reply / reply all / forward (existing composer), star, archive, mark unread, status and priority, delete. Drafts open in the composer.
- **Announcements** (`/work-management/broadcast` and the overview / all / scheduled / drafts / published / approval-queue paths): one list with status tabs and counts, read % and acknowledged %, search / priority / type, approve / request changes / reject (remarks needed except to approve; never your own), bulk approve, server CSV export, link to Reports. Record (`/work-management/broadcast/b/:id`): message, attachment, delivery details, read / acknowledgement stats, recipients (paginated, acknowledged filter, search), history, decisions, and Edit / Submit / Resubmit for the author. Compose (`create`, `assistant`, `b/:id/edit`): a real audience picker (all staff, all franchisees, staff roles, departments, franchisees by state, franchise IDs) sent as the backend audience; channels, instant or scheduled (IST), acknowledgement, approval level, attachment upload, live preview; Save draft or Submit for approval. The recipient count comes from the server on save.
- **Case email** (`/email/case/:trackerId`, `caseEmail/CaseEmail.tsx`): header (status, title, Send email, Open record, Refresh), key facts, tabs Overview / Activity / Email / Documents / Tasks / SLA / Customer / Related cases. With a backend: `GET /mail/cases/:refId` (own linked mails + workflow system emails), the linked complaint `GET /complaints/:id` for facts, SLA (response, resolution due, SLA state), customer (franchise, ATM, state, raised by, Open site) and related cases (other complaints at the same ATM), linked tasks `GET /tasks?entityId=`. Attachments download through `/files/:id/download`. Mails open in the v2 mailbox (`?m=`). Send / Compose need Email › Create and open the v2 composer with `?tracker=&module=Case`. Without a backend: the current app's local mailbox, sample trackers and task store, as before. Keyed on the URL id.
- **Announcement reports** (`/work-management/broadcast/reports`, `broadcast/BroadcastReports.tsx`): all numbers computed from `GET /broadcasts` (read / ack counts per announcement from the server): reach, average read rate, mandatory-ack rate, channels used, department matrix (read / ack rate, health badge; click a row to filter) and the performance log (row opens the record; "View all in the list"). Date range (7 / 30 days, quarter, year, all) and department (incl. franchisees) are real filters kept in the URL (`?range=&dept=`). Export report = server CSV (Broadcast › Export). Without a backend the current screen is shown.
- **Notices** (`/notices`, `/work-management/broadcast/notices`, `notices/NoticesRoute.tsx`): open the v2 Notifications page (`/notifications`, the rebuilt Notices page, Module 1). Without a backend the current Notices page is shown (the v2 page reads `/notifications` only).
- **Push notifications** (`/governance/push-notifications`, `/push-notifications`, `push/PushNotifications.tsx`): stat cards (active, scheduled, expired, all), search + status + audience filters in the URL, campaigns table (row or eye opens the dashboard preview with org units / departments / designations), Activate / Deactivate and Delete (confirm dialog) for Broadcast › Edit, Create dialog for Broadcast › Create (same fields and defaults, link / bullet / numbered helpers, to date ≥ from date). Each action awaits the server (`/broadcasts/push…`) before the success message, then reloads. Without a backend the current local store is used.
- `/hrms` → attendance, `/tasks` hub → list, `/work-management` → tasks, `/email` → inbox.

## Not rebuilt (current screens, unchanged)
- Email composer (`/email/inbox/compose`, with `?reply=`, `?replyAll=`, `?forward=`, `?draft=`, `?tracker=`), which v2 links to with server mail ids.

## Needs a decision
- **Expense payments** (disbursement register): there is no backend; dropped from v2. Needs `/hrms/expenses/payments` (or a finance payout link) before it can come back.
- **Expense master** (heads): no backend; the 24 heads are kept as form options. Needs a master endpoint if heads must be edited.
- **Announcement reschedule / cancel**: the backend refuses changes to a Scheduled broadcast (`LOCKED`), so v2 offers none. Needs a backend action if wanted.
- **Linked record on tasks**: free-text ID + name (the current list of nine entities was fake). A real lookup (franchise / site / ATM / tracker) needs a search endpoint.
- **Mailbox filters** account, date range and "has attachments" were browser-side over partial data; the backend has no such filters. Dropped until the API supports them.
- **Case email facts for non-complaint records**: only complaints (CMP-…) have a server record with facts / customer / related cases; other refs show the linked emails, timeline, documents and tasks only. The current app's sample trackers are not shown with a backend.
- **Report "Average delivery time"** card (1.8 sec, sample) is dropped: the server does not record delivery time. Per-department read rates use the announcements reaching each department (deliveries are not stored by department).
- AI features (task risk score, mail AI tools, broadcast AI assistant / translate) were canned text and are not in v2.

## Parity checklist (current app → v2)
| Current feature | v2 |
|---|---|
| **Attendance** | |
| Day register with stats, status filter, search, shift | Same, date / status / shift / search in the URL, stat cards |
| Punch in / punch out (Create) | Header buttons, same rights |
| Mark / correct attendance (Edit) | Mark attendance dialog (`POST /hrms/attendance/mark`) |
| Export CSV | CSV of the filtered day (same columns as today) |
| **Leave** | |
| Leave requests and regularisations lists | One page, two views (`?view=reg`) |
| Approve / reject with remark, own requests blocked | Same; own rows say another approver decides |
| Cancel (reason ≥ 3 chars) / cancel regularisation | Same rules (pending, or approved future leave) |
| Apply leave (type, dates, half day, reason) | Apply leave dialog with live day count |
| Regularise (date, in / out IST, status, reason) | Regularise dialog |
| Leave balance | Stat tiles per type |
| **Expenses** | |
| Claims list by status / stage / segment / month / source / search | Tabs + filters in the URL |
| Approve / reject stage-wise (Admin / Finance stage rules, no self-approval, reject needs remark) | Same, inline and on the record |
| Claim drawer | Claim record page with approval chain |
| New claim (office / field / other, lines, receipts, declaration, draft / submit) | Claim form page (create and edit) |
| Edit / resubmit own Draft or Rejected claim | Edit and Resubmit on the record |
| Summary by head | Summary view from `/hrms/expenses/summary` + CSV |
| Export CSV | Server export |
| Overview KPIs and donuts (hardcoded) | Dropped (fake) |
| Payments register (hardcoded) | Dropped (no backend, see decisions) |
| Expense master (local only) | Heads kept as form options |
| **Tasks** | |
| Hub tiles my / today / overdue / blocked / approval pending | List tabs; old paths open the tab |
| Daily routine / monthly workspaces | `/tasks/daily`, `/tasks/monthly` = list filtered by kind |
| Filters and sorting | Priority, status, department, region, kind, sort in the URL |
| Bulk reassign (Assign) | Selection bar → reassign dialog (employee picker, reason) |
| Export CSV | Server export |
| Task detail: lifecycle actions assign / start / hold / resume / submit / approve / return / close | Next step bar with the backend rules |
| Reassign | Header button (Assign) |
| Evidence upload, verify, download | Evidence tab |
| Comments with @mentions | Comments tab + mention picker |
| Dependencies, sub-tasks, blockers | Dependencies tab |
| Audit trail | History tab |
| Send reminder (toast only) | Real: @mention comment, notified and logged |
| AI risk score | Dropped (made-up) |
| Create task: all fields, TAT presets, templates, attachments as evidence, save and create another | Same; people from the employee directory |
| Create task: fixed entity list | Free-text linked record ID + name |
| Command centre KPIs, period, department / region filters, matrix, blockers | Same, real data only |
| Command centre trends / workflows / interventions (hardcoded) | Dropped |
| **Email** | |
| Folders inbox / sent / drafts (+ starred, archived, scheduled filters) | Folder tabs (server folders) |
| Unread count | Badge and Inbox tab count |
| Status, priority, department, unread filters | Server filters in the URL |
| Account, date range, has-attachments filters | Dropped (no API filter; see decisions) |
| Read pane, thread | Message record with the thread |
| Reply / reply all / forward / continue draft | Existing composer, linked with server ids |
| Star, archive, status, priority, mark unread, delete / discard | Record actions + bulk actions |
| Case tracker link | Link to `/email/case/:refId` |
| Case page: facts, Send email, tabs Overview / Activity / Email / Documents / Tasks / SLA / Customer / Related cases | Case email page, same tabs; real complaint data with a backend |
| Case documents (demo toast) | Real download when the attachment has a file |
| Case "not found" with link back to inbox | Same (no backend); server error state with Retry |
| Compose (incl. schedule send, attachments) | Existing screen, unchanged |
| **Announcements** | |
| Overview / all / scheduled / drafts / published / approval queue | One list, status tabs with counts; paths preselect the tab |
| Read % / acknowledged % | List columns and record stats |
| Approve / reject / request changes, bulk approve, author cannot decide | Same, with remarks rules |
| Export CSV | Server export |
| Create with audience, channels, schedule, ack, attachment, preview | Compose page with a real audience picker |
| Edit (opened blank create) | Real edit of own Draft / Changes requested / Rejected, then resubmit |
| Recipients and who acknowledged | Recipients tab (search, acknowledged filter) |
| Reschedule / cancel schedule (refused by backend) | Not offered (see decisions) |
| Reports: KPI cards, channel bars, department matrix (sample figures) | Computed from real announcements |
| Reports: date range, department filter | Real filters in the URL |
| Reports: performance log, "View all in master list" | Performance log (all rows, opens record) + View all |
| Reports: Export report (Broadcast › Export) | Server CSV, same right |
| Notices (`/notices`, `/work-management/broadcast/notices`) | v2 Notifications page (current page without a backend) |
| **Push notifications** | |
| KPI cards (active, scheduled, expired, total) | Stat cards |
| Search, status, audience filters | Same, in the URL |
| Table: S.N., campaign + title, description, audience + org units, schedule, status | Same columns (+ priority badge) |
| Preview dossier | Preview dialog (row click or eye) |
| Activate / deactivate | Same, awaits the server (Broadcast › Edit) |
| Delete (browser confirm) | Confirm dialog, awaits the server (Broadcast › Edit) |
| Create (name, title, description with link / bullet / numbered, org unit, department, designation, audience, from / to) | Create dialog, same fields and defaults (Broadcast › Create) |

## Gap review (v1 vs v2, 2026-12-03)
- Tasks: linked complaint/maintenance/workflow task records; linked-record links; rule-based risk (column, sort, at-risk banner, record card — no "AI" label); KPI tiles; due filters (IST); browser CSV export; monthly + team-leader cards; `?create=1` quick create; evidence whitelist/20 MB/drop zone; SLA bar; @mentions; server parent picker; command-centre bulk reassign; legacy `?tab=` mapping; select-all skips closed; clearable kind filter; real parent row.
- Broadcast: audience filter, Scheduled tab includes Approved, filtered CSV export (Export right); Reschedule/Cancel shown disabled once scheduled (server 409 LOCKED). Route fix: `/work-management/broadcast` is now a parent route with an index child — v1 mounts a layout+index there that outranked the plain v2 route and showed the v1 overview. `/broadcast` redirects to it.
- HRMS: legacy expense `?tab=` links; Overview (tiles, donut, top heads); my-claims cards; approval tab count; Payments links to Finance › HR payments; Expense master (browser-stored, editable, warnings only); head + employee-type report filters; claimant card; summary status filter; Clear keeps view; view-only banners; Leave tab counts, Clear keeps view, regularisation cancel = confirm (API has no reason).
- Email: `?m=` opens in place; `/email/inbox/compose` + full compose dialog; Assigned/Mentions/Follow-ups (browser approximations, follow-ups in localStorage); date/attachment/tracker filters over latest 200; sort + compact rows; rule-based assistant; More menu (follow-up, create task via POST /tasks, print); read/unread toggle; related-record panel; Clear/selection/draft-delete/star fixes.
- Server limits: no task due/assignee/risk filters or filtered export; no broadcast audience filter; one mailbox per user; no mail link PATCH; no expense "paid" field.
- Leftovers (2026-12-03): case email, announcement reports, notices and push notifications converted (see decisions). Files: `caseEmail/CaseEmail.tsx`, `broadcast/BroadcastReports.tsx`, `notices/NoticesRoute.tsx`, `push/PushNotifications.tsx`.
Browser-verified: tasks list/record/quick create, broadcast list + scheduled, expense overview, compose; no console errors.
