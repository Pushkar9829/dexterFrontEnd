# Access control — UI inventory (RBAC phase 4, frontend enforcement)

Branch `super-admin-rbac`. Backend design: `rbac-be/docs/access-control-design.md` (catalogue keys, engine, flag).

## How the UI decides now

* **One store, one check** — `src/lib/access.ts`: `GET /access/me` (+ `GET /access/catalog` for paths), cached,
  reloaded on sign-in / user switch / role change (AppShell, franchise app), cleared on sign-out and Super Admin transfer.
  * `accessCan(key, action, legacy, role?)` — plain function; `useAccess()` → `{ can, canAny, loading, perms, engine, enforced }`.
  * The **legacy** argument is today's rule, kept verbatim at the call site.
* **Flag** (`access_settings.engine`, Super Admin › Access control › Super Admin tab):
  * `legacy` (default) and `shadow` → the legacy rule answers (the server also still decides with legacy checks).
    **Behaviour today is identical** to before this phase.
  * `new` → the Super Admin's grants (`me.keys`) answer — the same thing the server enforces in that mode.
  * `/access/me` missing (demo mode, error, a stale copy of another user) → legacy.
* **v1 libs routed** (engine `new` only, canonical key = backend `LEGACY_MODULE_KEY` / `LEGACY_OPS_KEY`):
  `rbac.can` → `identity.baseline-actions`; `guard.canIn/useCanIn/guardAct` → module key; `opsCan` and
  `eod2 rightsFor` → Operations key; `rbac.masterAccess` → `system.master-*` keys. This covers, without touching the
  call sites: 47 `opsCan`, 6 `rightsFor`, 89 `canIn/useCanIn/guardAct`, 54 `can('…')`, 8 `masterAccess` uses in v2/src.
* **Paths** — `v2/src/shell/access.ts`: a path belongs to the catalogue module with the longest matching `paths`
  entry; open with View or View Own. Paths the catalogue does not cover keep the legacy rule.
  * `filterNav` — sidebar (AppShell) **and** Access control › User access › "View as" (same function, fed with the
    previewed user's effective permissions + catalogue).
  * `pageGate` — page guard (shows "Not available for your role" with the reason).
  * `routeGate` — hub tiles / tab lists / section pages (replaces `routeBlock`).
  * `linkGate` — sub-page switcher (replaces `routeBlock && serverBlock && opsAllows`).
  * The page content remounts when the deciding engine flips (key `path|legacy` → `path|new`) so every button check
    re-reads the rules; in legacy mode the key never changes.
* **Franchise app** (`v2/src/mobile`): `SCREEN_ACCESS` (screen → key) + `useScreenAccess()` (built on `useAccess`):
  More / Operations / Home tiles hidden and the screen shows "Not available" without View / View Own. Legacy: all open.

## A. Menus, hubs, page guard (shell)

| file:line | old rule | new |
|---|---|---|
| v2/src/shell/AppShell.tsx:121 | `routeBlock(classic) \|\| serverBlock(classic)` + `opsAllows(to)` per link | `filterNav(NAV, role)` → link's page module · View / View Own |
| v2/src/shell/AppShell.tsx:128 | `routeBlock(path) \|\| serverBlock(path)` | `pageGate(path, role)` |
| v2/src/shell/PageSwitch.tsx:30 | `!routeBlock && !serverBlock && opsAllows` | `linkGate(to, role)` |
| v2/src/modules/admin/AccessControl.tsx:579 | exact match of `effective.pages` against `NAV.to` | `filterNav(NAV, role, previewSubject, catalogue)` |
| v2/src/pages/GroupHub.tsx:52 | `routeBlock(path)` | `routeGate` (path's module · View) |
| v2/src/pages/overview/GroupOverview.tsx:95 | `routeBlock('/master-data/setup-tracker')` | `routeGate` → `system.master-overview` · View |
| v2/src/pages/MyWork.tsx:54 | `routeBlock('/work-management/workflow-tasks')` | `routeGate` → `comm.workflow-tasks` · View |
| v2/src/modules/operations/OperationsHome.tsx:68 | `routeBlock(i.to)` per tile | `routeGate` (ops.* keys) |
| v2/src/modules/operations/intel/common.tsx:35 | `routeBlock(tab)` | `routeGate` (`mis.ops-mis` / `mis.ai-overview`) |
| v2/src/modules/finance/FinanceHubs.tsx:16 | `routeBlock(to)` | `routeGate` (finance.* keys) |
| v2/src/modules/finance/FinanceLanding.tsx:110 | `routeBlock(to)` | `routeGate` (finance.* keys) |
| v2/src/modules/franchise/links.tsx:22 | `routeBlock(to)` | `routeGate` (franchise.* keys) |
| v2/src/modules/sites/hub/MasterOverview.tsx:50 | `routeBlock(to)` | `routeGate` (`system.master-*`, `projects.site-master`) |
| v2/src/modules/sites/ProjectsInsights.tsx:59 | `routeBlock('/projects/installation')` | `routeGate` → `projects.installation` · View |
| v2/src/modules/sites/ProjectsList.tsx:116-117, 314 | `routeBlock(installation / site master / tiles)` | `routeGate` |
| v2/src/modules/admin/Reports.tsx:66 | `routeBlock(path)` per report | `routeGate` |
| v2/src/shell/serverGates.ts:19 | `canReadPayout = PAYOUT_READERS.includes(role)` | `finance.payouts` · View |
| v2/src/shell/serverGates.ts (whole GATES / MODULE_PAGES) | role lists per path | legacy branch of `pageGate`; engine `new` uses the path's catalogue module |
| v2/src/shell/opsGates.ts (whole GATES) | `opsCan` / `rightsFor` per path | legacy branch of `filterNav` / `linkGate`; engine `new` uses the path's catalogue module |
| src/lib/rbac.ts `routeBlock` | master access, security admin, payouts, transfer approve, Franchisee web block | legacy branch; engine `new`: path module (+ `franchise.transfer-final-approval` · Approve for `/franchise/transfers/…/approve`, Franchisee web panel rule kept) |

Special paths in engine `new` (`shell/access.ts engineBlock`): `/governance/access` → Manage permissions or
`identity.roles` · View; `/franchise/transfers/:id/approve` → `franchise.transfer-final-approval` · Approve;
Franchisee on the web portal → only `/`, `/user`, `/dashboard`, `/governance/privacy/my` (panel rule, see decisions).

## B. Shared v1 helpers (routed in the helper — all their call sites follow)

| file:line | old rule | new (engine `new`) |
|---|---|---|
| src/lib/rbac.ts:137 `can(action)` | role's global action rights | `identity.baseline-actions` · action (also the Copy/no-select rule in AppShell) |
| src/lib/rbac.ts `masterAccess(role)` | `MASTER_ACCESS[role]` | `system.master-overview` → full, `system.master-project` → project, `system.master-accounts` → finance, `system.master-legal` → legal, else none |
| src/lib/guard.tsx:137 `canIn(module, action)` (+ `useCanIn`, `guardAct`, `guardAnyAct`) | module right ∩ global right | `LEGACY_MODULE_KEY[module]` · action |
| src/pages/operations/intel/opsData.ts:238 `opsCan(module, action)` | Operations matrix (+ overrides, ceiling) | `LEGACY_OPS_KEY[module]` · action |
| src/pages/operations/eod2/access.ts:101 `rightsFor(module)` | Operations matrix → persona rights | same derivation (`fromBackend`) from the granted actions of `LEGACY_OPS_KEY[module]` |

## C. Buttons and page checks replaced (`accessCan(key, action, <old rule>)`)

| file:line | old rule | catalogue key · action |
|---|---|---|
| v2/src/modules/admin/routes.tsx:38 | SA / Admin → new Operations-permissions tab | `identity.roles` · View (or Manage permissions) |
| v2/src/modules/closure/ClosureRecord.tsx:45 | approver = SA / Admin | `projects.site-closure` · Approve |
| v2/src/modules/finance/CompanySettings.tsx:125 | edit = SA / Admin | `system.company-settings` · Edit |
| v2/src/modules/franchise/ExitRecord.tsx:70 | approve exit = SA | `franchise.transfer-final-approval` · Approve |
| v2/src/modules/franchise/TransferRecord.tsx:83 | final approval / NOC override = SA | `franchise.transfer-final-approval` · Approve |
| v2/src/modules/franchise/NetworkApprovals.tsx:92 | decide registrations = SA / Admin | `franchise.network-registrations` · Approve |
| v2/src/modules/franchise/NetworkApprovals.tsx:93 | approve mapping change = SA | `franchise.transfer-final-approval` · Approve |
| v2/src/modules/franchise/NetworkProfile.tsx:259 | edit = Franchise Edit ∧ not Franchisee / Engineer / MIS | `franchise.master` · Edit |
| v2/src/modules/franchise/NetworkProfile.tsx:409 | request mapping change = SA / Admin | `franchise.mapping-requests` · Raise (server key, phase 5 follow-up; was `franchise.transfers` · Create) |
| v2/src/modules/franchise/NetworkProfile.tsx:410 | approve mapping change = SA | `franchise.transfer-final-approval` · Approve |
| v2/src/modules/franchise/NetworkProfile.tsx:841 | approve entity change = SA / Admin | `franchise.master` · Approve |
| v2/src/modules/franchise/NetworkProfile.tsx:992 | status change = SA / Admin / Project Head ∧ Franchise Approve | `franchise.master` · Approve |
| v2/src/modules/franchise/FranchiseDossier.tsx:80 | edit = Franchise Edit ∧ not Franchisee / Engineer / MIS | `franchise.master` · Edit |
| v2/src/modules/franchise/FranchiseRecord.tsx:75 | same | `franchise.master` · Edit |
| v2/src/modules/franchise/FranchiseRecord.tsx:76 | status = Franchise Approve ∧ SA / Admin / Project Head | `franchise.master` · Approve |
| v2/src/modules/franchise/wizard/SourceBy.tsx:60 | register employee / vendor source = SA / Admin | `system.setup` · Create |
| v2/src/modules/operations/dms/DmsDatabase.tsx:64 | add / edit / delete / upload / report mail = SA / Admin | `ops.dms-admin` · Edit |
| v2/src/modules/operations/intel/AiOverview.tsx:228 | run escalations = SA / Admin | `system.setup-config` · Edit |
| v2/src/modules/setup/config/api.ts:14 `isConfigAdmin` (ComplaintTypes:24, EscalationHierarchy:53, OrgUnitList:25, SlaRules:32, workflow/Notifications:146) | SA / Admin | `system.setup-config` · Edit |
| v2/src/modules/sites/TabActivity.tsx:27 | load master-data audit = SA / Admin | `identity.audit` · View |
| v2/src/modules/service/uploads/FranchiseUploadsPage.tsx:57 | review = SA / Admin / Sub-Admin / Operations | `franchise.uploads` · Verify |
| v2/src/mobile/nav.tsx `SCREEN_ACCESS` (MobileApp.tsx:149, screens/More.tsx, Operations.tsx:31/83, Home.tsx:93/123-126) | always shown | cbr→`ops.cbr`, eod→`ops.routine-eod`, alf→`ops.alf`, indent-confirmation / cash-balance→`ops.cash-loading`, sf-forecast→`ops.forecasting`, rp-rolls→`ops.rp-rolls`, dms→`ops.dms`, complaints→`ops.complaints`, chargeback→`ops.chargeback`, failed-txns→`ops.field-dispute`, transactions→`ops.txn-data` · View / View Own |

## D. Already permission-based or kept by design (no change)

| file:line | rule | why kept |
|---|---|---|
| v2/src/modules/admin/AccessControl.tsx:570, 636, 858 | Super Admin cannot be edited / is never a transfer target | Super Admin protections (phase 1), kept as built |
| v2/src/modules/admin/Roles.tsx:38, opsPermissions.tsx:45 | `accessMe.canManagePermissions` (fallback SA) | already `/access/me` |
| v2/src/shell/serverGates.ts:66 | `/governance/access` readers | already `/access/me` (+ engine branch) |
| v2/src/modules/finance/FinanceOverview.tsx:365 | `allow('Approve') && role !== 'Franchisee'` | `allow` = `useCanIn('Finance')` (routed, B); Franchisee = web panel rule |
| v2/src/modules/operations/dms/DmsDatabase.tsx:62 | `role !== 'Franchisee' && opsCan('DMS','View')` | `opsCan` routed (B); Franchisee = web panel rule |
| v2/src/modules/operations/tds/TdsList.tsx:78, TdsReport.tsx:43, TdsUpload.tsx:73 | `rights.view/create` ∧ not Franchisee | `rightsFor` routed (B); Franchisee = web panel rule |
| v2/src/modules/service/complaints/rights.ts:13 | Engineer works assigned complaints | data-scope rule the server keeps; the rest is `opsCan` (routed) |
| v2/src/modules/legal/pvc.tsx `usePvcRoles` | verifier / approver / override roles | PVC policy lists (data); since 2026-12-17 through `canChain('legal.pvc.policy', Verify / Approve / Override, legacy = the policy list)` |
| v2/src/modules/finance/approvals.ts `useStageRights` | two-stage chain membership | Finance approval chain (data); since 2026-12-17 through `canChain('finance.approval.<register>', Verify / Approve, legacy = the stored list)` |
| v2/src/modules/operations/daak/ExpensesTab.tsx:20 | demo-mode only (`!apiEnabled`) | no API path |
| v2/src/shell/AppShell.tsx:66, 130 | Franchisee → load own sites / "Franchise console" label | data loading / label, not a permission |
| v2/src/modules/franchiseApp/data/franchiseApi.ts:169 | resume session only for Franchisee | authentication, not a permission |
| v2/src/modules/sites/actions.ts:254/275, InstallationRecord.tsx:868, siteMeta.ts:163, service/lib.ts:159, complaints/record-dialogs.tsx:71, setup/workflow/EmailTemplateForm.tsx:43-47, admin/Users.tsx:310, mobile/screens/* `role:` | actor labels, API paths, recipient roles, badges | display / data, not access |
| v2/src/modules/franchiseApp/* (MobileAppShell, MobileDrawer, MobileProfileScreen) | demo role switcher | demo screens, no permissions |

## E. Former gaps — wired to the server's keys (phase-5 follow-up)

The 8 gaps of phase 4 now use the keys the server enforces (`rbac-be/docs/access-enforcement-inventory.md`). The
legacy argument is still the old role rule verbatim, so legacy / shadow behaviour is unchanged.

| file:line | old rule | catalogue key · action |
|---|---|---|
| v2/src/modules/finance/FinanceControls.tsx:45 | approval chain edit = SA / Admin | `finance.approval-chain` · Edit |
| v2/src/modules/finance/FinanceControls.tsx:111 | period close = SA / Admin | `finance.period-lock` · Close |
| v2/src/modules/finance/FinanceControls.tsx:112 | period reopen = SA | `finance.period-lock` · Control |
| v2/src/modules/operations/business/SiteExpenses.tsx:570 | over-limit approval = SA / Admin | `finance.payouts` · Approve |
| v2/src/modules/operations/cash/CashRegister.tsx:67 | delete draft cash record = SA / Admin | `ops.cbr` / `ops.cash-loading` · Control or Approve (same as the server route) |
| v2/src/modules/operations/rprolls/RpRollsList.tsx:131 | delete dispatch = SA / Admin | `ops.rp-rolls` · Control |
| v2/src/modules/legal/pvc.tsx:193 (PvcPolicy.tsx:49/94, PvcCompliance.tsx:85) | PVC policy edit / run check = SA / Admin | `legal.pvc-policy` · Edit |
| v2/src/modules/payouts/Registers.tsx:155, 348 | PAN view / MF register edit = SA / Admin / Finance | `finance.payouts` · Edit |
| v2/src/modules/payouts/Rules.tsx:138 | rules edit = SA / Admin / Finance | `finance.payout-rules` · Approve (server PATCH /payout/rules = `canSignOffRules`) |
| v2/src/modules/sites/SitesList.tsx:228 (`isAdmin`) | column chooser = SA / Admin | `system.master-columns` · Edit |

## Counts

* Hard-coded `role === / !== '…'` checks in v2/src: **49** lines (+ 21 role-list `includes(role)` checks).
  Replaced with a catalogue key: 23 entries in C (27 lines incl. the 5 `isConfigAdmin` users) and 20 path / tile gates
  in A (`routeBlock` / `serverBlock` / `opsAllows` call sites). The rest are listed in D (kept by design: Super Admin
  protections, display labels, data-scope or configurable-policy rules) or E (the 8 former gaps, now wired to server keys).
* Indirect checks now following the engine through the routed helpers (B): 204 call sites in 56 files.

## Notes

* Server enforcement of fixed `requireRole` lists, `requireMasterAccess` and file visibility is still legacy in every
  engine mode (design §2.5). With engine `new` the UI may show a button the server then refuses for keys whose legacy
  source is `roles` (e.g. a Finance user granted `projects.site-closure` · Approve). Route those server guards next.
* No frontend unit-test runner exists in the repo (no vitest in `package.json` / `v2/package.json`).

## F. Phase 5 — approval chains (Access control › Approval chains)

* New tab **Approval chains** (`v2/src/modules/admin/access/ChainsTab.tsx`, client in `access/api.ts`): chains listed by
  section (badge "custom" when they differ from the defaults), step editor (drag / ↑↓ order within the workflow order,
  label, role multi-select incl. custom roles, "…or anyone holding" catalogue key · action, maker-checker toggle —
  locked on where the workflow has a built-in check, amount threshold on additional sign-offs, notify roles + L1–L5),
  "who acts at each step" preview (`POST /access/chains/:key/preview`), Defaults / Discard, save with reason
  (`PUT /access/chains/:key` → new version; rollback via History). Only the Super Admin edits; everyone who can read
  Access control sees it read-only. History shows `chain` changes.
* `src/data/cbrApi.ts` `run`: a 202 "signed, waiting for the next approver" answer (engine `new` + extra sign-off) is
  shown as a message and not cached as a record. Other workflow screens: follow-up (backend `docs/approval-chains.md` §5).
* The approval buttons themselves keep their phase-4 checks (`opsCan` etc.); in engine `new` a chain-only approver
  (role list without the catalogue grant) is accepted by the server but may not see the button until it is also
  granted — follow-up: expose the user's chain steps in `/access/me`.

## G. Phase 6 — chain-aware buttons, 202 sign-offs, franchise app

* `src/lib/access.ts`: `/access/me` now carries `chains` (`{ [chainKey]: { [transition]: boolean } }`);
  `accessCanChain(chainKey, transition | transition[], legacy, role?)` / `useAccess().canChain(...)` — engine `new` →
  the server's chain answer (role lists ∪ alternatives); legacy / shadow / not loaded / older server → `legacy`.
* Approval buttons of the 17 chains wrapped (`legacy` = the old check verbatim, record rules kept outside):

| Chain | File | Transition(s) |
|---|---|---|
| `ops.cbr.record` / `ops.cash-loading.record` | v2/src/modules/operations/cash/CashRecord.tsx, CashReview.tsx | Verify, Approve, Return/Reject `Verify\|Approve` (Reject at Pending Approval = Approve), Submit |
| `ops.routine-eod.request` / `ops.cash-audit-eod.request` | operations/eod/EodRecord.tsx | Verify, Approve, Return/Reject `Verify\|Approve` |
| `ops.monthly-eod.month` | operations/eod/MonthlyEod.tsx | Verify, Approve |
| `ops.alf.request` | operations/alf/AlfRegister.tsx | Verify, Approve, Reject `Verify\|Approve` |
| `ops.forecasting.cash` / `ops.forecasting.alf` | operations/business/BmCashForecast.tsx, AlfForecast.tsx | Approve (legacy `true`: no check existed) |
| `ops.field-dispute.case` | service/disputes/FtdRecord.tsx | Verify, Process, Approve, Return `Verify\|Process\|Approve`, Reject `Verify\|Approve` |
| `ops.chargeback.case` | service/disputes/CbRecord.tsx | Review, Approve (approve + send back) |
| `ops.complaints.crm-check` | service/complaints/ComplaintRecord.tsx | Verify (verify & close) |
| `ops.penalty.decision` | operations/nontxn/NonTxnPenalty.tsx | Approve |
| `projects.site-closure.fnf` | closure/ClosureRecord.tsx | Approve (approve / reject) |
| `ops.wla-indent.indent` | operations/wlaindent/WlaIndent.tsx | Review, Approve, Reject `Approve\|Review` |
| `ops.postal.outward` | operations/daak/OutwardTab.tsx | Approve |
| `hr.expenses.claim` | people/hrms/ExpenseRecord.tsx, Expenses.tsx | the claim's stage (Senior / HR / Admin / Finance) |
| `finance.payouts.batch` | payouts/RunRecord.tsx, Release.tsx | Submit, Approve (approve / reject), Release |

* 202 handling: `src/lib/api.ts` throws a 202 `{ pendingApproval: true }` body as `PendingApprovalError`
  (`isPendingApproval`), so no store caches it as a record; `opsApi` / `bizApi` `toastError` show it as an info toast;
  the data wrappers (`cbrApi`, `alfApi`, `failedTxnDisputes`, `chargeBackDisputes`, `daakData`, payouts `actions.ts`)
  return `{ ok: false, pending: true, error }`. The 9 multi-sign screens (CBR / Cash Loading, ALF, FTD, chargeback,
  WLA indent, outward dak, site closure, payout batch) show "Your approval is recorded — waiting for …", re-read the
  record, and show `<ChainSignoffs>` (`v2/src/shell/ChainSignoffs.tsx`, `GET /access/chains/:key/signoffs/:refId`;
  renders nothing when no sign-off is pending).
* Franchise app (`v2/src/mobile`): `SCREEN_ACCESS` entries may list several keys (CBR or Cash Loading, Routine or
  Cash Audit EOD), WLA / TDS views gated by `ops.wla-statement` / `ops.tds-letter`, and the create / submit / raise
  buttons go through `useActionAccess()` (legacy argument `true` = today). Data scope: the app uses `/my/*` and the
  franchise-scoped shared endpoints only (server `ownFranchiseOnly` / `frScope`). Open points: some loaders still
  request blocked modules in `new` mode (403 ignored); backend catalogue panels should tag `ops.forecasting`,
  `ops.rp-rolls`, `ops.txn-data`, `ops.monthly-eod` as franchise-app keys. The `/my/*` writes that were looser on the
  server than in the UI (RP roll request, SF forecast create / fix, daily TXN entry) now check the same key · action
  in `new` (backend `access-enforcement-inventory.md` §7).

## H. Finance approval chain + PVC policy as approval chains (2026-12-17)

Backend `docs/approval-chains.md` §6. UI:

* `v2/src/modules/admin/access/ChainsTab.tsx`: lists the 4 new chains (`finance.approval.security-deposits` / `.clf`
  / `.gst-invoices` under Finance, `legal.pvc.policy` under Legal). A chain that follows its store shows the badge
  "follows Finance" / "follows PVC policy" and an info box (defaults = the stored lists; saving makes the chain decide
  in `new`; saving the unchanged defaults keeps it following; the Super Admin acts only when listed). `?chain=<key>`
  pre-selects a chain (links from the old editors). `api.ts` `Chain` gains `legacyRoles`, `followsStore`.
* `v2/src/modules/finance/FinanceControls.tsx` `ApprovalChainCard`: engine `new` (`managedByAccessChains` from `GET
  /finance/approval-chain`) → read-only + "Managed in Access control › Approval chains" link; legacy / shadow
  unchanged.
* `v2/src/modules/legal/PvcPolicy.tsx`: engine `new` → the verifier / approver / override role checkboxes read-only
  with the same link (other policy fields stay editable; the server refuses only role-list changes, 409
  `CHAIN_MANAGED`).
* `v2/src/modules/finance/approvals.ts` `useStageRights` and `v2/src/modules/legal/pvc.tsx` `usePvcRoles`: `canChain`
  with the old role-list check as `legacy`.
* `src/lib/access.ts` `accessCanChain`: when the server sent a row for the chain it is used for the Super Admin too
  (the Super Admin is not bypassed on these role-list chains, as today); without a row the Super Admin still passes.
