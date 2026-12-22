# Dexter v2: UX review and simplification plan (for discussion)

Status: **discussion only.** No existing code has been changed. This folder (`frontend-v2`) will hold the v2 UI once the plan below is agreed.

Scanned on 2 Dec 2026: the Dexter web app running locally (Super Admin), every sidebar hub, and the main flows. The reference design is the MealJi Admin console (`C:\officeProjects\mealJiBackend\mealJiAdmin`, `design-system/README.md` + `tokens.json`).

---

## 1. Why it feels messy: the numbers

| | Dexter today | MealJi Admin |
|---|---|---|
| Routes / screens | **380** | 60 |
| Sidebar | 12 items, each opens a **hub of tiles** | 7 groups, ~40 direct links |
| Clicks to reach a screen | 2–5 (hub → sub-hub → page → tab) | 1 (sidebar link) |
| Sidebar search | none (global search in header only) | yes, filters the menu |
| Landing page of a module | tiles or a dashboard | the working list |

Examples of depth:
- **Payout approvals**: Finance → Account Management → Payouts → Accounts → Approvals (5 levels). Payouts, the main money flow, does not appear in the sidebar at all.
- **GST invoice**: Finance → GST → GST Invoice → list.
- **Complaints**: Operations → Complaints opens a *Management dashboard* with 6 tabs. The complaint list is at the bottom of that dashboard.

## 2. What is confusing (ranked by impact)

### A. Same thing in several places
| Topic | Where it appears today |
|---|---|
| **Approvals** | Onboarding › Approvals, Tasks › Approval pending, Operations › Franchise uploads, Governance › Devices, Projects › Site installation, Payout › Accounts › Approvals, Legal, HRMS, Broadcast… (approve/reject actions exist on ~45 pages across 14 modules) |
| **Users** | Onboarding › Users / Employee management *and* Governance › Users & access |
| **Permissions** | Governance › Roles & permissions *and* Operations › Masters & permissions (separate matrix + per-person overrides) |
| **KYC** | Onboarding › KYC management, Master Data › Legal tracking, Operations › Franchise uploads (app KYC) |
| **Legal status per site** | Legal module *and* Master Data › Legal tracking |
| **Bank / settlement accounts** | Master Data › Account mapping *and* Finance › Account management *and* Payouts › Accounts |
| **TDS** | Operations › TDS letters *and* Finance › Account management (TDS compliance) |
| **Cash loading** | Operations › Cash loading register, Finance › CLF, Operations › BM cash forecast, Operations › ALF (ALF also inside forecast) |
| **Notices to staff** | Work Management › Broadcast *and* Governance › Push notifications |
| **"Reconciliation"** | the WLA Statement tile is tagged Reconciliation, and a separate Reconciliation tile means failed-txn / charge-back disputes |
| **Quick access panels** | Operations and Finance repeat their own tiles in a "Quick access" box on the same page |

### B. Screens that look real but are not
- **Onboarding › Approvals uses hardcoded sample rows** (APP-2026-081…086, October dates), even against the live backend. It looks like the central approvals inbox but approves nothing real. Same pattern on Finance › Staff salary / Staff expense records.
- The dashboard's **Project status** card shows software build progress ("HRMS 75%, WhatsApp CRM 45%"), not business data.
- The dashboard shows a **"Sponsored" advert pop-up**.

### C. Visual noise
- The user's **name/email watermark** tiles across every screen. It is a security-policy setting, so we can keep the option but make it lighter.
- Spec section numbers shown to users (Master Data tiles "§9, §12, §8.7…").
- ALL-CAPS tile titles plus a coloured tag on every tile ("SERVICE DESK", "CASH BALANCING"…). Every tile looks equally important.
- Long technical descriptions on hub pages ("The Project Site Register is the project view of Master Data › Site Master…").

### D. Lists hidden behind dashboards
Complaints, Master Data and Operations › AI open on charts and KPIs. Daily users want the list they work on first; the dashboard should be one tab.

### E. Tasks are 9 tiles of one list
Command center, My tasks, Today, Daily routine, Monthly, Overdue, Waiting/blocked and Approval pending are all filters of the same task list.

### F. Sign-in from a new device asks for two codes in a row
The MFA code, then a separate "verify this new device" code, both sent to the same email. They can be one step.

### G. Site information is scattered
One ATM site's status (legal docs, installation stage, engineer/RM mapping, accounts, TIS, uploads, complaints, CBR/EOD) is spread across Master Data, Projects, Legal, Finance and Operations. There is no single **site page** that shows everything about one ATM.

---

## 3. The MealJi design we will follow

From `mealJiAdmin/design-system`:
- **Shell**: 192px white sidebar (collapses to a 56px icon strip, opens on hover, can be pinned); menu **search**; groups with plain titles; sections start closed except the current one; links hidden when the role lacks permission.
- **Every page** = PageHeader (title, one-line description, primary action on the right), then content.
- **List pages fill the window**: toolbar stays, only the table scrolls, pagination below. Detail pages use tabs; settings pages use a 240px grouped menu plus a detail column.
- **Dense and calm**: Inter 13px base, 32px controls, 8px radius, 1px borders, almost no shadows, grey canvas with white cards.
- **One brand colour, rationed**: it only marks the primary action or "you are here". Status uses 4 fixed families (success / warning / danger / info), always with a word, never colour alone.
- **Writing**: sentence case, verbs on buttons ("Approve refund"), past tense for results ("Refund approved"), errors say how to fix, empty states say what will appear. No ALL CAPS, no emoji.
- Ready components: Sidebar, PageHeader, DataTable, Pagination, Tabs, Modal, Field, Badge/StatusBadge, StatCard, DetailList, EmptyState, GroupedMenu, Toast, OtpInput, SearchInput, Switch.

**Open question:** MealJi's brand colour is orange; Dexter's is blue. Proposal: take MealJi's structure and components, but keep **Dexter blue** as the brand colour.

---

## 4. Proposed v2 navigation (all features kept, nothing removed)

Sidebar with direct links in plain-named groups, MealJi-style. Each link opens the working list.

1. **Overview**: Dashboard · **My work** (one inbox: my tasks + everything waiting for my approval) · Reports
2. **Sites & franchises**: Sites (one **Site page** per ATM with tabs: Details, Legal, Installation, Team mapping, Accounts, TIS, Uploads, Complaints, Cash) · Franchises · Site installation
3. **Service**: Complaints · Disputes & charge-backs · Postal & courier
4. **Cash & ATM operations**: CBR · EOD · Cash loading (register + forecast + ALF together) · Transactions · WLA statement · RP rolls / HAMP
5. **Money**: Payouts · Security deposit · Cash loading funds (CLF) · GST · TDS (letters + compliance) · Bank & settlement accounts · Site expenses · HR payments
6. **Legal**: one **Legal documents** list with type filter (LOI, Affidavit, Agreement, PVC, Cheques, Other) and the same approve flow
7. **People**: Employees · Attendance · Leave · Expenses
8. **Communication**: Email · Announcements (Broadcast + Push merged)
9. **Access control**: Users & access (one place: create user, role, block, MFA reset, force logout) · Roles & permissions (one matrix, plus per-person exceptions for every module) · Devices · Sessions & login history · Security alerts · Audit log
10. **Privacy (DPDP)**: Consent · Rights requests · Grievances · Breaches · Retention · Vendors
11. **Settings**: Masters & categories · SLA & escalation rules · Security policy · Backup

Rules for every module:
- Open on the **list**; dashboard/KPIs become a tab or a small header strip.
- **One primary action** per page header (e.g. "Raise complaint").
- Every approval also appears in **My work**. The backend already creates a workflow task for each approval (`emitWorkflow`), so this is a UI change, not a new system.
- Use one word for one thing. "Reconciliation" only means statement reconciliation; disputes are "Disputes".
- Remove the duplicate Quick access panels, § numbers and the advert; replace the Project status card with real business KPIs.

Sign-in: merge MFA + new-device verification into **one code step**.

---

## 5. How v2 would be built (proposal)

- **Folder**: `C:\free\dexter\frontend-v2`, a new Vite + React + TS + Tailwind app.
- **Same backend, same data.** v2 reuses the existing data/API layer (`frontend/src/data`, `src/lib/api.ts`) so business rules are not rewritten. Only the screens are new. Recommended: import it through a path alias at first; move it to a shared package later.
- **Old UI stays live** until v2 covers a module. Both can run side by side (e.g. v2 on its own Vercel URL) so the client can compare.
- **Order** (each step is usable on its own):
  1. Shell (MealJi sidebar + search + permissions), sign-in, Dashboard, **My work** inbox
  2. Sites + Site page, Complaints
  3. Cash & ATM operations
  4. Money (Payouts first)
  5. Legal, People, Communication
  6. Access control, Privacy, Settings
- Fix the fake screens (Onboarding approvals, staff salary/expense) as part of the module they belong to.

## 6. Questions to decide together

1. Is the grouping in §4 right for how the client's teams actually work (Operations, Finance, Legal, Projects, field staff)?
2. Should **My work** (one approvals + tasks inbox) be the home page for everyone except management?
3. Brand colour: Dexter blue in the MealJi layout (proposed), or switch to MealJi orange?
4. Start with step 1 + 2 from §5 as the first v2 milestone?
5. The franchisee **Android app**: restyle it the same way now, or after the web v2?
6. Keep the name watermark (security policy) but make it lighter, or turn it off for internal staff?
