# Module 5 · Finance (security deposit, CLF, GST, bank & settlement, TDS compliance, HR payments)

Scanned 2 Dec 2026 from the code: `../frontend/src/pages/finance/*` (27 screens, ~19,700 lines), their stores in `../frontend/src/data/finance*.ts`, and the backend `backend/src/modules/finance` (one record engine for every register). Payouts (`/finance/payouts`, `pages/payout/`) belong to another module and are not covered here.

## How the backend works (all registers)
Every register is the same engine at `/finance/<key>`: `GET /` (paginated, `q`, `status`, `atmId`, `siteId`, `frId` + per-register `data.*` filters, returns status `counts`), `GET /:id`, `POST /` (`submit: true` sends straight for approval), `PATCH /:id` (Draft/Rejected only), `DELETE /:id` (never-submitted drafts), `POST /:id/submit`, `/approve` (note), `/reject` (reason), `/correct` (approved → new draft version with a reason), `GET /:id/versions` (versions + trail). Lifecycle **Draft → Submitted → Approved (locked) / Rejected**, with **maker-checker** (creator / submitter / corrector cannot approve), server-side maths (GST tax, salary net, reimbursement, TDS) and side effects on approval (GST IRN, Site Master account / payout update, SD → Verified, account opening → Active). Security deposits also have `/refund` and `/dispute`. `GET /finance/summary` gives counts per register.

Keys: `security-deposits`, `clf`, `gst-invoices`, `gst-mappings`, `settlement-mappings`, `ac-change-requests`, `account-openings`, `settlement-banks`, `tds-compliance`, `salaries`, `staff-expenses` (+ `payout-accounts`, see decisions).

## Issues found in the current UI

### Structure
1. Four hub pages of tiles (Finance, Account management, Settlement bank, HR payments, GST, GST invoice) before any list. Tile text and badges ("6 Reports", "3 Modules", "Monthly Queue") are static.
2. GST has **three versions of the same invoice register**: GstInvoiceData + GstInvoiceEntry, the "legacy" GstList (list with an inline form) and GstRecord (a weaker form without the tax split). They all write the same store.
3. The same lists are mounted under several paths (`/finance/sd`, `/operations/security-deposit`, `/reports/financial/sd`; CLF under 4 paths; settlement under `/finance/…` and `/finance/account-management/…`).

### Approvals are missing or wrong
4. **The current screens never show the server's approval status** (Draft / Submitted / Approved / Rejected) and have no Approve / Reject buttons, except A/C change requests. A "domain status" dropdown (payment status, verification status, stage…) is guessed into approve/submit/reject calls by text matching (`statusEvent`).
5. Because of that: SD "Submit" approves its own record (maker-checker refused by the server); settlement mapping "Submit" sets *Mapped* and calls approve immediately; salary/expense "Paid" on a new record emits Approve without the Approve right; TDS and account-opening edits of submitted records fail with "waiting for checker approval"; A/C change requests submitted on the server show as *Under Review*, so their Approve/Reject buttons never appear, while server drafts show as *Pending* and do get them. Reject has no reason prompt.
6. No version history, no correction flow, no refund / dispute screen for security deposits (server supports both), no record of who approved.
7. Saves are optimistic: the local list changes even when the server refused the save.

### Hard-coded / fake data (flag: **do not carry over**)
- **Staff salary and staff expenses**: the employee picker is the static `SEED_EMPLOYEES` list, not the employee master, so picking someone the server does not know fails (`UNKNOWN_EMPLOYEE`). `updatedBy` is stamped "Vikram Shah". Bank list is a hard-coded 10 banks. Salary FY list hard-coded (24-25…26-27). Mobile / email fields are shown but never saved. Totals go stale once stored. Expense approval needs a bill file but the screen has no upload, so approval always fails on the server.
- **Security deposit form**: defaults "Suresh Kumar", "9876543210", transaction date 18 Oct 2026, amount 2,50,000; hard-coded HPY accounts and 9 banks; 4 fake "known ATM" rows fill bank details; cash live date "2026-02-15" and branch "Main Branch" saved without an input; "+ Add bank" only lives in the page.
- **CLF form**: amount 2,50,000, payment date 18-10-2026, cash live date, transfer time 12:00 PM and settlement bank "Axis Indent" are **saved without any input**; the "daily settlement account" is filled from 8 fake ATM rows or fabricated (PAN ABCDE1234F, account 123456…, HDFC0001234). Sender contact is not saved. List date filters compare DD/MM/YYYY text.
- **GST**: KPI cards fall back to fake numbers (24 / 11 / 38 / 126) when a count is 0; invoice template fills "ABC Pvt. Ltd.", fake GSTIN/PAN and amounts for empty fields; empty invoice number becomes a random `GST/26-27/xxxxx`; empty date shows "01-11-2026"; rate fixed at 9 + 9 (no IGST, no other rates, though the server supports them); 16- and 22-state hard-coded lists that disagree; mapping filters miss "Consumer / Unregistered" and "Discrepancy"; mapping dossier styled as a Government certificate.
- **Settlement / accounts**: mapping form defaults HPY "HPY-9921408", 3 seeded demo documents, **fake Axis/ICICI account number `9180200` + timestamp**, "Searchable" HPY button only toasts, document upload simulated (nothing uploaded), View/Download toasts. A/C change request form pre-filled with a real-looking person's bank data (Ranjeet Pal, PAN, Gmail), demo mobile, and an "Email" dialog that only toasts. Account opening defaults "Pending Allocation" / IFSC "ICIC0000004". TDS defaults PAN AAACB1245P, ₹1 crore, challan text and last audit "01-11-2026". Client-side IDs collide after deletes.
- **Settlement banks register** (`/finance/settlement-banks`) has a store, CSV export and 8 seed banks but **no screen at all**.

## v2 decisions
- **Direct to the server, no local stores.** v2 pages call `/finance/<key>` directly (paginated, filtered, counted on the server). Values stay in backend shape (paise, ISO dates), so nothing is converted or guessed. No seed, sample or fallback values anywhere; empty means empty.
- **One list page and one record page for every register** (`RegisterList`, `RegisterRecord`, config in `registers.tsx`):
  - List: `PageHeader` (count / "n waiting for approval"), status tabs **All · Draft · Waiting for approval · Approved · Rejected** with server counts, search, ATM ID, the register's own filters (backend enums), sticky table, pagination, CSV export of every matching record (all pages). Filters in the URL.
  - **Approvals in place**: on rows waiting for approval, Approve / Reject (with a reason) right in the list; your own records show "Your record" (maker-checker).
  - Record: header with status and version, actions by state — Edit, Submit for approval, Approve (optional note), Reject (reason), Correct (reason → new draft version), Delete draft, plus **Refund** and **Dispute** for verified deposits and **Print invoice** for GST. Details by section, "Record" side card (created / approved by, version, receipt no.). **History** tab: activity trail and every earlier version with the fields that changed.
  - Form: same sections, inline errors (client required checks + server validation details mapped to fields), server-calculated amounts shown read-only, **real uploads** (`/files`) for proofs, bills, certificates and documents, **live employee picker** (`/employees/picker`), "Save draft" and "Save and submit".
- **Hubs replaced**: `/finance` is an overview table of all registers with counts per status (each count opens the list on that tab). GST, Bank & settlement and HR payments are tab groups over their lists. Old hub URLs redirect.
- **GST**: one invoice register (`/finance/gst/invoices`, records at `/finance/gst/:id`) replaces the three versions; all deductions, paid amount, SAP code, address, rate (0/5/12/18/28) and inter-state (IGST) are editable; the server computes the taxes. "Mark paid" from the legacy list = set payment status Paid + UTR (record edit / correction). Old URLs redirect.
- **Settlement banks** get a screen for the first time (`/finance/settlement-bank/banks`).
- Report paths (`/reports/financial/sd`, `/reports/financial/clf`) open the same list read-only (no new / edit / approve), records open with `?source=report` read-only.
- Permissions: same `useCanIn('Finance')` rights as today (View list; Create = new / submit; Edit = edit / correct / delete draft / dispute; Approve = approve / refund; Approve or Reject = reject; Export = CSV). The server enforces the same rights and maker-checker.

## Needs a decision
1. **Payout account mapping register** (`/finance/payout-accounts`) has no screen in either app (old Finance › Payout pages redirect to Payout Management). Owner: Payouts module, or add it here as a fourth Bank & settlement tab?
2. **Filters the server cannot do**: payment-date ranges (SD, CLF), cash-live-date range (CLF), bank name / HPY account (SD, CLF), "new WLA bank" and request-date (A/C change), mapping status names. v2 offers search (`q` covers TXN / UTR / receipt / franchisee / HPY code) and the server's exact filters only. Adding `dateFrom/dateTo` and a few more `filterFields` on the backend would restore them.
3. **Domain statuses are free fields**: payment status (salary / expense / GST), verification status (GST mapping), stage / KYC (account opening), compliance (TDS) are edited like any field; approval is the engine status. Should "Paid" etc. be limited to approvers (backend rule)?
4. A/C change request "Email" dialog: it never sent anything. Not rebuilt; needs a real mail endpoint if wanted.
5. Settlement mapping Axis/ICICI layout had fields the server never stored (location, SOL ID as a separate field, address short name). v2 shows only fields the backend keeps (Branch SOL ID is `branchSolId`).
6. Settlement-bank / HPY / bank-name masters: no backend master exists, so bank names are free text (the current hard-coded lists are dropped).
7. Menu: "TDS compliance" added under Money. `/finance` (overview) is reached from breadcrumbs; add a menu entry if wanted.

## Parity checklist (current app → v2)
| Current feature | v2 |
|---|---|
| Finance hub tiles + quick access | `/finance` overview: every register with counts per status, rows / counts open the list |
| Account management hub, Settlement bank hub, HR payments hub, GST hub, GST invoice hub | Redirect to the first list of the group; group tabs switch lists |
| SD list: 10 filters (site, ATM, franchise name / no., HPY, payment type, payment date from / to, bank, TXN) + Search / Reset | Search (record, ATM, TXN, receipt, franchisee), ATM ID, payment type, category, deposit status, status tabs; date range / bank / HPY → decision 2 |
| SD list: export CSV (Export right), page size, pagination, empty state with New | Same (CSV of all matching records, more columns), rows per page in URL |
| SD list: edit / open / delete per row | Row opens the record; delete draft on the record (Edit right, never-submitted drafts as the server allows) |
| SD report mode (`/reports/financial/sd`, view only) | Same path, read-only list and record |
| SD form: site / ATM (Site Master check), payment, bank, TXN, amount, category, transfer time | Same fields + cash live date, branch, HPY account, payment proof upload; server checks site, TXN uniqueness, cash limit |
| SD Save draft / Submit (self-verifies) | Save draft / Save and submit → another user approves (deposit becomes Verified) |
| SD refund / dispute (store only) | Refund (amount, date, UTR, reason; Approve right) and Dispute (reason; Edit right) on verified deposits |
| CLF list: 13 filters, export, pagination, report mode, edit / delete | Search (UTR, franchisee, HPY), ATM ID, CLF count, payment type, settlement bank; export; report mode; date ranges → decision 2 |
| CLF form: ATM, HPY code, transaction date, payment type, UTR, CLF count, sender, HPY account, daily settlement account | Same, plus the fields that were silently defaulted (amount, payment date, cash live date, transfer time, settlement bank) now entered; receipt upload |
| GST mapping: KPIs, search, state / type / status filters, export, add / edit modal, view dossier, delete | GST › GST mapping list (search, state, registration, verification, status tabs with counts), record page with all fields incl. trade name, contact person, pincode, effective date, audit date, certificate upload, remarks; delete draft |
| GST invoice data: KPI cards (pending at franchise / team, payment pending, reconciled) as filters | Invoice status and payment filters + approval tabs with real counts (no fake fallbacks) |
| GST invoice data: search, FY / month / invoice status / payment filters, export, pagination | Same (FY list generated around today, month picker) |
| GST invoice view / print template | Record page + Print invoice (record data only) |
| GST invoice entry: site lookup + mapping autofill, invoice no., date, basic, CGST / SGST, round off, TDS, cash shortage, status, payment, UTR, remark | Same; server fills GSTIN / state / PAN / address from the approved mapping and calculates taxes; rate and inter-state selectable; all 5 deductions, paid amount, SAP code |
| GST legacy list: Save draft, Submit for review, Mark paid / unpaid (Approve right), PDF | Save draft / Save and submit; payment status Paid + UTR on the record; Approve on the record or list; Print invoice |
| GST legacy record (4-card form, auto-calculate net) | Redirects to the invoice record (server calculates net) |
| Account mapping list: type / ATM / HPY / bank / franchisee / status filters, export CSV / Excel, sort, documents count, edit / delete | Bank & settlement › Account mapping: search, ATM ID, type, status tabs, export, documents count; row opens record |
| Account mapping form (WLA / Axis Indent / ICICI): bank, PAN, Aadhaar mobile, email, SOL ID, manager, branch address, vendor KYC rows, documents, remarks, Save / Submit | Same fields as one form with mapping type; vendor KYC rows (add / remove, up to 10); real document uploads; approval updates the Site Master (shown on the record) |
| A/C change list: request ID / ATM / franchisee / new bank / status / date filters, export, Approve / Reject per row | Search, ATM ID, status tabs; Approve / Reject (with reason) in the list for records waiting; export |
| A/C change form: existing vs new settlement, optional payout change, documents (real upload), note, Save / Submit, Email dialog | New settlement and payout particulars (existing read from the Site Master by the server and shown on the record), documents upload, note; Email dialog → decision 4 |
| Account opening list + modal: filters, export, add / edit, delete | List with stage / KYC / account type / account status filters; record page (adds account status and application date, which the modal could not edit); documents upload |
| TDS compliance list + modal: FY / section / ATM / franchise / status filters, export, add / edit, delete | `/finance/tds-compliance`: FY, section, compliance, Form 15G filters + ATM, export; record page incl. Form 15G status, last audit, certificate upload; TDS calculated by the server |
| Settlement banks register (no screen) | New: Bank & settlement › Settlement banks |
| Staff salary list: filters (emp ID / name, department, month, FY, status, bank), export, pagination, edit / delete | HR payments › Salary: search (ID, name, department), FY, month, payment, department, status tabs, export |
| Staff salary form: employee (seed list), month / FY, days, earnings, deductions, auto-calculate net, bank, payment status / date / UTR, remarks | Live employee picker; same fields; gross / deductions / net calculated by the server; paid needs date + UTR (server) |
| Staff expense list: filters (claim / emp ID, name, department, category, status, bank), export, pagination | HR payments › Expenses: search, category, payment, department, status tabs, export |
| Staff expense form: employee, dates, category, bill no. / amount, approved, tax, deduction, reimbursement, bank, payment, remarks | Same + **bill upload** (required before approval); reimbursement by the server |
| Workflow events on submit / approve / reject (tasks + emails) | Fired by the server engine on the same actions |
| Permission checks (`useCanIn('Finance')`, `guardAct`, ViewOnlyNote) | Same rights hide the buttons; "View only" note on forms; server enforces rights and maker-checker |
| Old URLs (`/operations/security-deposit`, `/operations/clf`, `/operations/daily-operations/clf`, `/finance/account-management/…`, `/finance/gst/invoice/…`, `/finance/gst/legacy-…`) | Redirect to the register's own path, keeping the record id |
| Finance › Payout (old pages) | Unchanged: already redirected to Payout Management (other module) |

## Gap review (v1 vs v2, 2026-12-03)
Fixed in v2 (`src/modules/finance/`, new `calc.ts`, `lookup.ts`):
- KPI tiles per register (click to filter), filters with client fallback up to 20k rows, sortable columns, TDS opens on the current FY.
- Row delete (drafts only — server rule), mark paid/unpaid dialog, approve confirm, report mode, CSV with v1's two-line columns.
- Live calculations (GST split, totals, deductions, net payable), Site Master autofill from ATM/Site ID, dropdown options, GST invoice-number builder, invoice preview and print.
- REG-06 dialog, account-mapping type tabs, A/C change copy + mailto, `?mode=edit`, redirects keep the query, clear-field fix, drafts skip validation, history labels, FY "26-27"/"2026-27", save blocked during upload, GSTIN field errors.
- Filter-bar inputs use `w-NN!` (DS Input is w-full by default).
Server limits (not possible from the UI): override of computed fields, salary/expense contact fields, Reject shown to Approve users, company settings for print bill-to. HSN 99940 needs confirmation.
Browser-verified: GST list + tile filter, SD, TDS, new GST form autofill and live calc; no console errors.

## Leftover check (2026-12-03)
Every `/finance/*` route in the current app (`frontend/src/pages/finance/routes.tsx`) already renders a v2 screen or
redirects; nothing was left in Finance. The Payout data list (current Finance `PayoutList`, shown under
`/finance/payouts/accounts`) is now the v2 `src/modules/payouts/PayoutData.tsx` (see 06-payouts.md).
