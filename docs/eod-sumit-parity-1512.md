# CRM EOD: Sumit's app vs v2 (client UAT 15.12.2026)

Client: "EOD Sumit ki UI ko ek bar function & Sequence wise check kariye, New UI me same kar dijiye."

Sumit's files (read-only reference, `frontend-main`): `pages/operations/CrmEodDocketForm.tsx` (`/operations/eod/crm/new` and
`/operations/eod/crm/:docketId`), `CrmEodDocketList.tsx` (`/operations/eod/crm`), data `data/eodStore.ts` (browser-only store,
`KNOWN_CRM_ATMS` demo map). `CrmEodList.tsx` (old "CRM EOD Request" ticket list) is **not routed** in his app, so it was not
compared. His mobile `MobileEodScreen.tsx` has the same core fields (ATM ID, Franchise, Machine Type, Model No., Purpose,
Site Type, EOD Date, counter slip) and is covered by the v2 mobile app / `POST /my/eod/records`.

v2 files: `v2/src/modules/operations/eod/EodForm.tsx`, `EodList.tsx`, `EodRecord.tsx`; data `src/data/eodStore.ts`;
backend `wt-be/src/modules/eod` (`POST /eod/records`, staff CRM-exceptional; `POST /my/eod/records`, franchise).

## 1. EOD request form ("CRM EOD Request for Docket Number" → card "EOD Request Details")

| # | Sumit (order) | Sumit behaviour | v2 before | v2 now |
|---|---|---|---|---|
| L1 | ATM ID * + "Searchable" badge | type-ahead on a fixed demo map; picks fill Franchise / Mobile / Site Type | ATM search, first in card | same place, "Searchable" badge; suggestions from the Site Master (CRM sites with a CBR / cash loading funding model) |
| L2 | Machine (read-only "CRM") | constant | fetched box "Machine" | read-only field, machine type · model from the Site Master |
| L3 | Purpose * (Routine EOD / Monthly EOD / Cash Audit) | stored on the docket | "Routine / Cash audit" tabs; the field labelled "Purpose" was actually the EOD category | Purpose select with the same three options. Routine / Cash Audit drive the request type; **Monthly EOD** shows a notice + "Open Monthly EOD" (monthly is its own module in v2) and cannot be submitted here. Cash audit reason (spec) appears right under Purpose when Purpose = Cash Audit |
| L4 | Docket Number | pre-filled `DEX-EOD-####` (count + 1), editable | fetched box "Generated on submit" | read-only, auto: `DKT/<EOD date>/····`; the number is issued by the backend when Operations verifies (see "left different") |
| L5 | CBR - For Physical Cash Summary | box "Available & Attached", "Open CBR Form" link, "Fill CBR" / "Edit CBR" opens the denomination grid pop-up | separate section with Fill / Edit CBR only | same box and place. Shows **Available & Attached** when the CBR register (Full Funding) or cash loading register (Self Funding) has an entry for that ATM + EOD date, else "Not available". "Open CBR Form" opens that entry, or a new CBR / cash loading entry with ATM and date pre-filled (new tab, the EOD form is kept). "Fill CBR" / "Edit CBR" opens the same denomination pop-up (₹200 / ₹100 / ₹500 / ₹2,000 × 10 particulars, totals, remarks). The found entry is attached to the request on submit (new field `cbrRecord`) |
| L6 | Remark (500, counter) | default text "EOD completed successfully" | in a lower section | same place, 500 with counter; no default text (v2 does not invent data) |
| R1 | Franchise | auto from ATM, editable | fetched box | read-only, auto (mapped account name, else Site Master franchise) |
| R2 | Mobile No. | auto from ATM, editable | empty manual field | auto-filled from the franchise mapping (`/finance/accounts/site-accounts`), editable |
| R3 | Counter Slip * — Choose Files | file name only (not uploaded) | "Upload slip" in a lower section | same place, "Choose Files" + file name; uploaded on submit (≤ 5 MB, JPG / PNG / PDF) |
| R4 | View Counter Slip — "View Uploaded File" | preview pop-up (fake file info) | same button, lower section | same place; shows the picked file itself (image / PDF) before submit |
| R5 | EOD Date | free text dd-mm-yyyy | date input | same place, date input, no future dates |
| R6 | Counter * — Choose Files | file name only | optional, lower section | same place, **now required**, plus a view button for the picked file |
| R7 | Site Type * (FFM / SF select) | manual select | fetched box | read-only `FFM (Full Funding)` / `SF (Self Funding)` from the Site Master (funding decides the ledger, so it is not editable) |

Second card (v2 only, spec §5.1 / UAT 8 — kept because the backend and the ₹40,000 rule need them): Counter Slip No.,
Slip date, Amount on slip, Declared cash, ₹40,000 rule result, EOD Category (mandatory for CRM + Full Funding),
"Why is CRM raising this EOD", bilingual acknowledgement, and the "what happens after submit" line.

Buttons (Sumit's bottom bar: Back | EOD Cancel, Reject Request, Email, Save, Submit):

| Sumit | v2 now |
|---|---|
| Back | Back (to the docket list) |
| Save (record with status "Saved") | Save — keeps the form as a draft on this device and restores it next time (attachments must be chosen again); the EOD API has no draft state |
| Submit | Submit → validation → ₹40,000 counter-slip pop-up → `POST /eod/records` → record page |
| EOD Cancel, Reject Request, Email | on a saved request (record page): "Reject Request" (reason, Verify right) and "Email"; EOD Cancel not added (see below) |

Validation on submit: ATM (CRM, CBR / cash loading funding), EOD date (not future, one per ATM / date / type), Purpose,
counter slip file, counter file, slip no. / date / amount, declared cash, category (CRM + FFM), audit reason (Cash Audit),
exceptional reason, acknowledgement. Sumit validates only ATM ID and docket number.

## 2. EOD request list ("CRM EOD Request Docket Number Data")

Already aligned on 13–14.12 (title, breadcrumb, "New Docket", filter card with the same 10 filters in the same order,
Search / Reset / Export Filtered / Export All, "CRM EOD Docket Data Report" card with Total Records, columns S.N., ATM ID,
Docket Number, Franchise, Mobile No., Purpose, Counter Slip, EOD Date, Remark, Action (view, download)).

Found and fixed now: Sumit's column headers **sort** (click asc / desc) — v2 headers now sort the same way (kept in the URL).

Left as is: v2 keeps the workflow queue selector (To verify, Exceptions, …) and the exception decision column, the
NCR / Perto "Mark EOD done" button, and page sizes 10 / 25 / 50 / 100 (Sumit 10 / 20 / 50 / 100; v2 sizes are app-wide).
The Purpose filter has Routine EOD / Cash Audit only (Monthly EOD records live in the Monthly EOD module).

## 3. Record view

Sumit re-opens the same form (`/operations/eod/crm/:docketNumber`) with all fields editable and the five buttons. v2:
`/operations/eod/crm/:id` (EOD id or docket number) now redirects to the EOD record page, whose first section is now
"EOD Request Details" in Sumit's order — left: ATM ID, Machine, Purpose, Docket Number, CBR - For Physical Cash Summary
(attached entry link + denomination totals), Remark; right: Franchise, Mobile No., Counter Slip (view), EOD Date,
Counter (view), Site Type — followed by the v2 extras (category, audit reason, ledger, channel, exceptional reason).
Header actions add "Email" (mail to the franchise's mapped e-mail with the request / docket details) and the reject
button is labelled "Reject Request"; a Back button sits at the bottom. The v2 workflow (exception review, verify → docket +
email + OTC link, vault openings, cash acknowledgement, approval lock, controlled correction) is unchanged.

## 4. Status flow and submit

Sumit: Saved / Submitted / Cancelled / Rejected, all in the browser; Submit only stores the record.
v2: Exception Review (₹40,000 rule failed) or Pending Verification → (Returned for Correction) → Docket Generated
(maker-checker verify, docket number + EOD_DOCKET e-mail + OTC link) → OTC Generated → Vault Opened → Cash Acknowledged
(written to CBR History / Cash Loading History) → Approved (locked); Rejected at any open stage.

## 5. Deliberately left different

- **Docket number at verification, not at entry.** The spec issues the docket after another user verifies the request
  and e-mails it with the OTC link; issuing it on entry would skip that check. The form shows it as auto-generated
  (`DKT/<date>/····`) and the record shows the real number once issued.
- **No "EOD Cancel" status.** v2 has Return for correction and Reject (with reason, audited). A separate Cancelled
  state would need a new backend stage across the EOD flow; not added without a decision.
- **Save is a device draft**, not a server record (no Draft stage in the EOD API).
- **Franchise is read-only** (Site Master is the source of truth); Mobile No. and (since UAT 16.12) Site Type stay editable.
- **Monthly EOD** is not raised from this form (own module).

## 6. Backend change (additive)

`POST /eod/records` and `POST /my/eod/records` accept optional `cbrRecordId`. It must be the CBR (Full Funding) or
cash loading (Self Funding) entry of the same ATM for the EOD date and not Rejected, else 400 with `details.cbrRecordId`.
Stored as `cbrRecord { recordId, ledger, date, status }` on the EOD record. Test: `wt-be/tests/eod-cbr-attach.test.ts`.

## 7. Client UAT 16.12.2026 (annotated screenshots, Forms 01–04, Table 05)

- **Form:** page subtitle and info notes removed; no Machine field; "View Counter Slip" → "View Uploaded Counter";
  Site Type is an FFM / SF dropdown (default from the Site Master, changeable — it decides the history ledger).
- **Purpose** (stored as `purpose`, same list in the franchise app, which also keeps "Random EOD"): Cash Audit; Cash Loading;
  Monthly Cash Audit EOD; Routine EOD; Remote Support; Machine Installation; De-Installation; Grouting/De-Grouting;
  Engineer Request for SLM Visit; De-activation of the Lock; Lock Activation Request; Date & Time Error; Reset Code Required;
  OTC/Schedule Received, but Lock is Not Opening; SSM and Engineer Joint Visit; High-Priority Cash Audit.
  Workflow type: Cash Audit, Monthly Cash Audit EOD, High-Priority Cash Audit → **Cash Audit** (audit reason, repeated
  vault openings); all others → **Routine**. One request per ATM + EOD date + purpose. Random EOD = Cash Audit + "Random audit".
- **Removed from the CRM form:** Counter Slip No., Slip date, Amount on slip, Declared cash, EOD Category, "Why is CRM
  raising this EOD", the acknowledgement (franchise app only). The ₹40,000 rule needs the slip amount, so a CRM request
  without it skips the rule (`rule.skipped: true`) and goes to verification; if a slip amount is sent the rule still runs.
- **EOD Data** card: EOD date & time, rows ₹100 / ₹200 / ₹500 × Opening Balance, Reject Bin, Cassette Amount, Loading
  Amount, Closing Balance, Overage, Shortage (₹, with totals) — stored as `eodData` (paise); **Counter 1** (`counterFile`)
  and **Counter 2** (`counter2File`). Footer: Back | Email | Save | Submit.
- **List / export:** S.N. | Date | ATM ID | FR Name | Mobile | Docket No. | EOD Type (purpose) | EOD Amount (EOD data
  closing balance total, else declared cash) | Remark. `GET /eod/records?purpose=` filters (older records count as their
  type's default purpose). Test: `wt-be/tests/eod-crm-uat-1612.test.ts`.
