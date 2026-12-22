# Module 4 · Cash & ATM operations (CBR, cash loading, EOD, ALF, statements, TDS, transaction data, RP rolls, HAMP)

Key `operations`, code in `src/modules/operations/`. Scanned 2 Dec 2026 from the current app's code
(`pages/cbr/*`, `pages/operations/*` except recon2/, daak/, complaints and franchise uploads) and the backend
modules `cbr`, `cashloading`, `eod`, `alf`, `forecast`, `wla`, `tds`, `txndata`, `opsintel`, `opsperm`.
The v2 screens reuse the current data layer as-is (`@/data/cbr`, `@/data/cashLoadingRegisterStore`, `@/data/eodStore`,
`@/data/workflow`) and the EOD rights helpers (`@/pages/operations/eod2/access.ts`, `flow.ts`: plain logic, no UI),
so API calls, validations, maker-checker and permission checks are exactly the current ones.

## Issues found in the current UI

### Navigation and hubs
1. Operations opens a hub of 18 big tiles plus a "Quick access" list that repeats 8 of them. Tile badges are hard-coded text, not data ("16 Reports", "8 Reports", "7 Reports", "19 Reports", "3 Modules").
2. CBR is three levels deep: Operations hub → CBR hub (3 tiles: overview, cash replacement management, new CBR) → the list. Cash loading is the same (4 tiles). EOD has its own hub of 4 tiles. The daily queues ("to verify", "to approve") are only visible as KPI cards on hubs that do not open the list.
3. The same screens are mounted under several paths (`/cbr` and `/operations/cbr`, `/operations/eod/crm` and `/operations/crm-eod`, cash loading `register`/`list`/`data`/`edit`), and `pages/complaints/routes.tsx` re-declares many operations routes (EOD, cash loading, WLA, TDS, txn data).
4. EOD work is split over three pages that show the same records: the EOD master, the exception review queue and the hub KPIs.

### Lists and records
5. Filters, tab and page are component state: back/forward and shared links lose the view. Status pills use mixed colours (orange "Returned", blue "Pending approval", purple types) with no single vocabulary.
6. The CBR / cash loading record opens in place of the list (`?record=`), with a "Back to list" button and eight stacked panels (identification, cash, trail, acknowledgement, documents, document history, modification log, status trail, tasks/emails).
7. Help texts quote spec section numbers and UAT numbers in the UI ("§3.2 / §19.1", "UAT 9", "Operations §17").
8. Money is typed into raw number inputs; dates are shown as dd/mm/yyyy in some screens and "24 Nov 2026, 10:15 am" (12-hour) in others.

### Data shown that is not real
9. **Daily CBR (mobile)** (`/cbr/mobile`) reads `mobileStore` seeded with demo rows and saved only in the browser; it never calls the API.
10. **Cash loading overview** (`/operations/cash-loading/overview`) is built on `INITIAL_LOADING_RECORDS`, a generated 32-row demo sheet (`cashLoadingRegisterStore.ts`), not the cash loading master.
11. The cash loading "Balance" formula (opening + loading − withdrawal) is marked provisional in the code and on screen: needs Finance / Operations sign-off.
12. The ₹40,000 counter-slip rule is configured as "at least ₹40,000"; the screen says the exact reading is still pending (spec §5.3.3).

## v2 decisions
- **CBR register** (`/cbr`, `/operations/cbr`, `/cbr/replenishment`, `/operations/cbr/replenishment`): the hub is replaced by the list itself. Tabs are the workflow queues with counts: All, Pending verification, Pending approval, Returned, Approved and locked, Rejected, Draft. Search, franchise and date range live in the URL. Header: Datewise CBR and CBR EOD summary links (the old hub tiles), Summary, Export CSV, New CBR.
- **Cash loading register** (`/operations/cash-loading` and `/register`, `/list`, `/data`): the same list on the cash loading master, with Overview and ALF register links and the provisional balance column.
- **Summary** dialog (replaces the hub KPI strip, "MIS summary by funding model" panel and the data-separation panel): a funding model must be picked (no combined total), figures from that master only, CSV export, and the separation rule in one plain note.
- **Record** (same link `?record=ID`): MealJi record page with breadcrumbs, status in the header and every action as a header button (Edit and submit / Correct and resubmit, Verify, Approve and lock, Return for correction, Reject, Controlled correction). Tabs `Details · Documents · History` (`?view=`). Maker-checker, returned and rejected notes are alerts at the top.
- **Entry form** (`/new`, `?edit=`, `/edit/:id`): two cards (ATM and franchise from the masters; cash details with ₹ inputs), documents card, then Save draft / Submit (authorised entry) / Submit as franchise in the header. Submit opens the bilingual acknowledgement. `/operations/cash-loading/:id` now opens the record (it has Edit when the record is still editable) instead of a form that refused locked records.
- **EOD** (`/operations/eod`, `/cbr/eod`, `/operations/eod/crm`, `/operations/crm-eod`, `/operations/eod/exceptions`): one list for Routine and Cash audit EODs. Tabs are the daily queues: To verify (default), Exceptions, Returned, Docket/OTC/vault, Awaiting approval, Approved, Rejected, Exception decisions, All. The exception queue keeps its Clear / Return buttons on the row. `/operations/eod/exceptions` opens on the Exceptions tab.
- **EOD record** (`/operations/eod/record/:id`): progress steps, request, counter slip and rule, docket and OTC link, openings table, cash acknowledgement, corrections, timeline; right column with the mandatory record check and audit trail. All actions in the header.
- **EOD history** (`/operations/eod/overview`): ledgers as tabs (CBR history, Cash loading history, Daily compliance) with the same `?ledger=&q=` deep links used by the record page.
- **Raise EOD** (`/operations/eod/crm/new`, `/operations/crm-eod/new`): one page, type switch, ₹ inputs, rule popup before submit.
- Spec / UAT numbers are kept out of the UI text. Dates show as "24 Nov 2026", times IST 24-hour, money "₹1,24,560".
- Every operations screen is now a v2 screen (third pass, 3 Dec 2026). Only `/operations/permissions` (admin module) and reconciliation (service module) live elsewhere.

## Needs a decision
- **Operations hub** (`/operations`): it is a directory of 18 tiles with fake badge counts. Proposal: drop it once the v2 sidebar lists every operations screen (it is the only place that links Site expenses, BM cash forecast, AI overview and Masters today). Left unchanged until the menu covers them.
- **Mobile CBR demo data** and **cash loading overview demo sheet** (issues 9–10): wire them to the API (backend has `/cbr/daily`, `/cash-loading/records`) or retire them. Not touched.
- **Cash loading balance formula** and **₹40,000 rule reading** (issues 11–12): business sign-off.
- Reconciliation pages under `pages/operations/` root (`ReconciliationHub`, `FailedTxnsDispute*`, `ChargeBackDispute*`) were treated as part of the reconciliation group (recon2 owner) and left unchanged.

## Files
- `src/modules/operations/routes.tsx` (routes + nav), `shared.tsx` (formatting, status pill, reason dialog, acknowledgement block, mini table)
- `cash/kinds.ts`, `cash/CashRegister.tsx`, `cash/CashRecord.tsx`, `cash/CashForm.tsx`, `cash/docs.ts`
- `eod/common.tsx` (rights hook, NCR / Perto dialog, roles dialog), `eod/EodList.tsx`, `eod/EodRecord.tsx`, `eod/EodForm.tsx`, `eod/EodHistory.tsx`

## Parity checklist (current app → v2)

### CBR and cash loading
| Current feature | v2 |
|---|---|
| CBR hub `/cbr`, `/operations/cbr`: tiles (CBR overview, cash replacement management, new CBR) | Replaced by the CBR register; "Datewise CBR" link (→ `/cbr/consolidated`), New CBR button |
| CBR hub: funding chip "Full Funding only · CBR Master" | Header badge "Full Funding only" |
| CBR / cash loading hub KPIs (pending verification, pending approval, returned, approved and locked, approved amount) | Tab counts + "Approved … amount" in the filter bar |
| MIS summary by funding model (model selector without "All", 7 figures, CSV) | Summary dialog, same figures and CSV |
| Data separation rule panel (show / hide) | Note inside the Summary dialog |
| Cash loading hub tiles (overview, register, new entry, ALF register) | Register header: Overview link, ALF register link, New cash loading |
| List tabs All / Pending verification / Pending approval / Returned / Master (approved & locked) / Rejected / Draft with counts | Same tabs with counts (in the URL) |
| Search (record ID, ATM ID, site ID, franchise, franchise ID) | Same, debounced, in the URL |
| Franchise filter, from / to date, reset | Same, in the URL; Clear |
| Funding model locked chip | Header badge |
| Columns: record, date, ATM, site, franchise, form, amount, daily indent, withdrawal, balance* (CL), status + locked, channel, View | Same columns (ATM and site in one cell); row click opens the record |
| Export CSV (all columns incl. trail names) | Same file and columns |
| New CBR / New cash loading (create rights `canCreateRole`) | Same button, same check |
| Pagination with page size | Pagination with rows per page (URL) |
| Load error with Retry (API mode) | Error state with Try again |
| Record via `?record=ID` | Same link; record page |
| Record actions: Edit & submit / Correct & resubmit, Verify (CRM), Approve & lock, Return for correction, Reject, Controlled correction, with role gates | Same actions and gates, header buttons |
| Maker-checker warning, returned note, rejected note | Alerts at the top |
| Identification panel (12 fields), cash details panel (incl. opening and provisional balance for CL) | Details tab |
| Submitted / verified / approved table, acknowledgement record (version, language, by, time, text) | Details tab |
| Documents: list, Replace, Delete, Upload, reason required when locked, Admin-only on locked records | Documents tab, same rules |
| Document history; modification log; status and approval trail; workflow tasks and emails | Documents tab (history); History tab |
| Return / Reject reason dialogs (mandatory reason) | Same |
| Controlled correction dialog (field, old value, new value, reason) | Same |
| Form: ATM ID with datalist of allowed sites, funding-model check and error, master fields read-only, form name, date, last date (with last approved hint), amount, daily indent, withdrawal, opening + provisional balance (CL), remarks | Same fields and checks; ₹ inputs |
| Form: documents upload (POST /files in API mode) and remove | Same |
| Save draft; Submit (authorised entry); Submit as franchise; bilingual acknowledgement popup with language and "I agree" | Same |
| Form guards: record not found, not editable, role cannot create | Same, as empty states with a next step |
| `/operations/cash-loading/edit`, `/edit/:id`, `/register/new` | Same form |
| `/operations/cash-loading/:id` (form) | Opens the record (Edit there when allowed) |
| Datewise CBR `/cbr/consolidated`, daily CBR `/cbr/consolidated/daily/:id` | `cbr/Consolidated.tsx`, `cbr/DailyCbr.tsx` (see third pass) |
| CBR EOD summary `/cbr/eod-summary` (uploads tracker, last counter cleared, record clear) | `cbr/EodSummary.tsx` (see third pass) |
| Daily CBR mobile `/cbr/mobile` | `cbr/MobileCbr.tsx`, demo banner (see third pass) |
| Cash loading overview `/operations/cash-loading/overview` (filters, add row, CSV) | `cash/CashOverview.tsx` (see third pass) |

### EOD
| Current feature | v2 |
|---|---|
| EOD hub `/operations/eod`: KPIs (pending verification, exception review, docket→OTC→vault, awaiting approval, NCR / Perto marks this month) | EOD list tab counts; marks this month on EOD history |
| EOD hub tiles (EOD master, monthly EOD, exception review, history) | EOD list tabs; header links Monthly EOD and EOD history |
| Mark EOD done (NCR / Perto) dialog (search, site, date ≤ today, remarks, ledger note) | Same dialog on EOD and EOD history |
| Raise EOD (CRM exceptional) button (create right) | Same |
| Role permission table (§17) | "Who can do what" dialog |
| EOD master filters: search, type, funding, stage, category, from, to; stage KPI cards as filters | Same filters (URL) + stage tabs |
| EOD master columns incl. CRM-raised flag, rule result, docket, OTC, openings, stage, next action | Same |
| Export EOD CSV (export right) | Same |
| Exception review tabs: open, returned, decision history; Clear / Return with justification; maker-checker disable | EOD tabs Exceptions, Returned, Exception decisions; same row buttons and dialog |
| Counter-slip rule note | Alert on the exception tabs |
| No access message (view right) | Same check, "No access" state |
| Record: stepper, next action, status chips | Progress steps card + header badges |
| Record actions: Clear exception, Return to franchise, Verify → docket, Return for correction, Reject, Record opening, Verify opening, Acknowledge cash (blocked while incomplete), Approve & lock, Controlled correction (API mode, not own) | Same, same rights |
| Record panels: request, counter slip & rule, docket & OTC (copy / open link), openings table, cash & history link, corrections, timeline, mandatory check, audit trail (documents, modifications, emails, tasks) | Same sections |
| Opening dialog: date, open / close time, authorised by, counted by, expected / actual, difference, documents (file; typed name in mock mode), remarks | Same, ₹ inputs |
| Cash acknowledgement dialog with bilingual acknowledgement | Same |
| Raise EOD form: type, site search + select, master details, EOD date, category (required for CRM + FF), audit reason + other, counter slip upload, slip no / date / amount, declared cash, exceptional reason, acknowledgement, rule popup | Same |
| `/operations/eod/crm/:docketId` (opened the raise form) | Same (raise form) |
| EOD history: CBR / cash loading ledgers, compliance by date; search, machine, source, from, to; export; links to records | Same, in the URL (`?ledger=&q=` deep links kept) |
| Monthly EOD `/operations/eod/monthly`: fund (FF/SF), month, status, search; status tiles; site-month detail with day table, only-mismatch toggle, correct / accept difference, review note, reconcile (API + rights), verify, approve | `eod/MonthlyEod.tsx`, same, filters + open site-month in the URL |
| OTC link `/operations/eod/otc/:token`: EOD reference, authorised-user form, docket-stage check, view-only code | `eod/OtcLink.tsx`, same (`generateOtcAsync`) |

### Screens rebuilt in the second pass (3 Dec 2026)
| Current feature | v2 |
|---|---|
| Operations hub `/operations` (18 tiles, quick access) | `OperationsHome.tsx`: grouped directory, same targets and texts; links hidden by `routeBlock`. The tile badge counts were fixed text and are not shown |
| TDS letters `/operations/tds`: master, access log, visibility check (`?tab`), search / FY / type / status filters, stats, log, download, review (not by the uploader), replace, withdraw, export, roles dialog; franchisee blocked | `tds/TdsList.tsx`, same |
| TDS upload `/operations/tds/upload`, `/new` (+ `?replace=`): franchise, FY, period, type, amount, PDF only + size limit, checks | `tds/TdsUpload.tsx`, same (`uploadTdsAsync`) |
| WLA / bank statement list `/operations/wla-statement`, `/operations/bank-statement`: queue / master / all, filters, status tiles, review (all checks Accept, not by uploader), process, view (logs access), withdraw, replace, statement detail with checks / history / access log / download | `wla/WlaList.tsx`, same; open statement in `?open=` |
| WLA upload `/upload`, `/new` (+ `?replace=` for Returned / Withdrawn) | `wla/WlaUpload.tsx`, same (`uploadWlaAsync`) |
| Transaction data `/operations/txn-data`: records / batches, search, verification, mode, batch, date range, stats, bulk verify, edit with reason, return, history | `txn/TxnList.tsx`, same; bulk verify keeps only the blocked rows selected |
| Daily entry `/new`, `/daily`: manual entry with Site Master lookup, save and add another; CSV import (file / paste, sample, validate, preview, commit) | `txn/TxnEntry.tsx` (`?tab=import`) |
| ALF register `/operations/alf` (+ `?record=`, `?view=outstanding`): KPIs, by-franchise cards, filters, CSV export, record with verify / approve / reject / disburse / CL mapping / recovery, history, tasks, emails | `alf/AlfRegister.tsx`, same role gates (maker-checker) |
| New / edit ALF `/operations/alf/new` (+ `?edit=`), raise on behalf | `alf/AlfForm.tsx`, same |
| HAMP report `/operations/hamp-report`, `/operations/hamp`: ATM / CRM tabs, search, status, inline date + status edit, add row, export | `hamp/HampReport.tsx`; API saves are awaited, toast only on success |

### Screens rebuilt in the third pass (3 Dec 2026)
Files: `cbr/` (Consolidated, DailyCbr, EodSummary, MobileCbr, gridTools), `cash/CashOverview.tsx`, `rprolls/` (RpRollsList, RpRollsEntry), `intel/` (AiOverview, Mis, Masters, ComplaintMaster, common), `business/` (BmCashForecast, AlfForecast, SiteExpenses, common), `daak/` (DaakHub, InwardTab, OutwardTab, AddressTab, ExpensesTab, ui). Same stores, loaders and endpoints as the current pages; server actions wait for the server and show success only when it worked.

| Current feature | v2 |
|---|---|
| Datewise register `/cbr/consolidated`: `?kind=cbr\|cl`, `?site=`, context bar, summary strip, search, date range + presets, column filters, column chooser, sort, 16 columns, export (18 columns), 50 / page, New link hidden in report mode | `cbr/Consolidated.tsx`, same; search and dates also in the URL. The two-band A–H / I–P layout is one wide table |
| Daily CBR `/cbr/consolidated/daily/:recordId`: CBR-/CL- ids open the live record; legacy `<site>-<yyyymmdd>` ids open the denomination sheet (edit, locked-day correction reason, print, prev / next day, denomination search / filter / groups, CSV), `?edit=1`, `?source=report` view-only | `cbr/DailyCbr.tsx` (keyed on the id), same; live ids reuse `cash/CashRecord.tsx` |
| CBR EOD summary `/cbr/eod-summary`: 7-day uploads tracker, edit mode (open / create links, recorded by, record counter clear), last counter cleared, print, export | `cbr/EodSummary.tsx`, same; counter clear awaited. The v1 "Save" stored nothing and is now "Done" |
| Daily CBR mobile `/cbr/mobile` (mobileStore, browser only) | `cbr/MobileCbr.tsx`, "Demo only — not saved to the server"; date in `?date=`; phone bezel dropped |
| Cash loading overview `/operations/cash-loading/overview`: KPIs, cash-flow equation, search / ATM / date / audit filters, reset, CSV, 13 columns, paging | `cash/CashOverview.tsx`, same (filters in the URL). Live master rows in API mode; the generated sheet shows "Sample data" without a backend. View opens `?record=` in API mode |
| Overview: SF checklist (code present, no button in v1; browser-only seed) | `?tab=sf` "SF checklist (demo)" behind a demo banner — **decide** whether to hide it again |
| RP rolls `/operations/rp-rolls`: search, state / status, courier / PIN, date range (did nothing in v1, now works), sort, 15 columns, view, delete (Admin, reason; confirm in mock mode), CSV / Excel, email + bulk upload dialogs, restore template | `rprolls/RpRollsList.tsx`, all in the URL; email and bulk upload marked "Demo only" (no server for them) |
| RP roll form `/entry`, `/request`, `/new`: Site Master lookup, known-ATM suggestions, all fields, doc upload, draft / reset / submit | `rprolls/RpRollsEntry.tsx`; submit awaited; 5 MB + type enforced; API mode no longer pre-fills a sample dispatch |
| AI overview `/operations/ai-overview`: view right, server overview, figure tiles, 4 panels, 12 capability cards, email assistance, postal search, refresh + AI run log, run escalation rules | `intel/AiOverview.tsx`, same. "Run escalation rules": in API mode POST `/workflow/escalations/run` (Super Admin / Admin only — other roles see "Escalation rules: Super Admin / Admin only" instead of the link) behind a confirm dialog that says real escalation emails / notifications are sent; awaited, the server counts (`escalated` of `scanned`) are shown and the tasks reloaded (`loadTasks`). Without a backend it runs on the browser copy, as v1 |
| MIS `/operations/mis`: 3 charts, 4 categories, per-report rights, mandatory funding model, filters, paging, server / local CSV export | `intel/Mis.tsx`, same; `?cat=&report=&trend=` and filters in the URL; charts drawn without recharts |
| Masters `/operations/masters`; complaint master `/operations/complaint-master` (search, add / edit / activate with Control right) | `intel/Masters.tsx`, `intel/ComplaintMaster.tsx`; categories are browser-only (banner says so) |
| BM / FFM cash forecast `/operations/bm-cash-forecast` (BM / FFM / ALF switch; filters; entry with checks; bulk submit / approve / reject with maker-checker; exports) | `business/BmCashForecast.tsx`, `?kind=ffm`, filters in the URL |
| ALF forecast `/operations/alf-forecast` (forecast, history, approval, report tabs; CSV template + bulk upload; reverse) | `business/AlfForecast.tsx`, `?tab=` |
| Site expenses `/operations/site-expenses` (ATM search, entry with checks, bills, draft, history, approve / reject / payment) | `business/SiteExpenses.tsx`, `?atm=&month=&open=`; submit waits for bills + expenses |
| Postal & courier `/operations/daak`, `/operations/daak/:sub`, `?tab=` + old aliases: dashboard, inward, outward, Address Master, linked expenses, cheques; create / edit / custody / status / approve / HRMS expense / POD | `daak/DaakHub.tsx` + tabs, same rights (`canManageDak`, `canApprove`); records open at `?open=ID`; cheques (`SEED_CHEQUES`) behind a "Sample data" banner |

Not kept: none. Changed: v1 no-op buttons (RP rolls "Search", EOD summary "Save") removed; rows-per-page uses the shared 10/25/50/100.

### Nav suggestion (shell/nav.ts, not edited here)
Third pass: add AI overview `/operations/ai-overview`, MIS `/operations/mis`, ALF forecast `/operations/alf-forecast` (also reachable from the BM forecast switch). Service: `modules/service/routes.tsx` comment and `03-service.md` still say Daak is the current screen — now v2 (owned here).
Add to "Cash & ATM operations": ALF `/operations/alf`, Monthly EOD `/operations/eod/monthly`, Transaction data `/operations/txn-data`, WLA statements `/operations/wla-statement`, TDS letters `/operations/tds`, HAMP report `/operations/hamp-report`.

## Checks
- `npx tsc --noEmit -p tsconfig.json`: no errors in `src/modules/operations/`. Not run in a browser (agent brief: no servers).

## Gap review (2 Dec 2026): independent v1 ↔ v2 comparison, all closed
- **Cash forms:**
  - The wrong-funding ATM error now shows live.
  - Document upload accepts any file type, with drag and drop (`shared.tsx` DropZone).
  - The 5 MB limit applies in both modes.
- **Register:**
  - 5 workflow KPI tiles, counted over the whole master and clickable.
  - "About this register" FFM vs SF help table.
  - Clear keeps the current tab.
  - A Retry alert shows over cached data.
- **Routes and EOD:**
  - `/operations/cash-loading/:id` opens the edit form again, as in v1.
  - `/operations/eod/crm` and `/operations/crm-eod` open on All.
  - The NCR / Perto marks (this month) badge is on the EOD list.
  - EOD history KPIs: marks (all time) and CRM EODs written.
