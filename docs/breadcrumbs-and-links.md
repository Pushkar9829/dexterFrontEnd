# Dexter v2: breadcrumbs, tabs, links and buttons

Crawled on 20 Dec 2026 on http://localhost:5322, signed in as the **Admin** demo account (meera.iyer). Pages the Admin role cannot open are not in this list. Each page was opened from its own section, so the breadcrumb is the one a user sees when they come from the sidebar. "Opens" is the address the link goes to; buttons that open a dialog, save, approve or delete were **not** clicked, so they show the label only. Record IDs in addresses are written as `:id`. Communication Hub addresses were updated on 22 Dec 2026, when those pages moved under `/communication-hub/...`; its button names are from the first crawl.

## Communication Hub

### /section/communication-hub/overview

- **Breadcrumb:** Communication Hub (/section/communication-hub) › Overview
- Link **Waiting for approval254** → `/communication-hub/my-work`
- Link **Overdue tasks192** → `/communication-hub/team-tasks/command-center`
- Buttons: Refresh

### /communication-hub/my-work

- **Breadcrumb:** Communication Hub (/section/communication-hub) › My work

### /communication-hub/notifications

- **Breadcrumb:** Communication Hub (/section/communication-hub) › Notifications
- Buttons: Refresh, Export CSV, Mark all read
- Row buttons: Mark read, Open

### /communication-hub/email/inbox

- **Breadcrumb:** Communication Hub (/section/communication-hub) › Email
- **Tabs:**
  - **Inbox (18)** → `/communication-hub/email/inbox?range=30`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **DXUP70035** → `/communication-hub/email/case/DXUP70035`
    - Link **CMP-000001** → `/communication-hub/email/case/CMP-000001`
    - Link **BAT-00001** → `/communication-hub/email/case/BAT-00001`
    - Link **CMP-000003** → `/communication-hub/email/case/CMP-000003`
    - Link **CMP-000004** → `/communication-hub/email/case/CMP-000004`
    - Link **CMP-000005** → `/communication-hub/email/case/CMP-000005`
    - Link **CMP-000006** → `/communication-hub/email/case/CMP-000006`
    - Link **CMP-000007** → `/communication-hub/email/case/CMP-000007`
    - Link **CMP-000008** → `/communication-hub/email/case/CMP-000008`
    - Link **LEG-AFF-SIT-AHM-0001** → `/communication-hub/email/case/LEG-AFF-SIT-AHM-0001`
    - Link **SIT-JAI-0001** → `/communication-hub/email/case/SIT-JAI-0001`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], [Star], [Archive], [Mark as read], [Unstar], [Mark as unread]
  - **Starred** → `/communication-hub/email/starred?range=30`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **CMP-000002** → `/communication-hub/email/case/CMP-000002`
    - Link **CMP-000001** → `/communication-hub/email/case/CMP-000001`
    - Link **BAT-00001** → `/communication-hub/email/case/BAT-00001`
    - Link **SIT-JAI-0001** → `/communication-hub/email/case/SIT-JAI-0001`
    - Link **CMP-000003** → `/communication-hub/email/case/CMP-000003`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], [Unstar], [Archive], [Mark as unread], [Mark as read]
  - **Sent** → `/communication-hub/email/sent?range=30`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **CMP-000002** → `/communication-hub/email/case/CMP-000002`
    - Link **CMP-000001** → `/communication-hub/email/case/CMP-000001`
    - Link **BAT-00001** → `/communication-hub/email/case/BAT-00001`
    - Link **SIT-JAI-0001** → `/communication-hub/email/case/SIT-JAI-0001`
    - Link **SIT-AHM-0001** → `/communication-hub/email/case/SIT-AHM-0001`
    - Link **CMP-000003** → `/communication-hub/email/case/CMP-000003`
    - Link **GST-0001** → `/communication-hub/email/case/GST-0001`
    - Link **CHQ-00001** → `/communication-hub/email/case/CHQ-00001`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], [Unstar], [Archive], [Star]
  - **Scheduled** → `/communication-hub/email/scheduled?range=30`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **BAT-00001** → `/communication-hub/email/case/BAT-00001`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], [Star], [Archive]
  - **Drafts** → `/communication-hub/email/drafts?range=30`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **CMP-000004** → `/communication-hub/email/case/CMP-000004`
    - Link **CHQ-00001** → `/communication-hub/email/case/CHQ-00001`
    - Link **CMP-000001** → `/communication-hub/email/case/CMP-000001`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows]
  - **Archived** → `/communication-hub/email/archived?range=30`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **SIT-PNQ-0001** → `/communication-hub/email/case/SIT-PNQ-0001`
    - Link **LEG-AFF-SIT-AHM-0001** → `/communication-hub/email/case/LEG-AFF-SIT-AHM-0001`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], [Star], [Move to inbox], [Mark as read], [Mark as unread]
  - **All** → `/communication-hub/email/archived?range=30`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **SIT-PNQ-0001** → `/communication-hub/email/case/SIT-PNQ-0001`
    - Link **LEG-AFF-SIT-AHM-0001** → `/communication-hub/email/case/LEG-AFF-SIT-AHM-0001`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], [Star], [Move to inbox], [Mark as read], [Mark as unread]
  - **Assigned to me** → `/communication-hub/email/archived?range=30&tab=assigned`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **SIT-PNQ-0001** → `/communication-hub/email/case/SIT-PNQ-0001`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], [Star], [Move to inbox], [Mark as read], [Mark as unread]
  - **Mentions** → `/communication-hub/email/archived?range=30&tab=mentions`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], All time, Clear filters

### /communication-hub/announcements

- **Breadcrumb:** Communication Hub (/section/communication-hub) › Announcements
- Link **Reports** → `/communication-hub/announcements/reports`
- Link **New announcement** → `/communication-hub/announcements/create`
- Buttons: Export
- Row buttons: Approve, Changes, [Reject], Reschedule, Cancel

### /communication-hub/push-notifications

- **Breadcrumb:** Communication Hub (/section/communication-hub) › Push notifications
- Buttons: Create push notification
- Row buttons: [Preview], Deactivate, [Delete], Activate

### /communication-hub/email-templates

- **Breadcrumb:** Communication Hub (/section/communication-hub) › Email templates
- Link **Email log** → `/communication-hub/email-log`
- Buttons: New template, Reset, Export CSV
- Row link **ACCESS_CHAIN_STEP_DUE** (each row) → `/communication-hub/email-templates/ACCESS_CHAIN_STEP_DUE`
- Row link **ALF_VERIFY** (each row) → `/communication-hub/email-templates/ALF_VERIFY`
- Row link **CBR_APPROVE** (each row) → `/communication-hub/email-templates/CBR_APPROVE`
- Row link **CBR_SUBMIT** (each row) → `/communication-hub/email-templates/CBR_SUBMIT`
- Row link **CBR_VERIFY** (each row) → `/communication-hub/email-templates/CBR_VERIFY`
- Row link **CHARGEBACK_PENDING** (each row) → `/communication-hub/email-templates/CHARGEBACK_PENDING`
- Row link **CL_APPROVE** (each row) → `/communication-hub/email-templates/CL_APPROVE`
- Row link **CL_SUBMIT** (each row) → `/communication-hub/email-templates/CL_SUBMIT`
- Row link **COMPLAINT_ASSIGN** (each row) → `/communication-hub/email-templates/COMPLAINT_ASSIGN`
- Row link **DISPUTE_APPROVE** (each row) → `/communication-hub/email-templates/DISPUTE_APPROVE`

### /communication-hub/email-log

- **Breadcrumb:** Communication Hub (/section/communication-hub) › Email log
- Buttons: Reset, Export CSV
- Row link **TASK_OVERDUE** (each row) → `/communication-hub/email-templates/TASK_OVERDUE`
- Row buttons: View

### /communication-hub/workflow-tasks

- **Breadcrumb:** Communication Hub (/section/communication-hub) › Workflow tasks
- Buttons: Simulate module event, Run escalation check, Columns9/13, Download

### /communication-hub/team-tasks

- **Breadcrumb:** Communication Hub (/section/communication-hub) › Team tasks
- **Tabs:**
  - **Task list** → `/communication-hub/team-tasks`
    - Link **Create task** → `/communication-hub/team-tasks/create`
    - Buttons: Export CSV, Quick create
    - Row buttons: Reassign
  - **Command centre** → `/communication-hub/team-tasks/command-center`
    - Link **Team tasks** → `/communication-hub/team-tasks`
    - Link **Create task** → `/communication-hub/team-tasks/create`
    - Link **Tasks in period98 open · 1 closed** → `/communication-hub/team-tasks?tab=all`
    - Link **Overdue (open)0** → `/communication-hub/team-tasks?tab=overdue`
    - Link **Awaiting approval1** → `/communication-hub/team-tasks?tab=approval`
    - Link **Waiting / blocked2** → `/communication-hub/team-tasks?tab=blocked`
    - Link **Operations** → `/communication-hub/team-tasks?tab=blocked&department=Operations`
    - Link **WT-1009** → `/communication-hub/team-tasks/my/WT-1009`
    - Link **Projects** → `/communication-hub/team-tasks?tab=blocked&department=Projects`
    - Link **WT-1008** → `/communication-hub/team-tasks/my/WT-1008`
    - Buttons: Reassign tasks
    - Row link **Franchise** (each row) → `/communication-hub/team-tasks?tab=all&department=Franchise`
    - Row link **Operations** (each row) → `/communication-hub/team-tasks?tab=all&department=Operations`
    - Row link **Projects** (each row) → `/communication-hub/team-tasks?tab=all&department=Projects`

## Franchise Network

### /section/franchise-network/overview

- **Breadcrumb:** Franchise Network (/section/franchise-network) › Overview
- Link **Franchises1,29013,429 ATMs** → `/franchise`
- Link **Applications208** → `/onboarding/applications`
- Link **KYC records165** → `/kyc`
- Buttons: Refresh

### /franchise

- **Breadcrumb:** Franchise Network (/section/franchise-network) › Master data
- Buttons: Refresh, Filters, Columns, Export CSV
- Row link **APP-2026-0209** (each row) → `/onboarding/applications/:id`
- Row link **FR-TS-01003** (each row) → `/franchise/master-data/:id`
- Row link **SITE-RJ-0901** (each row) → `/master-data/sites/:id`

### /onboarding/applications

- **Breadcrumb:** Franchise Network (/section/franchise-network) › Franchise registrations
- Buttons: Refresh, New application, Filters, Export CSV
- Row link **Deepak Mishra** (each row) → `/onboarding/applications/:id`
- Row buttons: Copy ID

### /kyc

- **Breadcrumb:** Franchise Network (/section/franchise-network) › KYC queue
- Buttons: Refresh, Open KYC case, Filters, Export CSV
- Row link **FR-APP-2583** (each row) → `/kyc/verification/:id`

### /operations/franchise-uploads

- **Breadcrumb:** Franchise Network (/section/franchise-network) › Franchise uploads
- Buttons: Refresh, To review0, Approved0, Rejected0, All0, Filters, Export CSV

### /master-data/staff

- **Breadcrumb:** Franchise Network (/section/franchise-network) › Staff / team mapping
- **Tabs:**
  - **Current mapping (1290)** → `/master-data/staff`
    - Buttons: Refresh, Filters1, Export CSV
    - Row buttons: History, Change
  - **Change request** → `/master-data/staff`
    - Buttons: Refresh, Cancel, Save draft, Submit for approval
  - **Mapping approval (0)** → `/master-data/staff`
    - Buttons: Refresh, Export CSV
  - **Mapping history** → `/master-data/staff`
    - Buttons: Refresh, Filters1, Export CSV

### /franchise/transfers

- **Breadcrumb:** Franchise Network (/section/franchise-network) › Franchise mapping
- Buttons: Refresh, Transfer history, New transfer request, Filters, Export CSV
- Row link **TRF-1047** (each row) → `/franchise/transfers/:id`
- Row buttons: Open

### /franchise/exits

- **Breadcrumb:** Franchise Network (/section/franchise-network) › Franchise exits
- Buttons: Refresh, New exit request, Filters, Export CSV
- Row link **EXT-0204** (each row) → `/franchise/exits/:id`
- Row buttons: Open

## Projects

### /section/projects/overview

- **Breadcrumb:** Projects (/section/projects) › Overview
- **Tabs:**
  - **Department-wise** → `/section/projects/overview`
    - Link **ATM sites51683 operational** → `/master-data/sites`
    - Link **Installations running20 awaiting admin approval** → `/projects/installation`
    - Buttons: Refresh, Download
  - **AI pending tasks (1025)** → `/section/projects/overview`
    - Link **ATM sites51683 operational** → `/master-data/sites`
    - Link **Installations running20 awaiting admin approval** → `/projects/installation`
    - Buttons: Refresh, Filters, Export CSV
    - Row link **SITE-GJ-0157** (each row) → `/master-data/sites/:id`
  - **AI insights** → `/section/projects/overview`
    - Link **ATM sites51683 operational** → `/master-data/sites`
    - Link **Installations running20 awaiting admin approval** → `/projects/installation`
    - Buttons: Refresh, Apply, 1Which FR's sites are still incomplete?142 found, Export CSV, 2Which project step is pending for each site?484 found, 3Which department has not finished its work?5 found, 4Which employee / user has work pending?14 found, 5Which document has not been uploaded (or must be re-uploade, 6Which site's Agreement is pending?226 found, 7Which franchise's bank account mapping is pending?129 found, 8Which site has no engineer mapped?394 found, 9Which sites are stuck in one stage for more than 30 days?42, 10Which projects are delayed beyond the set time?449 found
  - **Employee-wise** → `/section/projects/overview`
    - Link **ATM sites51683 operational** → `/master-data/sites`
    - Link **Installations running20 awaiting admin approval** → `/projects/installation`
    - Buttons: Refresh, Filters, Export CSV
  - **Completion prediction** → `/section/projects/overview`
    - Link **ATM sites51683 operational** → `/master-data/sites`
    - Link **Installations running20 awaiting admin approval** → `/projects/installation`
    - Buttons: Refresh, Filters, Export CSV
    - Row link **SITE-DL-0050** (each row) → `/master-data/sites/:id`
  - **Pending alerts** → `/section/projects/overview`
    - Link **ATM sites51683 operational** → `/master-data/sites`
    - Link **Installations running20 awaiting admin approval** → `/projects/installation`
    - Buttons: Refresh, Filters, Remind all High (798), Export CSV
    - Row link **SITE-GJ-0157** (each row) → `/master-data/sites/:id`
    - Row buttons: Send reminder

### /master-data/sites

- **Breadcrumb:** Projects (/section/projects) › Site master
- Buttons: Refresh, Filters, Columns, Export CSV

### /master-data/engineers

- **Breadcrumb:** Projects (/section/projects) › Engineer mapping
- **Tabs:**
  - **Assign engineer** → `/master-data/engineers`
    - Buttons: Refresh, Cancel, Save draft, Submit mapping
  - **Engineer-wise (25)** → `/master-data/engineers`
    - Buttons: Refresh, Filters, Export CSV
    - Row buttons: View sites
  - **Without engineer (394)** → `/master-data/engineers`
    - Buttons: Refresh, Filters, Export CSV
    - Row link **SIT-AHM-0001** (each row) → `/master-data/sites/:id`
    - Row buttons: Assign
  - **Mapping history (0)** → `/master-data/engineers`
    - Buttons: Refresh, Filters, Export CSV

### /master-data/managers

- **Breadcrumb:** Projects (/section/projects) › Manager / RM mapping
- **Tabs:**
  - **Site-wise mapping (516)** → `/master-data/managers`
    - Buttons: Refresh, Filters, Export CSV
    - Row link **SIT-AHM-0001** (each row) → `/master-data/sites/:id`
    - Row buttons: Change
  - **Map / change manager** → `/master-data/managers`
    - Buttons: Refresh, Cancel, Save draft, Submit mapping
  - **Manager-wise (10)** → `/master-data/managers`
    - Buttons: Refresh, Filters, Export CSV
  - **Mapping history (0)** → `/master-data/managers`
    - Buttons: Refresh, Filters, Export CSV

### /master-data/tis

- **Breadcrumb:** Projects (/section/projects) › TIS register
- Buttons: Refresh, Filters, Export CSV
- Row link **SIT-AHM-0001** (each row) → `/master-data/sites/:id`

### /projects/installation

- **Breadcrumb:** Projects (/section/projects) › Site installation
- Link **Insights** → `/projects/ai-overview`
- Link **New site installation** → `/projects/installation/new`
- Buttons: Refresh, Charts, Filters, Export CSV
- Row link **INS-0004** (each row) → `/projects/installation/:id`

### /franchise/apna-app

- **Breadcrumb:** Projects (/section/projects) › Apna App registration
- Buttons: Refresh, New registration, Filters, Export CSV
- Row buttons: Edit

### /projects/site-closure

- **Breadcrumb:** Projects (/section/projects) › Site Closure & FNF
- **Tabs:**
  - **1. Under Closure Site Status** → `/projects/site-closure`
    - Buttons: Initiate closure, Filters, Export CSV
  - **2. FR Return Cheque Record** → `/projects/site-closure?tab=cheques`
    - Buttons: Initiate closure, Export CSV
  - **3. FNF Closure Site** → `/projects/site-closure?tab=fnf`
    - Buttons: Initiate closure, Filters, Export CSV

## Operations

### /section/operations/overview

- **Breadcrumb:** Operations (/section/operations) › Overview
- Link **CBR to verify / approve67₹6,12,46,000 approved** → `/operations/cbr`
- Link **Cash loading pending67₹4,35,45,000 approved** → `/operations/cash-loading`
- Link **EOD exceptions1615 awaiting approval · 200 total** → `/operations/eod`
- Link **ALF outstanding₹2,16,75,00060 overdue** → `/operations/alf`
- Buttons: Refresh

### /cbr/consolidated

- **Breadcrumb:** Operations (/section/operations) › CBR overview
- Buttons: Refresh, Date range · Not set, Filters, Columns
- Row link **24 Nov 2026** (each row) → `/cbr/consolidated/daily/:id`
- Row link **DXWB70217 · SITE-WB-0031** (each row) → `/master-data/sites/:id`

### /cbr/replenishment

- **Breadcrumb:** Operations (/section/operations) › CBR
- Buttons: Refresh, New CBR, Search, Reset, Download

### /operations/wla-indent

- **Breadcrumb:** Operations (/section/operations) › Axis Indent
- Buttons: Refresh, Edit by ATM ID, New indent, Apply, Filters, Export Excel, Export CSV

### /operations/eod/overview

- **Breadcrumb:** Operations (/section/operations) › EOD consolidated report / overview
- Link **Open CBR Register** → `/cbr/consolidated`
- Buttons: Refresh, Search, Reset, Export CSV

### /operations/eod/monthly

- **Breadcrumb:** Operations (/section/operations) › Monthly EOD
- **Tabs:**
  - **Full Funding (FFM)** → `/operations/eod/monthly?tab=ffm`
    - Buttons: Refresh, Who can do what, Search, Add Filter Option, Export CSV, Reset
  - **Self Funding (SF)** → `/operations/eod/monthly?tab=sf`
    - Buttons: Refresh, Who can do what, Search, Add Filter Option, Export CSV, Reset

### /operations/eod/crm

- **Breadcrumb:** Operations (/section/operations) › CRM EOD request
- **Tabs:**
  - **EOD requests** → `/operations/eod/crm`
    - Buttons: Refresh, Search, Reset, Export CSV
    - Row buttons: View, Download
  - **EOD history** → `/operations/eod/history`
    - Link **EOD consolidated report / overview** → `/operations/eod/overview`
    - Buttons: Export CSV, CBR history entries39Full Funding, Cash loading history entries9Self Funding
    - Row link **EOD-RT-0005** (each row) → `/operations/eod/record/:id`

### /operations/cash-loading/overview

- **Breadcrumb:** Operations (/section/operations) › Cash loading overview
- **Tabs:**
  - **Register overview (168)** → `/operations/cash-loading/overview`
    - Link **Back to Operations** → `/section/operations`
    - Buttons: Refresh, Filters, Export CSV
    - Row link **View** (each row) → `/operations/cash-loading/register?record=:id`
  - **SF checklist (demo) (20)** → `/operations/cash-loading/overview?tab=sf`
    - Link **Back to Operations** → `/section/operations`
    - Buttons: Refresh, Export CSV, Add row, Filters

### /operations/cash-loading/register

- **Breadcrumb:** Operations (/section/operations) › Cash loading register
- Link **Overview** → `/operations/cash-loading/overview`
- Link **ALF register** → `/operations/alf`
- Buttons: Refresh, About, Summary, New Cash Loading, Search, Reset, Download
- Row link **DXKA73262** (each row) → `/operations/cash-loading/edit/:id`

### /operations/bm-cash-forecast

- **Breadcrumb:** Operations (/section/operations) › BM cash forecast
- **Tabs:**
  - **BM** → `/operations/bm-cash-forecast`
    - Link **ALF register** → `/operations/alf`
    - Buttons: Refresh, Add forecast, Filters, Search, Export CSV, Submit, Approve, Reject
    - Row buttons: Edit
  - **SF** → `/operations/bm-cash-forecast?kind=sf`
    - Link **ALF register** → `/operations/alf`
    - Buttons: Refresh, Add forecast, Filters, Search, Export CSV, Submit, Approve, Reject
  - **FFM** → `/operations/bm-cash-forecast?kind=ffm`
    - Link **ALF register** → `/operations/alf`
    - Buttons: Refresh, Add forecast, Filters, Search, Export CSV, Submit, Approve, Reject
  - **ALF** → `/operations/alf-forecast`
    - Buttons: Refresh, New ALF forecast, Filters, Export CSV

### /operations/alf-forecast

- **Breadcrumb:** Operations (/section/operations) › ALF Forecast
- **Tabs:**
  - **ALF Forecast** → `/operations/alf-forecast`
    - Buttons: Refresh, New ALF forecast, Filters, Export CSV
  - **Approval & report** → `/operations/alf-forecast?section=approval`
    - Buttons: Refresh, Search, Reset, Approve (0), Reject, Export CSV
    - Row buttons: Approve, Reject
  - **SF daily forecast** → `/operations/alf-forecast?section=sf`
    - Link **ALF register** → `/operations/alf`
    - Buttons: Refresh, Add forecast, Filters, Search, Export CSV, Submit, Approve, Reject
  - **Register (disbursal & recovery)** → `/operations/alf-forecast?section=register`
    - Link **ALF forecast** → `/operations/alf-forecast`
    - Buttons: [About this register], Refresh, New ALF request, Filters, Export CSV

### /operations/txn-data

- **Breadcrumb:** Operations (/section/operations) › Transaction data
- Buttons: Who can do what, Refresh, New entry / import, Export CSV, Reset

### /operations/wla-statement

- **Breadcrumb:** Operations (/section/operations) › WLA statements
- Buttons: Who can do what, Refresh, Upload on behalf of franchise, Filters, Export CSV
- Row buttons: View

### /operations/tds

- **Breadcrumb:** Operations (/section/operations) › TDS letters
- **Tabs:**
  - **TDS compliance** → `/finance/tds-compliance`
    - Link **Finance & Accounts** → `/section/finance-and-accounts`
    - Link **Overview** → `/finance`
    - Link **New TDS compliance record** → `/finance/tds-compliance/new`
    - Buttons: Refresh, Filters, Export CSV
    - Row buttons: Open
  - **TDS letters** → `/operations/tds`
    - Buttons: Refresh, Upload TDS Letter, Add Filter Option, Export CSV, Search, Reset
  - **Monthly upload status (0)** → `/operations/tds`
    - Buttons: Refresh, Upload TDS Letter, Add Filter Option, Export CSV, Search, Reset
  - **Access audit log (0)** → `/operations/tds?tab=log`
    - Buttons: Refresh, Upload TDS Letter, Add Filter Option, Export CSV, Search, Reset
  - **Visibility check** → `/operations/tds?tab=visibility`
    - Buttons: Refresh, Upload TDS Letter, Add Filter Option, Export CSV, Search, Reset

### /operations/rp-rolls

- **Breadcrumb:** Operations (/section/operations) › RP rolls
- Buttons: Refresh, For Excel, Email, Bulk upload, RP roll request, Filters, Export CSV
- Row link **DXTS72177** (each row) → `/operations/rp-rolls/entry?id=:id`
- Row buttons: View, Edit, Delete

### /operations/hamp-report

- **Breadcrumb:** Operations (/section/operations) › HAMP report
- Buttons: Refresh, Add Row, FFM ATM, FFM CRM, Export CSV

### /operations/calling

- **Breadcrumb:** Operations (/section/operations) › Calling Module
- Buttons: Refresh, Add ATM, Due follow-ups today: 15, Apply Filter, Filters, Export Excel, Export CSV
- Row buttons: [Clear next calling date for DXRJ70980], [Clear next calling date for DXDL71337], [Clear next calling date for DXMH71001], [Clear next calling date for DXDL73311], [Clear next calling date for DXMH71771], [Clear next calling date for DXMH71631]

### /operations/non-txn

- **Breadcrumb:** Operations (/section/operations) › Non-TXN Sites & Penalty
- **Tabs:**
  - **Non-TXN Sheet** → `/operations/non-txn`
    - Buttons: Refresh, Refresh dockets, Penalty rate, Rebuild, Import history, Search, Export Excel, Export CSV
  - **Penalty Management** → `/operations/non-txn?tab=penalty`
    - Buttons: Refresh, Refresh dockets, Penalty rate, Rebuild, Import history, Search, Approve selected (0), Export Excel, Export CSV
    - Row buttons: Open
  - **Final Penalty Report** → `/operations/non-txn?tab=final`
    - Buttons: Refresh, Refresh dockets, Penalty rate, Rebuild, Import history, Search, Export Excel, Export CSV
  - **AI Report** → `/operations/non-txn?tab=ai`
    - Buttons: Refresh, Refresh dockets, Penalty rate, Rebuild, Import history, Search, Export Excel, Export CSV

### /operations/dms

- **Breadcrumb:** Operations (/section/operations) › DMS Database
- Buttons: Refresh, Bulk upload, Add row, Database, Monthly summary, Franchisee ATM Report, All, FFM65, FFM · CRM20, FFM · ATM45, SF60, SF · CRM30, SF · ATM30, Apply, Filters, Export Excel, Export CSV
- Row buttons: History, Edit, Delete

### /operations/complaints

- **Breadcrumb:** Operations (/section/operations) › Complaints
- **Tabs:**
  - **Complaints** → `/operations/complaints`
    - Link **Last opened · CMP-000003** → `/operations/complaints/CMP-000003`
    - Link **Log complaint** → `/operations/complaints/new`
    - Buttons: Refresh, Filters, Columns, Export CSV
    - Row link **DXGJ71120** (each row) → `/master-data/sites/:id`
  - **Overview** → `/operations/complaints?view=overview&from=2026-11-21&to=2026-12-20`
    - Link **Last opened · CMP-000003** → `/operations/complaints/CMP-000003`
    - Link **Log complaint** → `/operations/complaints/new`
    - Link **Complaints received260 closed (0%)** → `/operations/complaints?from=2026-11-21&to=2026-12-20&tab=all`
    - Link **Open2323 active · 0 waiting on others** → `/operations/complaints?from=2026-11-21&to=2026-12-20`
    - Link **Critical open3Of 23 open** → `/operations/complaints?from=2026-11-21&to=2026-12-20&priority=Critical`
    - Link **SLA at risk / breached0 / 23Opens the at-risk and breached l** → `/operations/complaints?from=2026-11-21&to=2026-12-20&quick=exposed`
    - Link **Active escalations230 at L2 · 23 at L3** → `/operations/complaints?from=2026-11-21&to=2026-12-20&quick=escalated`
    - Link **Average turnaround—0 closures** → `/operations/complaints?from=2026-11-21&to=2026-12-20&tab=closed`
    - Link **Open list** → `/operations/complaints?from=2026-11-21&to=2026-12-20&quick=attention`
    - Link **Oldest CMP-000178 · 6d 22h** → `/operations/complaints/CMP-000178`
    - Link **100** → `/operations/complaints`
    - Buttons: All projects, All states, Refresh, Review breaches
  - **Operations** → `/operations/complaints/operations`
    - Link **Log complaint** → `/operations/complaints/new`
    - Buttons: Refresh, Export CSV, CSV, Open visit planner
  - **Assets** → `/operations/complaints/assets`
    - Link **Log complaint** → `/operations/complaints/new`
    - Buttons: Refresh, Export CSV, CSV, Open visit planner
  - **AI insights** → `/operations/complaints/ai`
    - Link **Log complaint** → `/operations/complaints/new`
    - Buttons: Refresh, Export CSV, CSV, View all, Review, Accept and create task, View task TSK-2088
    - Row link **CMP-000178** (each row) → `/operations/complaints/:id`
    - Row buttons: Review

### /operations/reconciliation/failed-txns

- **Breadcrumb:** Operations (/section/operations) › Failed txns dispute
- Buttons: Refresh, Add, Filters, Export CSV, 40 awaiting CRM verification (not by the raiser)
- Row link **DXTN71344** (each row) → `/master-data/sites/:id`
- Row buttons: View

### /operations/reconciliation/charge-back

- **Breadcrumb:** Operations (/section/operations) › Charge back dispute
- Buttons: Refresh, Import NPCI / bank notice, Add, Filters, Export CSV, 160 past the 24 h response, No upcoming remindersSee next
- Row link **DXGJ71932** (each row) → `/master-data/sites/:id`
- Row buttons: View

### /operations/daak

- **Breadcrumb:** Operations (/section/operations) › Postal & courier
- **Tabs:**
  - **Dashboard** → `/operations/daak`
    - Link **Inward dak 200** → `/operations/daak/inward`
    - Link **Outward dak 200** → `/operations/daak/outward`
    - Link **Courier spend ₹53,330** → `/operations/daak/expenses`
    - Link **Received** → `/operations/daak/inward?status=Received`
    - Link **Inwarded** → `/operations/daak/inward?status=Inwarded`
    - Link **Assigned** → `/operations/daak/inward?status=Assigned`
    - Link **Stored** → `/operations/daak/inward?status=Stored`
    - Link **Dispatched** → `/operations/daak/inward?status=Dispatched`
    - Link **Dispatched** → `/operations/daak/outward?status=Dispatched`
    - Link **In Transit** → `/operations/daak/outward?status=In%20Transit`
    - Link **Delivered** → `/operations/daak/outward?status=Delivered`
    - Link **Returned** → `/operations/daak/outward?status=Returned`
    - Buttons: Refresh
  - **Inward dak** → `/operations/daak/inward`
    - Buttons: Refresh, Filters, Export CSV, New inward dak
    - Row buttons: Open
  - **Outward dak** → `/operations/daak/outward`
    - Buttons: Refresh, Filters, Export CSV, New outward dak
    - Row buttons: Open
  - **Address master** → `/operations/daak/address-master`
    - Buttons: Refresh, New address, Edit, History (1)
  - **Linked expenses** → `/operations/daak/expenses`
    - Buttons: Refresh
  - **Cheques in custody** → `/operations/daak/cheques`
    - Buttons: Refresh

## Finance & Accounts

### /finance

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › Overview
- **Tabs:**
  - **Dashboard** → `/finance`
    - Link **Company settings** → `/system-configuration/company-settings`
    - Link **Payout management** → `/finance/payouts`
    - Link **Total security deposit ₹5,52,00,000** → `/finance/sd`
    - Link **Approved SD ₹5,52,00,000** → `/finance/sd?status=Approved`
    - Link **Approved CLF ₹4,25,00,000** → `/finance/clf?status=Approved`
    - Link **GST invoices 200** → `/finance/gst`
    - Link **Pending GST invoices 112** → `/finance/gst?status=Submitted`
    - Link **Franchises over CLF limit 33** → `/finance?tab=limits`
    - Buttons: Refresh
  - **Approvals** → `/finance?tab=approvals`
    - Link **Company settings** → `/system-configuration/company-settings`
    - Link **Payout management** → `/finance/payouts`
    - Buttons: Refresh
  - **PAN groups** → `/finance?tab=groups`
    - Link **Company settings** → `/system-configuration/company-settings`
    - Link **Payout management** → `/finance/payouts`
    - Buttons: Refresh, Rebuild from PANs
  - **CLF limits** → `/finance?tab=limits`
    - Link **Company settings** → `/system-configuration/company-settings`
    - Link **Payout management** → `/finance/payouts`
    - Buttons: Refresh, Raise over-limit alerts
  - **SD ledger** → `/finance?tab=ledger`
    - Link **Company settings** → `/system-configuration/company-settings`
    - Link **Payout management** → `/finance/payouts`
    - Buttons: Refresh

### /finance/sd

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › Security Deposit (SD)
- Link **SD ledger** → `/finance?tab=ledger`
- Link **New security deposit** → `/finance/sd/new`
- Buttons: Refresh, Filters, Export CSV
- Row buttons: Open

### /finance/clf

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › Cash Loading Funds (CLF)
- Link **CLF limits** → `/finance?tab=limits`
- Link **New CLF payment** → `/finance/clf/new`
- Buttons: Refresh, Filters, Export CSV
- Row buttons: Open

### /finance/settlement-bank/account-opening

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › Account Opening
- Link **New account opening** → `/finance/settlement-bank/account-opening/new`
- Buttons: Refresh, Filters, Export CSV
- Row buttons: Open

### /finance/settlement-bank/account-mapping

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › Account Mapping
- Link **New account mapping** → `/finance/settlement-bank/account-mapping/new`
- Buttons: Refresh, Filters, Export CSV
- Row buttons: Open

### /finance/payout-account

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › Payout Account
- Link **Payout AC** → `/finance/payout-account/new`
- Buttons: Refresh, Filters, Export CSV
- Row buttons: Open, Approve, Reject

### /finance/settlement-bank/ac-change-request

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › New Change Request
- Link **New A/C change request** → `/finance/settlement-bank/ac-change-request/new`
- Buttons: Refresh, Filters, Export CSV
- Row buttons: Open, Approve, Reject

### /finance/payouts/franchise

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › Franchise
- **Tabs:**
  - **Franchisee** → `/finance/payouts/franchise`
    - Buttons: Export CSV
  - **Master franchise** → `/finance/payouts/mf`
    - Buttons: Export CSV
    - Row buttons: View, Adjust
  - **Super master franchise** → `/finance/payouts/smf`
    - Buttons: Export CSV

### /finance/payouts/smf

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › SMF
- **Tabs:**
  - **Franchisee** → `/finance/payouts/franchise`
    - Buttons: Export CSV
  - **Master franchise** → `/finance/payouts/mf`
    - Buttons: Export CSV
    - Row buttons: View, Adjust
  - **Super master franchise** → `/finance/payouts/smf`
    - Buttons: Export CSV

### /finance/payouts/mf

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › MF
- **Tabs:**
  - **Franchisee** → `/finance/payouts/franchise`
    - Buttons: Export CSV
  - **Master franchise** → `/finance/payouts/mf`
    - Buttons: Export CSV
    - Row buttons: View, Adjust
  - **Super master franchise** → `/finance/payouts/smf`
    - Buttons: Export CSV

### /finance/payouts/business

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › Business Model
- **Tabs:**
  - **Sites (0)** → `/finance/payouts/business`
    - Link **P&L ₹0** → `/finance/payouts/business/pnl`
    - Link **50 draft forecasts** → `/operations/bm-cash-forecast`
    - Link **Map BM site** → `/finance/payouts/business/sites/new`
    - Buttons: Export CSV
  - **Categories3 categories** → `/finance/payouts/business/categories`
    - Link **Business Model** → `/finance/payouts/business`
    - Buttons: Add BM category, Export CSV
    - Row buttons: Edit, Deactivate
  - **P&L** → `/finance/payouts/business/pnl`
    - Link **Business Model** → `/finance/payouts/business`
    - Buttons: Export CSV
  - **Site expenses** → `/operations/site-expenses`
    - Buttons: Add site expense, Export CSV

### /finance/payouts/team-leader

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › Team Leaders
- **Tabs:**
  - **Sharing rules** → `/finance/payouts/team-leader`
    - Link **New TL sharing rule** → `/finance/payouts/team-leader/new`
    - Buttons: Export CSV
    - Row link **TLR-109** (each row) → `/finance/payouts/team-leader/:id`
  - **Monthly calculation** → `/finance/payouts/team-leader/calculation`
    - Link **Team Leaders** → `/finance/payouts/team-leader`
    - Buttons: Calculate & save for approval, Download CSV
    - Row link **TLR-108** (each row) → `/finance/payouts/team-leader/:id`

### /onboarding/applications

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › Site Sourcing
- Buttons: Refresh, New application, Filters, Export CSV
- Row link **Deepak Mishra** (each row) → `/onboarding/applications/:id`
- Row buttons: Copy ID

### /finance/gst/mapping

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › GST Mapping
- Link **Map New Franchise GST** → `/finance/gst/mapping/new`
- Buttons: Refresh, Filters, Export CSV
- Row buttons: Open

### /finance/gst/invoices

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › GST Monthly Invoice & Dispatch Details
- Link **PAN groups** → `/finance?tab=groups`
- Link **New GST Invoice Entry** → `/finance/gst/new`
- Buttons: Refresh, Filters, Export CSV
- Row buttons: Open, Print

### /finance/payouts/plans/mapping

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › Plan Mapping
- Link **Plan list** → `/finance/payouts/plans`
- Link **Create plan** → `/finance/payouts/plans/new`
- Link **Add mapping** → `/finance/payouts/plans/mapping/new`
- Buttons: Filters, Export CSV
- Row link **PLN000837** (each row) → `/finance/payouts/plans/:id?v=2`
- Row buttons: Approve, Reject

### /operations/site-expenses

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › Site Expenses
- Buttons: Add site expense, Export CSV

### /finance/hr-payments/salary

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › Staff Salary
- **Tabs:**
  - **Salary** → `/finance/hr-payments/salary`
    - Link **New salary record** → `/finance/hr-payments/salary/new`
    - Buttons: Refresh, Filters, Export CSV
    - Row buttons: Open, Mark paid
  - **Expenses** → `/finance/hr-payments/expenses`
    - Link **New expense claim** → `/finance/hr-payments/expenses/new`
    - Buttons: Refresh, Filters, Export CSV
    - Row buttons: Open, Mark paid, Approve, Reject

### /finance/hr-payments/expenses

- **Breadcrumb:** Finance & Accounts (/section/finance-and-accounts) › Expenses
- **Tabs:**
  - **Salary** → `/finance/hr-payments/salary`
    - Link **New salary record** → `/finance/hr-payments/salary/new`
    - Buttons: Refresh, Filters, Export CSV
    - Row buttons: Open, Mark paid
  - **Expenses** → `/finance/hr-payments/expenses`
    - Link **New expense claim** → `/finance/hr-payments/expenses/new`
    - Buttons: Refresh, Filters, Export CSV
    - Row buttons: Open, Mark paid, Approve, Reject

## Legal & Compliance

### /section/legal-and-compliance/overview

- **Breadcrumb:** Legal & Compliance (/section/legal-and-compliance) › Overview
- Link **Action required2928 under review** → `/legal`
- Link **Sites cleared0of 149 sites (0%)** → `/legal/data`
- Link **Cheques to acknowledge40180 cheques** → `/legal/fm-checks`
- Link **Police verification expiring0In the next 30 days** → `/legal/pvc`
- Link **Other documents to review108** → `/legal/other-documents`
- Buttons: Refresh

### /legal

- **Breadcrumb:** Legal & Compliance (/section/legal-and-compliance) › Legal documents
- **Tabs:**
  - **All (200)** → `/legal`
    - Link **Sites** → `/legal/data`
    - Buttons: Refresh, Share original, Upload signed copy, Filters, Columns9/9, Export CSV
    - Row link **SITE-DL-0177** (each row) → `/legal/:id`
    - Row link **Open** (each row) → `/legal/:id/documents/:id`
  - **LOI (69)** → `/legal?kind=LOI`
    - Link **Sites** → `/legal/data`
    - Buttons: Refresh, Share original, LOI, Filters, Columns7/7, Export CSV
    - Row link **DXDL71239** (each row) → `/legal/:id`
    - Row link **Open** (each row) → `/legal/:id/documents/:id`
    - Row buttons: View
  - **Affidavit (56)** → `/legal?kind=AFF`
    - Link **Sites** → `/legal/data`
    - Buttons: Refresh, Share original, Affidavit, Filters, Columns7/7, Export CSV
    - Row link **DXDL71239** (each row) → `/legal/:id`
    - Row link **Open** (each row) → `/legal/:id/documents/:id`
    - Row buttons: View
  - **Agreement (47)** → `/legal?kind=AGR`
    - Link **Sites** → `/legal/data`
    - Buttons: Refresh, Share original, Agreement, Filters, Columns7/7, Export CSV
    - Row link **DXDL71239** (each row) → `/legal/:id`
    - Row link **Open** (each row) → `/legal/:id/documents/:id`
    - Row buttons: View
  - **MF Agreement (8)** → `/legal?kind=MFA`
    - Link **Sites** → `/legal/data`
    - Buttons: Refresh, Share original, MF Agreement, Filters, Columns9/9, Export CSV
    - Row link **SIT-JAI-0001** (each row) → `/legal/:id`
    - Row link **Open** (each row) → `/legal/:id/documents/:id`
  - **SMF Agreement (8)** → `/legal?kind=SMFA`
    - Link **Sites** → `/legal/data`
    - Buttons: Refresh, Share original, SMF Agreement, Filters, Columns9/9, Export CSV
    - Row link **SITE-DL-0032** (each row) → `/legal/:id`
    - Row link **Open** (each row) → `/legal/:id/documents/:id`
  - **PVC** → `/legal?kind=PVC`
    - Link **Sites** → `/legal/data`
    - Link **Persons & compliance** → `/legal/pvc/persons`
    - Link **PVC** → `/legal/pvc/new`
    - Buttons: Refresh, Share original, All186, Active100, Pending29, Not generated14, Signature pending43, Expired0, Filters, Columns9/9, Export CSV
    - Row link **DXDL71239** (each row) → `/legal/pvc/:id`
    - Row link **Edit** (each row) → `/legal/pvc/:id/edit`
    - Row buttons: View, Delete
  - **Notice** → `/legal?kind=NOT`
    - Link **Sites** → `/legal/data`
    - Buttons: Refresh, Share original, Notice, Filters, Columns10/10

### /legal/fm-checks

- **Breadcrumb:** Legal & Compliance (/section/legal-and-compliance) › Cheques (FM checks)
- Link **New cheque record** → `/legal/fm-checks/new`
- Buttons: Refresh, All180, Acknowledged80, Pending40, Received60, Rejected0, Filters, Columns11/11, Export CSV
- Row link **SITE-DL-0177** (each row) → `/legal/fm-checks/:id`
- Row link **Edit** (each row) → `/legal/fm-checks/:id/edit`
- Row buttons: Delete

### /legal/pvc

- **Breadcrumb:** Legal & Compliance (/section/legal-and-compliance) › Police Verification Report (PVC)
- Link **New PVC** → `/legal/pvc/new`
- Buttons: Refresh, All186, Active100, Pending29, Not generated14, Signature pending43, Expired0, Filters, Columns9/9, Export CSV
- Row link **DXDL71239** (each row) → `/legal/pvc/:id`
- Row link **Edit** (each row) → `/legal/pvc/:id/edit`
- Row buttons: View, Delete

### /legal/other-documents

- **Breadcrumb:** Legal & Compliance (/section/legal-and-compliance) › Other legal documents
- Link **New document** → `/legal/other-documents/new`
- Buttons: Refresh, All187, Pending review108, Returned26, Verified53, Expired0, Archived0, Filters, Columns9/9, Export CSV
- Row link **Landlord NOC for ATM installation** (each row) → `/legal/other-documents/:id`
- Row link **Edit** (each row) → `/legal/other-documents/:id/edit`
- Row buttons: Delete

## MIS & Reports

### /section/mis-and-reports/overview

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Overview
- Link **Cash records pending293CBR 100 · EOD 93 · Loading 100** → `/operations/mis`
- Link **Open complaints100100 past SLA** → `/operations/ai-overview`
- Buttons: Refresh

### /reports

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports
- Buttons: Scheduled exports, Saved views
- Row link **Open** (each row) → `/reports/monthly-txns`
- Row link **Open** (each row) → `/operations/cash-loading/register?source=report`
- Row link **Open** (each row) → `/reports/cbr-database`
- Row link **Open** (each row) → `/operations/eod/overview?source=report`
- Row link **Open** (each row) → `/operations/eod/monthly?source=report`
- Row link **Open** (each row) → `/operations/eod/crm?source=report`
- Row link **Open** (each row) → `/operations/reconciliation/charge-back?source=report`
- Row link **Open** (each row) → `/operations/reconciliation/failed-txns?source=report`
- Row link **Open** (each row) → `/operations/complaints?source=report`
- Row link **Open** (each row) → `/franchise/apna-app?source=report`
- Row link **Open** (each row) → `/finance/sd?source=report`
- Row link **Open** (each row) → `/finance/clf?source=report`
- Row link **Open** (each row) → `/finance/gst/invoice-report`
- Row link **Open** (each row) → `/finance/payouts?source=report`
- Row link **Open** (each row) → `/finance/settlement-bank/account-mapping?source=report`
- Row link **Open** (each row) → `/finance/settlement-bank/ac-change-request?source=report`
- Row link **Open** (each row) → `/finance/settlement-bank/account-opening?source=report`
- Row link **Open** (each row) → `/operations/wla-statement/report`
- Row link **Open** (each row) → `/operations/tds/report`
- Row link **Open** (each row) → `/reports/monthly-cbr`
- Row link **Open** (each row) → `/cbr/replenishment?source=report`
- Row link **Open** (each row) → `/cbr/eod-summary?source=report`
- Row link **Open** (each row) → `/cbr/consolidated?source=report`
- Row link **Open** (each row) → `/operations/alf-forecast?section=register&source=report`
- Row link **Open** (each row) → `/legal/pvc?source=report`

### /operations/mis

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Operations MIS & AI
- **Tabs:**
  - **AI overview** → `/operations/ai-overview`
    - Buttons: Charts, CSV, Excel
  - **MIS & reports** → `/operations/ai-overview`
    - Buttons: Charts, CSV, Excel

### /reports/monthly-txns

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Monthly TXNs
- Buttons: Add filter option, Download, Reset, Search

### /operations/cash-loading/register?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Cash loading register
- Link **Overview** → `/operations/cash-loading/overview?source=report`
- Link **ALF register** → `/operations/alf?source=report`
- Buttons: Refresh, About, Summary, Search, Reset, Download

### /reports/cbr-database

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › CBR database
- Buttons: Download, Search, Reset

### /operations/eod/overview?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › EOD consolidated report
- Link **Open CBR Register** → `/cbr/consolidated`
- Buttons: Refresh, Search, Reset, Export CSV

### /operations/eod/monthly?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Monthly EOD (FFM & SF)
- **Tabs:**
  - **Full Funding (FFM)** → `/operations/eod/monthly?source=report&tab=ffm`
    - Buttons: Refresh, Who can do what, Search, Add Filter Option, Export CSV, Reset
  - **Self Funding (SF)** → `/operations/eod/monthly?source=report&tab=sf`
    - Buttons: Refresh, Who can do what, Search, Add Filter Option, Export CSV, Reset

### /operations/eod/crm?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › CRM EOD docket report
- **Tabs:**
  - **Full Funding (FFM)** → `/operations/eod/monthly?source=report&tab=ffm`
    - Buttons: Refresh, Who can do what, Search, Add Filter Option, Export CSV, Reset
  - **Self Funding (SF)** → `/operations/eod/monthly?source=report&tab=sf`
    - Buttons: Refresh, Who can do what, Search, Add Filter Option, Export CSV, Reset

### /operations/reconciliation/charge-back?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Charge-back dispute
- **Tabs:**
  - **Full Funding (FFM)** → `/operations/eod/monthly?source=report&tab=ffm`
    - Buttons: Refresh, Who can do what, Search, Add Filter Option, Export CSV, Reset
  - **Self Funding (SF)** → `/operations/eod/monthly?source=report&tab=sf`
    - Buttons: Refresh, Who can do what, Search, Add Filter Option, Export CSV, Reset

### /operations/reconciliation/failed-txns?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Dispute / failed TXNs
- **Tabs:**
  - **Full Funding (FFM)** → `/operations/eod/monthly?source=report&tab=ffm`
    - Buttons: Refresh, Who can do what, Search, Add Filter Option, Export CSV, Reset
  - **Self Funding (SF)** → `/operations/eod/monthly?source=report&tab=sf`
    - Buttons: Refresh, Who can do what, Search, Add Filter Option, Export CSV, Reset

### /operations/complaints?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Complaints queue
- **Tabs:**
  - **Complaints** → `/operations/complaints?source=report`
    - Link **Last opened · CMP-000003** → `/operations/complaints/CMP-000003?source=report`
    - Buttons: Refresh, Filters, Columns, Export CSV
    - Row link **DXGJ71120** (each row) → `/master-data/sites/:id?source=report`
  - **Overview** → `/operations/complaints?source=report&view=overview&from=2026-11-21&to=2026-12-20`
    - Link **Last opened · CMP-000003** → `/operations/complaints/CMP-000003?source=report`
    - Link **Complaints received260 closed (0%)** → `/operations/complaints?from=2026-11-21&to=2026-12-20&source=report&tab=all`
    - Link **Open2323 active · 0 waiting on others** → `/operations/complaints?from=2026-11-21&to=2026-12-20&source=report`
    - Link **Critical open3Of 23 open** → `/operations/complaints?from=2026-11-21&to=2026-12-20&source=report&priority=Critical`
    - Link **SLA at risk / breached0 / 23Opens the at-risk and breached l** → `/operations/complaints?from=2026-11-21&to=2026-12-20&source=report&quick=exposed`
    - Link **Active escalations230 at L2 · 23 at L3** → `/operations/complaints?from=2026-11-21&to=2026-12-20&source=report&quick=escalated`
    - Link **Average turnaround—0 closures** → `/operations/complaints?from=2026-11-21&to=2026-12-20&source=report&tab=closed`
    - Link **Open list** → `/operations/complaints?from=2026-11-21&to=2026-12-20&source=report&quick=attention`
    - Link **Oldest CMP-000178 · 6d 22h** → `/operations/complaints/CMP-000178?source=report`
    - Link **100** → `/operations/complaints?source=report`
    - Buttons: All projects, All states, Refresh, Review breaches
  - **Operations** → `/operations/complaints/operations?source=report`
    - Buttons: Refresh, Export CSV, CSV, Open visit planner
  - **Assets** → `/operations/complaints/assets?source=report`
    - Buttons: Refresh, Export CSV, CSV, Open visit planner
  - **AI insights** → `/operations/complaints/ai?source=report`
    - Buttons: Refresh, Export CSV, CSV, View all, Review, Accept and create task, View task TSK-2088
    - Row link **CMP-000178** (each row) → `/operations/complaints/:id?source=report`
    - Row buttons: Review

### /franchise/apna-app?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Apna App
- Buttons: Refresh, Filters, Export CSV
- Row buttons: View, PVC

### /finance/sd?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Security deposit
- Buttons: Refresh, Filters, Export CSV
- Row buttons: Open

### /finance/clf?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Cash loading funds (CLF)
- Buttons: Refresh, Filters, Export CSV
- Row buttons: Open

### /finance/gst/invoice-report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › GST invoice data
- Buttons: Refresh, Search, Export CSV, Reset
- Row buttons: View

### /finance/payouts?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Payout report
- Link **₹1,09,437.58 approved · Mar 2026** → `/finance/payouts/monthly?month=2026-03`
- Link **0 to release** → `/finance/payouts/monthly?status=approved`
- Link **0 UTR pending** → `/finance/payouts/monthly?status=released`
- Link **Audit log** → `/finance/payouts/audit`
- Link **Finance rules** → `/finance/payouts/rules`
- Link **Analytics & reconciliation** → `/finance/payouts/analytics`
- Link **New payout run** → `/finance/payouts/monthly/new?mode=file`
- Row link **Open** (each row) → `/finance/payouts/team-leader/:id`
- Row link **Open** (each row) → `/finance/payouts/plans/mapping`

### /finance/settlement-bank/account-mapping?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Settlement account mapping
- Buttons: Refresh, Filters, Export CSV
- Row buttons: Open

### /finance/settlement-bank/ac-change-request?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › A/C change request
- Buttons: Refresh, Filters, Export CSV
- Row buttons: Open

### /finance/settlement-bank/account-opening?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Account opening pipeline
- Buttons: Refresh, Filters, Export CSV
- Row buttons: Open

### /operations/wla-statement/report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › WLA statement
- Buttons: Refresh, Filters, Export CSV
- Row buttons: View

### /operations/tds/report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › TDS letters & compliance
- Buttons: Refresh, Export CSV

### /reports/monthly-cbr

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Monthly CBR report
- Buttons: Add filter option, Download, Reset, Search

### /cbr/replenishment?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Cash replenishment (CBR)
- Buttons: Refresh, Search, Reset, Download

### /cbr/eod-summary?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › EOD summary
- Buttons: Print report, Filters, Columns, Export CSV
- Row link **DXWB70217 · SITE-WB-0031** (each row) → `/master-data/sites/:id`

### /cbr/consolidated?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › CBR HAMP
- Buttons: Refresh, Date range · Not set, Filters, Columns
- Row link **24 Nov 2026** (each row) → `/cbr/consolidated/daily/:id?source=report`
- Row link **DXWB70217 · SITE-WB-0031** (each row) → `/master-data/sites/:id`

### /operations/alf-forecast?section=register&source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Additional cash loading fund
- **Tabs:**
  - **ALF Forecast** → `/operations/alf-forecast`
    - Link **Operations** → `/section/operations`
    - Buttons: Refresh, New ALF forecast, Filters, Export CSV
  - **Approval & report** → `/operations/alf-forecast?section=approval`
    - Link **Operations** → `/section/operations`
    - Buttons: Refresh, Search, Reset, Approve (0), Reject, Export CSV
    - Row buttons: Approve, Reject
  - **SF daily forecast** → `/operations/alf-forecast?section=sf`
    - Link **Operations** → `/section/operations`
    - Link **ALF register** → `/operations/alf`
    - Buttons: Refresh, Add forecast, Filters, Search, Export CSV, Submit, Approve, Reject
  - **Register (disbursal & recovery)** → `/operations/alf-forecast?section=register`
    - Link **Operations** → `/section/operations`
    - Link **ALF forecast** → `/operations/alf-forecast`
    - Buttons: [About this register], Refresh, New ALF request, Filters, Export CSV

### /legal/pvc?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › PVC status report
- Buttons: Refresh, All186, Active100, Pending29, Not generated14, Signature pending43, Expired0, Filters, Columns9/9, Export CSV
- Row link **DXDL71239** (each row) → `/legal/pvc/:id?source=report`
- Row buttons: View

### /projects/active?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Site master / projects
- Link **Insights** → `/projects/ai-overview?source=report`
- Link **Closed and archived** → `/projects/other?source=report`
- Buttons: Export, Filters
- Row link **[Activity history]** (each row) → `/projects/active/:id?tab=activity&source=report`
- Row link **[Site installation · In Progress]** (each row) → `/projects/installation/:id?source=report`
- Row buttons: [Related modules]

### /communication-hub/team-tasks/my?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Task report
- **Tabs:**
  - **Task list** → `/communication-hub/team-tasks`
    - Link **Communication Hub** → `/section/communication-hub`
    - Link **Create task** → `/communication-hub/team-tasks/create`
    - Buttons: Export CSV, Quick create
    - Row buttons: Reassign
  - **Command centre** → `/communication-hub/team-tasks/command-center`
    - Link **Communication Hub** → `/section/communication-hub`
    - Link **Team tasks** → `/communication-hub/team-tasks`
    - Link **Create task** → `/communication-hub/team-tasks/create`
    - Link **Tasks in period98 open · 1 closed** → `/communication-hub/team-tasks?tab=all`
    - Link **Overdue (open)0** → `/communication-hub/team-tasks?tab=overdue`
    - Link **Awaiting approval1** → `/communication-hub/team-tasks?tab=approval`
    - Link **Waiting / blocked2** → `/communication-hub/team-tasks?tab=blocked`
    - Link **Operations** → `/communication-hub/team-tasks?tab=blocked&department=Operations`
    - Link **WT-1009** → `/communication-hub/team-tasks/my/WT-1009`
    - Link **Projects** → `/communication-hub/team-tasks?tab=blocked&department=Projects`
    - Link **WT-1008** → `/communication-hub/team-tasks/my/WT-1008`
    - Buttons: Reassign tasks
    - Row link **Franchise** (each row) → `/communication-hub/team-tasks?tab=all&department=Franchise`
    - Row link **Operations** (each row) → `/communication-hub/team-tasks?tab=all&department=Operations`
    - Row link **Projects** (each row) → `/communication-hub/team-tasks?tab=all&department=Projects`

### /communication-hub/email/inbox?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Email tracker
- **Tabs:**
  - **Inbox (18)** → `/communication-hub/email/inbox?range=30`
    - Link **Communication Hub** → `/section/communication-hub`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **DXUP70035** → `/communication-hub/email/case/DXUP70035`
    - Link **CMP-000001** → `/communication-hub/email/case/CMP-000001`
    - Link **BAT-00001** → `/communication-hub/email/case/BAT-00001`
    - Link **CMP-000003** → `/communication-hub/email/case/CMP-000003`
    - Link **CMP-000004** → `/communication-hub/email/case/CMP-000004`
    - Link **CMP-000005** → `/communication-hub/email/case/CMP-000005`
    - Link **CMP-000006** → `/communication-hub/email/case/CMP-000006`
    - Link **CMP-000007** → `/communication-hub/email/case/CMP-000007`
    - Link **CMP-000008** → `/communication-hub/email/case/CMP-000008`
    - Link **LEG-AFF-SIT-AHM-0001** → `/communication-hub/email/case/LEG-AFF-SIT-AHM-0001`
    - Link **SIT-JAI-0001** → `/communication-hub/email/case/SIT-JAI-0001`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], [Star], [Archive], [Mark as read], [Unstar], [Mark as unread]
  - **Starred** → `/communication-hub/email/starred?range=30`
    - Link **Communication Hub** → `/section/communication-hub`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **CMP-000002** → `/communication-hub/email/case/CMP-000002`
    - Link **CMP-000001** → `/communication-hub/email/case/CMP-000001`
    - Link **BAT-00001** → `/communication-hub/email/case/BAT-00001`
    - Link **SIT-JAI-0001** → `/communication-hub/email/case/SIT-JAI-0001`
    - Link **CMP-000003** → `/communication-hub/email/case/CMP-000003`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], [Unstar], [Archive], [Mark as unread], [Mark as read]
  - **Sent** → `/communication-hub/email/sent?range=30`
    - Link **Communication Hub** → `/section/communication-hub`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **CMP-000002** → `/communication-hub/email/case/CMP-000002`
    - Link **CMP-000001** → `/communication-hub/email/case/CMP-000001`
    - Link **BAT-00001** → `/communication-hub/email/case/BAT-00001`
    - Link **SIT-JAI-0001** → `/communication-hub/email/case/SIT-JAI-0001`
    - Link **SIT-AHM-0001** → `/communication-hub/email/case/SIT-AHM-0001`
    - Link **CMP-000003** → `/communication-hub/email/case/CMP-000003`
    - Link **GST-0001** → `/communication-hub/email/case/GST-0001`
    - Link **CHQ-00001** → `/communication-hub/email/case/CHQ-00001`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], [Unstar], [Archive], [Star]
  - **Scheduled** → `/communication-hub/email/scheduled?range=30`
    - Link **Communication Hub** → `/section/communication-hub`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **BAT-00001** → `/communication-hub/email/case/BAT-00001`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], [Star], [Archive]
  - **Drafts** → `/communication-hub/email/drafts?range=30`
    - Link **Communication Hub** → `/section/communication-hub`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **CMP-000004** → `/communication-hub/email/case/CMP-000004`
    - Link **CHQ-00001** → `/communication-hub/email/case/CHQ-00001`
    - Link **CMP-000001** → `/communication-hub/email/case/CMP-000001`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows]
  - **Archived** → `/communication-hub/email/archived?range=30`
    - Link **Communication Hub** → `/section/communication-hub`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **SIT-PNQ-0001** → `/communication-hub/email/case/SIT-PNQ-0001`
    - Link **LEG-AFF-SIT-AHM-0001** → `/communication-hub/email/case/LEG-AFF-SIT-AHM-0001`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], [Star], [Move to inbox], [Mark as read], [Mark as unread]
  - **All** → `/communication-hub/email/archived?range=30`
    - Link **Communication Hub** → `/section/communication-hub`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **SIT-PNQ-0001** → `/communication-hub/email/case/SIT-PNQ-0001`
    - Link **LEG-AFF-SIT-AHM-0001** → `/communication-hub/email/case/LEG-AFF-SIT-AHM-0001`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], [Star], [Move to inbox], [Mark as read], [Mark as unread]
  - **Assigned to me** → `/communication-hub/email/archived?range=30&tab=assigned`
    - Link **Communication Hub** → `/section/communication-hub`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Link **SIT-PNQ-0001** → `/communication-hub/email/case/SIT-PNQ-0001`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], [Star], [Move to inbox], [Mark as read], [Mark as unread]
  - **Mentions** → `/communication-hub/email/archived?range=30&tab=mentions`
    - Link **Communication Hub** → `/section/communication-hub`
    - Link **Compose** → `/communication-hub/email/inbox/compose`
    - Buttons: Inbox18, Starred, Sent, Scheduled, Drafts, Archived, [Show search options], [Refresh], [Newer], [Older], [Compact rows], All time, Clear filters

### /communication-hub/announcements?source=report

- **Breadcrumb:** MIS & Reports (/section/mis-and-reports) › Reports (/reports) › Notifications broadcast
- Link **New announcement** → `/communication-hub/announcements/create`
- Buttons: Export
- Row buttons: Approve, Changes, [Reject], Reschedule, Cancel

## HR Management

### /section/hr-management/overview

- **Breadcrumb:** HR Management (/section/hr-management) › Overview
- Link **Active employees17** → `/onboarding/users`
- Link **Present50200 attendance records** → `/hrms/attendance`
- Link **Leave requests20040 pending** → `/hrms/leave`
- Link **Expense claims₹16,58310 claims** → `/hrms/expenses`
- Buttons: Refresh

### /onboarding/users

- **Breadcrumb:** HR Management (/section/hr-management) › Employees
- Buttons: Refresh, Onboard employee, All staff1, Active1, Pending approval0, Probation0, Inactive0, Filters, Columns8/8, Export CSV
- Row link **DITMP252616** (each row) → `/onboarding/users/:id`
- Row buttons: Edit

### /hrms/attendance

- **Breadcrumb:** HR Management (/section/hr-management) › Attendance
- Buttons: Refresh, Punch in, Punch out, Mark attendance, Filters, Columns7/7, Export CSV

### /hrms/leave

- **Breadcrumb:** HR Management (/section/hr-management) › Leave
- **Tabs:**
  - **Leave requests (40)** → `/hrms/leave`
    - Buttons: Refresh, [Only my requests], Regularise attendance, Apply leave, Pending, Approved, Rejected, Cancelled, All, Filters, Columns8/8
    - Row buttons: Approve, Reject
  - **Regularisations (40)** → `/hrms/leave?view=reg`
    - Buttons: Refresh, [Only my requests], Regularise attendance, Apply leave, Pending, Approved, Rejected, Cancelled, All, Columns8/8
    - Row buttons: Approve, Reject

### /hrms/expenses

- **Breadcrumb:** HR Management (/section/hr-management) › Expense claims
- **Tabs:**
  - **Overview** → `/hrms/expenses?view=overview`
    - Link **New claim** → `/hrms/expenses/new`
    - Buttons: [Only my claims], Office expenses, Field staff expenses, Other staff expenses, View all (8)
  - **Claims** → `/hrms/expenses`
    - Link **New claim** → `/hrms/expenses/new`
    - Buttons: Refresh, [Only my claims], Awaiting approval6, Drafts, Approved, Rejected, All, Filters, Columns7/7, Export CSV
    - Row buttons: Approve, Reject
  - **Summary by head** → `/hrms/expenses?view=summary`
    - Link **New claim** → `/hrms/expenses/new`
    - Buttons: Filters, Export CSV
  - **Expense master** → `/hrms/expenses?view=master`
    - Link **New claim** → `/hrms/expenses/new`
    - Buttons: Add head, Filters, Columns7/7, Restore standard heads
    - Row buttons: [Active], Delete

## Identity & Access

### /section/identity-and-access/overview

- **Breadcrumb:** Identity & Access (/section/identity-and-access) › Overview
- Link **Open security alerts6165 in total** → `/identity-and-access/alerts`
- Link **Devices200 awaiting approval** → `/identity-and-access/devices`
- Link **Live sessions2** → `/identity-and-access/sessions`
- Link **Failed sign-ins4of the last 197 sign-ins** → `/identity-and-access/sessions?view=history`
- Buttons: Refresh

### /identity-and-access/users-access

- **Breadcrumb:** Identity & Access (/section/identity-and-access) › Users & access
- Buttons: Refresh, Add user, All15, Locked1, Blocked or disabled1, MFA not enrolled1, MFA enrolled14, Filters, Columns8/8, Export CSV

### /identity-and-access/devices

- **Breadcrumb:** Identity & Access (/section/identity-and-access) › Devices
- Buttons: Refresh, Device registry20, Waiting for approval6, Rooted0, Filters, Columns9/9, Export CSV
- Row link **Paras Dubey** (each row) → `/identity-and-access/users-access/:id`
- Row buttons: Approve, Reject, Deactivate

### /identity-and-access/sessions

- **Breadcrumb:** Identity & Access (/section/identity-and-access) › Sessions & login history
- **Tabs:**
  - **Live sessions** → `/identity-and-access/sessions`
    - Buttons: Refresh, Live2, Idle0, Ended194, All196, Filters, Columns7/7, Export CSV
    - Row link **Meera IyerUSR-002 · Admin** (each row) → `/identity-and-access/users-access/:id`
    - Row buttons: End, All of user
  - **Login history** → `/identity-and-access/sessions?view=history`
    - Buttons: Refresh, All200, Successful196, Failed4, Blocked or locked0, Filters, Columns7/7, Export CSV
    - Row link **Meera IyerUSR-002** (each row) → `/identity-and-access/users-access/:id`

### /identity-and-access/alerts

- **Breadcrumb:** Identity & Access (/section/identity-and-access) › Security alerts
- Buttons: Refresh, Open62, Acknowledged1, Resolved3, All66, Filters, Columns7/7, Export CSV
- Row link **Meera IyerAccount active** (each row) → `/identity-and-access/users-access/:id`
- Row buttons: Acknowledge, Resolve, Block user

### /identity-and-access/access-control

- **Breadcrumb:** Identity & Access (/section/identity-and-access) › Access control
- **Tabs:**
  - **Roles** → `/identity-and-access/access-control`
    - Buttons: Filters
  - **Permissions** → `/identity-and-access/access-control?tab=permissions`
    - Row buttons: Dashboardcomm.dashboard, My workcomm.my-work, Notificationscomm.notifications, Emailcomm.email, Announcements (broadcast)comm.announcements, Push notificationscomm.push-notifications, Email templatescomm.email-templates, Tasks (team tasks, command centre)comm.tasks, Workflow taskscomm.workflow-tasks, Mobile app (demo)comm.mobile-demo, Support desk (tickets of others)comm.support-desk, Franchise master datafranchise.master, Franchise registrationsfranchise.registrations, KYCfranchise.kyc, Franchise uploads (app photos / KYC review)franchise.uploads, Franchise mapping / transfersfranchise.transfers, Final approval: transfers, exits, mapping changesfranchise.t, Network registration decision (approve / return / reject)fra, Franchise mapping change requests (raise)franchise.mapping-r, Entity type change requestsfranchise.entity-requests, Staff / team mapping change requests (decision)franchise.sta, Franchise bank account number (unmasked)franchise.bank-accou, Franchise exitsfranchise.exits, Network registrationsfranchise.network-registrations, Site masterprojects.site-master, Site installationprojects.installation, Site master creation (onboarding step)projects.site-creation, Apna App registrationprojects.apna-app, Site Closure & FNFprojects.site-closure, Project CRM desk (project edits, ownership changes)projects., Close / archive / restore projectsprojects.project-lifecycle, ATM audit trailprojects.atm-audit-trail, CBR (overview + replenishment)ops.cbr, Cash loadingops.cash-loading, ALF registerops.alf, ALF Forecast / BM cash forecastops.forecasting, Routine EOD (overview, CRM EOD)ops.routine-eod, Cash audit EODops.cash-audit-eod, Monthly EODops.monthly-eod, Axis Indentops.wla-indent, Transaction dataops.txn-data, WLA statementsops.wla-statement, TDS lettersops.tds-letter, RP rollsops.rp-rolls, HAMP reportops.hamp, Calling Moduleops.calling, Non-TXN Sites & Penaltyops.penalty, DMS Databaseops.dms, Complaints assigned to me (engineer queue)ops.complaints-ass, DMS Database edits (add / edit / delete / upload / report ma, Complaintsops.complaints, Complaints operations dashboardops.complaints-dashboard, Failed txns disputeops.field-dispute, Charge back disputeops.chargeback, Postal & courierops.postal, Security Depositfinance.sd, Cash Loading Funds (CLF)finance.clf, GSTfinance.gst, Account Management (settlement bank, payout account)finance., Payoutsfinance.payouts, Payout rule sign-offfinance.payout-rules, Approve payout adjustments above the thresholdfinance.payout, Finance approval chain (who verifies / approves)finance.appr, Finance period close / reopenfinance.period-lock, Finance data scopes (per user)finance.data-scopes, TDS compliancefinance.tds-compliance, HR Paymentsfinance.hr-payments, Overage / Shortage Paymentfinance.overage, ICICI SRfinance.icici-sr, Site expensesfinance.site-expenses, Legal documentslegal.documents, FM checks (cheques)legal.fm-checks, Other legal documentslegal.other-documents, Police Verification Report (PVC)legal.pvc, PVC compliance policy (edit)legal.pvc-policy, My PVC (own record)legal.my-pvc, Reportsmis.reports, Operations MISmis.ops-mis, AI overviewmis.ai-overview, Employeeshr.employees, Attendancehr.attendance, Leavehr.leave, Expenseshr.expenses, Expense claims: Admin stage sign-offhr.expense-admin-stage, Expense claims: Finance stage sign-offhr.expense-finance-sta, User accounts (list / create / edit)identity.user-accounts, Account security (block, unlock, disable, MFA / password res, Administrative accounts (give the Admin role, edit Admin acc, Roles & permissions (view)identity.roles, Access Control › Manage permissionsidentity.manage-permissio, Baseline action rights (legacy ceiling)identity.baseline-act, Operations permissions (own view)identity.ops-permissions, Devicesidentity.devices, Sessionsidentity.sessions, Login historyidentity.login-history, Security alertsidentity.alerts, Audit logidentity.audit, Master data overview & databasesystem.master-overview, Master data: project partsystem.master-project, Master data: account mappingsystem.master-accounts, Master data: legal trackingsystem.master-legal, Masters (dropdown lists)system.categories, Master data: funding type changesystem.master-funding, Master data columns (custom / hidden)system.master-columns, Setupsystem.setup, Configuration edits (SLA rules, escalation, org units, workf, Run schedulers now (broadcast, mail)system.schedulers, Every stored document (security administration)system.all-do, RP roll documents (extra readers)system.rp-roll-documents, Operations master datasystem.ops-masters, Company settingssystem.company-settings, Security policysystem.security-policy, Backup & recoverysystem.backup, DPDP complianceprivacy.compliance, Privacy settings (DPO, SLAs, breach recipients)privacy.setti, Consent & noticesprivacy.consent, Data retention & deletionprivacy.retention, Vendors & processorsprivacy.vendors, Privacy grievancesprivacy.grievances, Data breachesprivacy.breaches, Rights requestsprivacy.rights, My privacy (own consents / requests)privacy.my
  - **User access** → `/identity-and-access/access-control?tab=users`
    - Buttons: Paras DubeyUSR-001 · Super Admin, Meera IyerUSR-002 · Admin, Vikram MehtaUSR-003 · Operations Team, Priya NairUSR-004 · Finance Team, Kavita RaoUSR-005 · Legal Team, Rohit VermaUSR-006 · Project Head, Arjun SethiUSR-007 · Sub-Admin, Deepak JoshiUSR-008 · MIS Team, Manoj KumarUSR-010 · Field Officer / Team Leader, Ajay ChauhanUSR-011 · Engineer, Harish KulkarniUSR-012 · Operations Team, Swati DeshpandeUSR-013 · MIS Team, Imran QureshiUSR-014 · Project Team, Lavanya ReddyUSR-015 · Finance Team, Test Ops UserUSR-016 · Operations Team
  - **Approval chains** → `/identity-and-access/access-control?tab=chains`
    - Buttons: Site closure & FNF — final approval, CBR record, Cash Loading record, Routine EOD request, Cash Audit EOD request, Monthly EOD (site · month), ALF register (advance), BM / SF cash forecast, ALF forecast, Failed transaction dispute, Charge back dispute, Complaint — CRM check of the resolution, Non-TXN penalty decision, Axis indent, Outward dak approval, Monthly payout batch, Security Deposit — Finance approval chainfollows Finance, Cash Loading Funds (CLF) — Finance approval chainfollows Fin, GST invoices — Finance approval chainfollows Finance, PVC certificate — PVC policy rolesfollows PVC policy, HRMS expense claim, [Maker-checker]
  - **History** → `/identity-and-access/access-control?tab=history`
  - **Super Admin** → `/identity-and-access/access-control?tab=super-admin`
    - Buttons: [Ceiling]

## System Configuration

### /system-configuration/masters-dropdownlist

- **Breadcrumb:** System Configuration (/section/system-configuration) › Masters (dropdown lists)
- Buttons: Refresh, All, Editable, Fixed, Communication Hub23, Franchise Network41, Projects15, Installation go-live statuses2, Installation reassign roles2, Project step statuses6, Project ownership fields2, Machine types (ATM makes)3, Plans (with SD amount)3, Project types3/4, Settlement types3, Site types (funding model)4, Operations takeover checks6, Settlement statuses3, Staff mapping types4, TIS created by4, TIS site models2, TIS work statuses4, Operations47, Finance & Accounts73, Legal & Compliance22, HR Management25, System Configuration21, Add, All4, Active3, Inactive1, Columns4/4, Export CSV
- Row buttons: Deactivate, Activate

### /system-configuration/address-master

- **Breadcrumb:** System Configuration (/section/system-configuration) › Address master
- Buttons: Refresh, Filters, Columns12/12, Export CSV
- Row buttons: History

### /system-configuration/security-policy

- **Breadcrumb:** System Configuration (/section/system-configuration) › Security policy
- Buttons: Reset to defaults, Password3, Sign-in attempts and lockout2, Codes and MFA2, Sessions and tokens4, Devices1, Monitoring and watermark, Audit retention1, Alert recipients1, [Require uppercase], [Require lowercase], [Require number], [Require special character], [Email code], [SMS code], [Authenticator app (TOTP)], [Passkey], [MFA for Super Admin], [MFA for Admin], [MFA for Sub-Admin], [MFA for Project Head], [MFA for Project Team], [MFA for Finance Team], [MFA for Legal Team], [MFA for Operations Team], [MFA for MIS Team], [MFA for Field Officer / Team Leader], [MFA for Engineer], [MFA for Franchisee], [Registered device binding (mobile app)], [Device change needs Admin approval], [Block rooted / jailbroken devices], [Extra verification on a new device or unusual location], [IP, location and VPN risk monitoring], [Watermark (user ID + date and time) on the web portal], Discard changes, Save draft, Apply changes

### /system-configuration/company-settings

- **Breadcrumb:** System Configuration (/section/system-configuration) › Company settings
- Link **Access control › Approval chains** → `/identity-and-access/access-control?tab=chains&chain=finance.approval.security-deposits`
- Buttons: Company (invoice bill-to), Invoice service code, Company bank accounts, Bank names, Financial years, Finance approval chain, Closed periods, Finance data scope, [Confirmed by finance], Add account, [Remove HDFC Bank], [Remove ICICI Bank], [Remove Axis Bank], [Remove State Bank of India], [Remove Kotak Mahindra Bank], [Remove Bank of Baroda], [Remove Punjab National Bank], [Remove Yes Bank], Add, [Remove 2025-26], [Remove 2026-27], [Remove 2027-28], Super Admin, Admin, Sub-Admin, Project Head, Project Team, Finance Team, Legal Team, Operations Team, MIS Team, Field Officer / Team Leader, Engineer, Close month, Add scope, Discard changes, Save draft, Apply changes
- Row buttons: [Remove account 1], [Remove account 2]

## Data Privacy (DPDP)

### /section/data-privacy-dpdp/overview

- **Breadcrumb:** Data Privacy (DPDP) (/section/data-privacy-dpdp) › Overview
- Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
- Link **Active consents01 withdrawn** → `/governance/privacy/consent`
- Link **Open grievances10 overdue** → `/governance/privacy/grievances`
- Link **Rights requests1Open requests** → `/governance/privacy/rights`
- Link **Open breaches1** → `/governance/privacy/breaches`
- Link **Deletions due0** → `/governance/privacy/retention`
- Link **Vendors pending3** → `/governance/privacy/vendors`
- Buttons: Refresh

### /governance/privacy

- **Breadcrumb:** (no breadcrumb)
- **Tabs:**
  - **Compliance modules (9)** → `/governance/privacy`
    - Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
    - Link **My privacy** → `/governance/privacy/my`
    - Buttons: Download, Previous, Next
    - Row link **Consent** (each row) → `/governance/privacy/consent`
    - Row link **Privacy notices** (each row) → `/governance/privacy/consent?tab=notices`
    - Row link **Privacy grievances** (each row) → `/governance/privacy/grievances`
    - Row link **Data breaches** (each row) → `/governance/privacy/breaches`
    - Row link **Rights requests** (each row) → `/governance/privacy/rights`
    - Row link **Data retention & deletion** (each row) → `/governance/privacy/retention`
    - Row link **Vendors & processors** (each row) → `/governance/privacy/vendors`
  - **Contact & timelines** → `/governance/privacy`
    - Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
    - Link **My privacy** → `/governance/privacy/my`
    - Buttons: Edit
  - **Department responsibilities (8)** → `/governance/privacy`
    - Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
    - Link **My privacy** → `/governance/privacy/my`
    - Buttons: Download, Previous, Next
  - **Penalties (5)** → `/governance/privacy`
    - Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
    - Link **My privacy** → `/governance/privacy/my`
    - Buttons: Download, Previous, Next

### /governance/privacy/consent

- **Breadcrumb:** (no breadcrumb)
- **Tabs:**
  - **Consent records (1)** → `/governance/privacy/consent`
    - Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
    - Buttons: Record consent, Download, Previous, Next
    - Row buttons: History
  - **Consent history (2)** → `/governance/privacy/consent`
    - Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
    - Buttons: Record consent, Download, Previous, Next
  - **Privacy notices (3)** → `/governance/privacy/consent`
    - Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
    - Buttons: New notice version, Download, Previous, Next

### /governance/privacy/retention

- **Breadcrumb:** (no breadcrumb)
- **Tabs:**
  - **Retention policy (6)** → `/governance/privacy/retention`
    - Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
    - Buttons: Add category, Download, Previous, Next
    - Row buttons: Edit
  - **Secure deletion queue (1)** → `/governance/privacy/retention`
    - Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
    - Buttons: Download, Previous, Next
    - Row buttons: Delete securely, Legal hold

### /governance/privacy/vendors

- **Breadcrumb:** (no breadcrumb)
- Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
- Buttons: Add vendor, Download, Previous, Next
- Row buttons: Edit

### /governance/privacy/grievances

- **Breadcrumb:** Data Privacy (DPDP) (/section/data-privacy-dpdp) › Privacy grievances
- Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
- Buttons: Export CSV, Register complaint

### /governance/privacy/breaches

- **Breadcrumb:** Data Privacy (DPDP) (/section/data-privacy-dpdp) › Data breaches
- Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
- Buttons: Export CSV, Register incident

### /governance/privacy/rights

- **Breadcrumb:** Data Privacy (DPDP) (/section/data-privacy-dpdp) › Rights requests
- Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
- Buttons: Export CSV, New request

### /governance/privacy/my

- **Breadcrumb:** (no breadcrumb)
- **Tabs:**
  - **My consents(0)** → `/governance/privacy/my`
    - Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
    - Buttons: Download
  - **Make a request** → `/governance/privacy/my`
    - Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
    - Buttons: Back, Submit request
  - **Raise a complaint** → `/governance/privacy/my`
    - Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
    - Buttons: Back, Save Draft, Submit complaint
  - **My requests(0)** → `/governance/privacy/my`
    - Link **Data Privacy (DPDP)** → `/section/data-privacy-dpdp`
    - Buttons: Download
