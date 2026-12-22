# UI scan, 21.12.2026

**Scope:** six sections: HR Management, Identity & Access, System Configuration, Legal & Compliance, Franchise Network and Projects.

**Method:** 116 views were checked on localhost:5322, signed in as the Admin persona. For each of the 31 pages the scan covered the page, every tab, the first record (and its tabs) and the New/Add form. Values are the sizes the browser actually draws, not class names.

## 1. Format issues (page by page)

### Button colours not following the standard
The standard is:
- Open/View/History: blue outline
- Edit/Change/Reset: amber
- Delete/Reject/Deactivate/Cancel: red
- Approve/Verify: green

| Page | Button | Now | Should be |
|---|---|---|---|
| Legal › Documents (`/legal`), all type tabs | Open, View | grey | blue |
| Legal › Site record `/legal/SITE-…` | Open document | grey | blue |
| Legal › FM checks, PVC, Other documents (lists and records) | View, View certificate | grey | blue |
| Legal › Other documents record | Change status | grey | amber |
| Franchise › Registration record › Documents tab | View | grey | blue |
| Franchise › KYC queue | Open KYC case | filled | blue |
| Projects › Engineer mapping › Engineer-wise | View sites | grey | blue |
| Projects › Manager mapping | Change | grey | amber |
| Projects › Site master record (all 6 tabs) | History | grey | blue |
| Projects › Site master record | Open installation | filled | blue |
| Projects › Apna App › New registration | Reset password | grey | amber |
| HR › Employee record `/onboarding/users/ONB-…` | Deactivate | grey | red |
| HR › Employee record | Edit | filled | amber |
| HR › Employee record | History | grey | blue |
| Identity › User record (all 6 tabs) | Reset MFA | grey | amber |
| Identity › User record › Rights | Edit in Access control | grey | amber |
| System Config › Address master | History | grey | blue |
| System Config › Security policy | Reset to defaults | grey | amber |

### Description sentence under the title (should be in the (i))
- Franchise › Exits list: "One exit flow for SMF, MF and FR…"
- Identity › Alerts: "Alerts go to the affected user and to security@…"
- System Config › Security policy: "Hashing (Argon2id) and the plain-text ban are enforced…"

The grey line under the title on the KYC, transfer and exit records is record info (ID, application, LOI, date). That is intended.

### Text too small (under 11 px)
- **Identity › Access control › Permissions:** 122 labels at 10 px (the module keys under each name). The matrix also shows a horizontal scrollbar, and the last column is cut ("Verif…").
- **Identity › Users & access list and the Add user form:** 15 labels at 10 px.
- **Projects › Site installation record:** 14 labels at 10 px on all 7 stage tabs. The stage cards also cut names short ("Franchise & Si…", "Equipment Ins…", "Operational A…"), and the stage heading's note is cut off.
- **Projects › Site master record:** 6 labels at 10 px.
- **HR › Expenses (Claims):** 5 labels at 10 px. Its labels are also a mix of 12 and 13 px.
- **System Config › Masters:** 6 labels at 10 px.

### Forms
- **Projects › Site installation record:** stages 1, 3, 4, 5 and 7 have no pinned bottom bar. The actions sit in the header instead (Franchise app / Request correction / Submit to Admin).
- **System Config:** button heights are mixed on the same page:
  - Masters: 27, 28, 32 and 33 px.
  - Security policy: 28, 32, 40 and 55 px.
  - Company settings: 22, 28, 32 and 40 px.

## 2. Inconsistencies across all six sections

### Things that are already consistent
- Every page has the crisp layout and a breadcrumb.
- Tabs are chips everywhere.
- Table headers are the same on all 70 tables (11 px, bold, uppercase) and table cells are 13 px.
- Labels are 12 px on 249 fields; only 5 are 13 px.
- Inputs are 32 px tall, except 51 filter inputs at 28 px.

### Text sizes in use
12 different sizes are drawn: 10, 10.5, 11, 11.5, 12, 12.5, 13, 15, 16, 17, 18 and 22 px. Most are half-steps like 10.5, 11.5 and 12.5. In the code there are about 20 hand-set sizes, from 7.5 px to 28 px.

### Button heights in use
12 different heights: 18, 22, 27, 28, 32, 33, 36, 40, 48, 53, 55 and 57 px. The standard has two: 28 (small, rows and toolbars) and 32 (bars and forms).

### Page title size
The page title is drawn at 12.5 px, the same as body text, because it sits inside the breadcrumb chip.

## 3. Font family and type scale

**Today:** Inter (loaded from Google Fonts), used on every screen, plus a monospace font for IDs and codes.

**Proposed scale:** six sizes, each with a fixed use.

| Token | Size / line height | Weight | Used for |
|---|---|---|---|
| caption | 11 / 16 | 600, uppercase for table headers | table headers, badges, chip counts, helper text |
| label | 12 / 16 | 500 | field labels, meta lines, small buttons, breadcrumb |
| body | 13 / 20 | 400 | table cells, field values, paragraphs, default buttons |
| title | 15 / 22 | 600 | card titles, modal titles |
| page | 18 / 26 | 700 | page title (optional: only if we show it bigger than the breadcrumb chip) |
| stat | 22 / 28 | 700 | KPI numbers |

The rule is no size under 11 px. Every 10, 10.5 and 11.5 becomes 11, and every 12.5 becomes 12 or 13 depending on its role. Numbers use tabular figures so columns line up.

**Font choices:**
1. **Inter**: keep the current font and only fix the sizes.
2. **IBM Plex Sans**: a business/banking look, clear digits, a bit wider.
3. **Plus Jakarta Sans**: modern and rounded, a softer look.
4. **Manrope**: compact and geometric, good in dense tables.
