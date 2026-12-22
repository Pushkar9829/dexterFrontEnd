# Module 7 · Legal (LOI, affidavit, agreement, KYC, PVC, bank mandate, cheques, other documents)

Scanned 2 Dec 2026 from the current app's code (`frontend/src/pages/legal/*`, `data/legal*.ts`) and the backend
(`backend/src/modules/legal`). Code in `frontend-v2/src/modules/legal/`.

## Issues found in the current UI

### Navigation and duplicate screens
1. `/legal` is a hub of six tiles with decorative badges ("Active Queue", "Verified", "Sign-offs", "Archives") that carry no data.
2. LOI, Affidavit and Agreement are three copies of the same list (`LoiList` / `AffidavitList` / `AgreementList` differ only in the kind), and three near-identical 550–650 line "Add" forms. KYC, PVC (sequence document) and Bank mandate documents exist in the backend but have no list at all.
3. Rows in those lists open the **site** record, not the document; the document is two clicks further.
4. `LegalDocView.tsx` is not routed, and shows made-up statuses (`index % 3`) for cheques / PVC / other documents. Dead code.
5. `/legal/data` (Legal data register) is not reachable from the hub; only from a direct link.

### Data shown badly or fake
6. The "View document" dialog draws fake page thumbnails (grey bars, "DEXTER INDIA") instead of opening the stored file.
7. Cheque and other-document records: the file "Download" buttons only show a toast ("Downloading …"); nothing is downloaded.
8. The cheque form fills blanks with invented values: mobile `+91 98765 43210`, model `Hitachi ATM Model XYZ`, FR POD `POD-MH-849201`, bank POD `BNK-POD-9921`, handover staff `Paras Dubey`, cheque numbers `048291 / 048292`, bank `HDFC Bank`; acknowledgement is always saved as `Acknowledged` and cannot be chosen.
9. The other-document form fills blanks with a random `REF-xxxxxx`, `Authorized Registry Office`, expiry `31/12/2028`, verified by `Paras Dubey`, and today's dates.
10. The PVC form saves the remark `Verified` when left empty; PVC "Generate" opens a **new** record instead of the one that is not generated.
11. The legal data register's Contact number is always empty in API mode; tier "Franchise" and "1 ATM" are hard-coded for every site; "ATM mapped on" and "Record owner" are always empty.
12. In mock mode the lists invent `Approved` / due `2026-11-15` for sites with no document.

### Flows
13. Registers (cheques, PVC, other) use a two-row filter panel with Apply / Reset buttons; filters are lost on back/forward.
14. Delete uses a browser `prompt()` for the reason.
15. Other documents: choosing "Verified" in the form tries to verify right after saving, which the server always refuses for the person who recorded it (maker-checker), so it fails for the creator.
16. Backend features with no screen at all: share an original for signature (`POST /legal/docs`), originals courier tracking, agreement e-sign, other-document verify / return.

## v2 decisions
- **Legal › Legal documents** (`/legal`): one list of every sequence document (`GET /legal/docs`), tabs by kind with counts (All, LOI, Affidavit, Agreement, KYC, PVC, Bank mandate, counts from `/legal/overview`), status and overdue filters, search, filters in the URL, server paging. Rows open the **document** record; the site links to the site record. Actions: Upload signed copy (one dialog for all six kinds, replaces the three Add forms), Share original (new, backend `POST /legal/docs`), Export CSV.
- Old paths keep working: `/legal/loi`, `/legal/affidavit`, `/legal/agreement` open the list on that tab; their `/new` and `/add` open the upload dialog for that kind; `?source=report` is kept (report view = read-only).
- **Document record** (`/legal/:siteId/documents/:docId`): header actions (View, Download original, Send reminder, Request e-sign, Share revision, Upload signed copy), a review banner with Approve / Reject when a signed copy waits, tabs Overview (details, workflow, instructions, last accessed), Files and versions (originals with superseded reason, signed uploads with decisions, per-file view / download), Courier (new: record dispatch, update status), History (immutable events with filters and export). `/audit` opens the History tab (keeps `?version=`).
- **View** opens the stored file in a new tab and records "Viewed"; no fake preview.
- **Legal sites** (`/legal/data`): the legal data register as a MealJi list: compliance / state / city / agreement filters in the URL, readiness and pending documents per site, select → Export selected / Send reminders, Export CSV, row opens the site record.
- **Site legal record** (`/legal/:siteId`): tabs Legal summary (readiness, five document cards in order, pending with the franchisee + reminder, latest activity), Documents, Site and franchise (with linked records), Registers (cheques / PVC / other documents of the site, new), Activity (site events, filters, export).
- **Cheques (FM checks)**, **Police verification**, **Other legal documents**: MealJi lists with filters in the URL (tabs for acknowledgement / status, search covering site, ATM, franchise, mobile, cheque / POD / reference numbers, selects and date ranges), record pages with details, files (real downloads), history, Edit and Delete (reason dialog, soft delete). Forms use the shared site picker (Site Master check + franchise details fill-in), inline errors, no invented defaults.
- Other documents: **Verify / Return** moved to the record (Approve / Reject rights, maker-checker message from the server); the form only records or corrects.
- Cheque form: acknowledgement is a field (default `Acknowledged`, as the current form saved); FR bank and Hitachi / Dexter cheque numbers are still derived from the entries; minimum 5 entries kept.
- Rights: the same Legal module rights (`useCanIn('Legal')`): Create, Edit, Approve, Reject, Export, Download, Delete-or-Edit for soft delete; report mode hides all changes. A view-only note shows when the role cannot create, edit or approve.
- Not rebuilt: `/franchisee-app` (franchisee mobile-app preview) stays the current screen.

## Needs a decision
- **Franchise names on the documents list**: `LegalDocument` has only `frId`; the list shows the franchise ID. The Legal sites register (like the current one) makes one `GET /legal/sites/:id` call per site to get names and contacts. A backend field or a names lookup for Legal roles would remove that.
- **Cheque acknowledgement default** for new records: current app always saved `Acknowledged`; the backend default is `Pending` and the overview counts "pending acknowledgement". v2 keeps `Acknowledged` but lets the user change it.
- **PVC statuses** `Pending` and `Signature Pending` cannot be set from any form (status follows the certificate rule, as today). Expose a status field?
- **Exports** are built in the browser from all pages (up to 5,000 rows); the backend also has `/legal/docs/export.csv` and `/legal/cheques/export.csv`.
- **Project record link** on the site record goes to Projects filtered by the site ID (the legal API does not return the project ID).
- `~/lib/modules.ts` (shared, not edited) still sends Legal notifications / tasks to `/classic/legal`; it can now point to `/legal`.

## Parity checklist (current app → v2)
| Current feature | v2 |
|---|---|
| Legal hub: 6 tiles, view-only note | Menu entries (Legal documents, Legal sites, Cheques, Police verification, Other legal documents); view-only note on every page |
| LOI / Affidavit / Agreement lists (3 screens) | Legal documents, kind tabs (plus KYC, PVC, Bank mandate); old paths open the tab |
| List stats: total, approved, under review, action required | Tab counts + status filter + header count; overdue filter with count |
| List search (site, ATM, franchise, city, location) | Search (site, ATM, franchise ID, LOI no., document ID, server); location / city / state shown under the site |
| List status filter | Status filter (URL) |
| List Export CSV (Export right) | Export CSV (Export right), all filtered rows |
| "New LOI" / Add affidavit / Add agreement (Create right) | Upload signed copy dialog (kind preset from the tab or old `/new` path) |
| Add form: site picker with Site Master check, franchise details | Site picker (Site ID or ATM ID, directory suggestions, Site Master check, franchise shown) |
| Add form: Site/LOI number | Site/LOI number field (defaults to LOI-<site>) |
| Add form: file drag and drop, PDF/JPG/PNG ≤ 10 MB | File picker, same types and limit, drag and drop |
| Add form: remarks; agreement link status | Remarks; link status for agreements |
| Report mode (`?source=report`): report titles, no create/edit/delete | Same, on every list and record |
| Row → Master site record | Site link → site record; row → document record |
| Legal data register: filters clearance / state / city / agreement status | Legal sites: same filters (URL) + search |
| Register columns: Site/LOI, location, franchisee, contact, model, MF, agreement status, record link | Same columns (MF = franchise name + ID), plus readiness and pending documents |
| Register: select rows → Export selected, Send reminders | Selection bar: Export selected, Send reminders (Edit right) |
| Register: export all, row opens site record, missing-data note | Export CSV, row click, note under the table |
| Site record: Export summary (Export right) | Export summary |
| Site record: View site details | Site and franchise tab |
| Site record: readiness card, ATM / franchise facts, ATM mapped note | Legal summary tab: readiness card, details list |
| Site record: required document cards → open document | Five cards in sequence order (with Not started + Share original) |
| Site record: pending with franchisee + Send reminder (Edit) | Same (one reminder per pending document) |
| Site record: latest activity → audit history | Same → document History tab |
| Site record: site info, linked records (project, CBR, franchise) | Site and franchise tab: site, franchise, linked records (+ Site master record) |
| Site record: franchise details tab | Franchise card (contact and email from the server) |
| Site record: documents table with versions, latest upload, due, event count | Documents tab, same columns; row opens the document |
| — | Registers tab (site's cheques, PVC, other documents) — new |
| — | Activity tab (site events, filters, export) — new |
| Document: metadata (site, ATM, document ID, franchise, signatory, owner, version, created, shared, access) | Overview tab, details list (+ Site/LOI number, location, due / approved date, e-sign) |
| Document: View document (records Viewed) | View: records Viewed and opens the stored file (no fake preview) |
| Document: Download original (Download right, records Downloaded) | Download original (same) |
| Document: Files and versions, older versions superseded + View history | Files and versions tab: originals table (superseded reason, view, download, history link) |
| Document: latest signed upload with decision, reviewer, reason | Signed uploads table (every upload, decision, reviewer, reason, download) |
| Document: Approve (Approve right) with confirmation | Review banner → Approve dialog |
| Document: Reject (Reject right), reason ≥ 10 characters | Review banner → Reject dialog, same rule |
| Document: Share revised original (Edit): reason, instructions, due date | Share revision (Edit): same fields + optional revised file; warning when approved |
| Document: workflow status steps | Workflow card |
| Document: instructions to franchisee + Send reminder (Edit) | Instructions card + Send reminder in the header |
| Document: last accessed + link to audit history | Last accessed card; History tab |
| Document: "every view, download … is recorded" note | Same note |
| — | Upload signed copy on the record (Create) — new entry point |
| — | Share original for signature (`POST /legal/docs`) — new |
| — | Request e-sign / refresh status for agreements — new |
| — | Courier tab: record dispatch, update status — new |
| Audit history: event, version, date range filters, order | History tab: same filters and order |
| Audit history: Export audit log (Export right) | Export CSV on the History card |
| Audit history: decision callout | Review / resubmission banners on the record; decisions in the uploads table |
| `/legal/:siteId/documents/:docId/audit` | Redirects to the History tab (keeps `?version=`) |
| Cheques list: filters site, ATM, franchise, type, bank, FR POD dates, Hitachi / Dexter cheque, bank POD dates, acknowledgement | Acknowledgement tabs, type, franchise, FR bank, FR POD dates, bank POD dates; search covers site, ATM, franchise, mobile, cheque and POD numbers |
| Cheques list: Apply / Reset filters | Filters apply at once; Clear |
| Cheques list: Export CSV, New, page size | Export CSV, New cheque record, rows per page |
| Cheques list: edit, delete with reason | Edit icon, delete dialog with reason (Delete or Edit right) |
| Cheques form: site + autofill, type, dispatch / POD fields, entries (min 5, add / remove), document type, documents upload, handover staff, remark | Same fields; acknowledgement added; no invented defaults |
| Cheques record: details, entries, documents, edit, delete | Same; documents download for real; history added |
| `/legal/cheques/*` aliases | Same paths, same screens |
| PVC list: filters site, ATM, franchise, mobile, model, status, PVC dates, expiry dates | Status, expiry (30 days / expired), franchise, model, issued dates, expiry dates; search covers site, ATM, franchise, mobile |
| PVC list: Export, New, Generate, View, Edit, Delete | Same (Generate opens the record's edit page) |
| PVC form: site, franchise fields, PVC and expiry dates, certificate upload, remark, status rule | Same fields and status rule; expiry ≥ issue date check |
| PVC record: details, download certificate, edit | Same + delete + history |
| Other documents list: filters site, ATM, franchise, category, ref no., status, dates | Status tabs, category, franchise, issued dates; search covers site, ATM, title, reference, authority |
| Other documents list: Export, New, view / edit / delete | Same (edit hidden once verified, Verify shortcut for reviewers) |
| Other documents form: site, category, title, ref no., authority, dates, files, remark | Same fields; no invented defaults |
| Other documents form: status select (Verify needs Approve, Return needs Reject) | Verify / Return on the record (Approve / Reject rights, maker-checker) |
| Other documents record: details, files, edit, delete | Same; downloads for real; history added; verified = locked |
| Franchisee app preview `/franchisee-app` | Current screen, unchanged |

## Gap review (v1 vs v2, 2026-12-03)
Fixed (`src/modules/legal/`, new `data.tsx`): status tiles; Franchise + Signatory columns (and CSV); name/city/location search (client-side when no digit); site details panel on upload/share dialogs; History grid search/sort/actor-role-outcome-source filters + signed approved/rejected callout; Legal sites register sort (URL), franchisee/model/MF filters, MF column, fake `LOI-<siteId>` removed, filters moved into a wrapping card bar (header overflowed); Site record facts card (tier, ATMs, MF, ATM mapped on, record owner, last activity); franchisee `/my/*` mode + "Submit signed copy"; fake defaults removed (cheque ack Pending, PVC status select, static Access/Order text); Clear keeps tab; `?source=report` kept on links; Overdue + status combined; Request e-sign hidden while Requested; site activity Load more; old v1 tab names mapped.
Backend gaps closed (2026-12-03): Site Master `atmMappedAt/atmMappedBy` (set on ATM ID change, lazily backfilled from the audit log / createdAt) shown as "ATM mapped on" for every role; recorded authorised signatory per site (`PUT /legal/sites/:ref/signatory`, "Derived" badge when unset, edit on the site record); other-document status set by update (Change status on the record, status select in the form; reason for Returned / Archived; new `Archived` status); Share revision while Under review (supersedes the waiting upload, confirm in the dialog); `/legal/docs` server-side search (franchise name, location / district / state, signatory, ids) + `needsAction` filter, so the list no longer loads everything for name searches.
Browser-verified: documents list + tiles, name search (Unity → 23), sites register, site record; no console errors.
