# Unused code — Dexter v2 (21.12.2026)

Found by following every import from the app's entry files. Groups 1 and 2 were deleted on 21.12.2026 (19 files, about 3,940 lines, plus `v2/src/ds/AuthLayout.d.ts`), except `v2/src/modules/sites/SiteCreate.tsx`, which has uncommitted changes from other work. Group 3 was deleted the same day (226 files: the 220 listed plus 6 more of the same kind) with their routes in `src/pages/**/routes.tsx`, `src/App.tsx` and `v2/src/legacy/classicRoutes.tsx`. The old v1 app still compiles from this branch but no longer has those screens, so v1 must only be built from `main`, and this branch must not be merged into `main`. The other groups are untouched. Run a type-check and a build after each group is removed.

## 1. DELETED: used by neither the new app nor the old one (7 files, 1800 lines)
| Lines | File |
|---:|---|
| 152 | `src/components/layout/OperationsQuickAccess.tsx` |
| 487 | `src/pages/broadcast/BroadcastList.tsx` |
| 542 | `src/pages/finance/PayoutRecord.tsx` |
| 352 | `src/pages/legal/LegalDocView.tsx` |
| 101 | `src/pages/masterdata/sites/AtmIdLookup.tsx` |
| 117 | `src/pages/mobile/components/CbrPopupModal.tsx` |
| 49 | `src/pages/mobile/components/DexterMobileLogo.tsx` |

## 2. DELETED except SiteCreate: new app (v2) files nothing opens (13 files, 2415 lines)
| Lines | File |
|---:|---|
| 142 | `v2/src/ds/AuthLayout.jsx` |
| 403 | `v2/src/modules/admin/Roles.tsx` |
| 49 | `v2/src/modules/franchiseApp/components/DexterMobileLogo.tsx` |
| 106 | `v2/src/modules/franchiseApp/screens/MobileCashBalanceScreen.tsx` |
| 123 | `v2/src/modules/franchiseApp/screens/MobileIndentConfirmationScreen.tsx` |
| 175 | `v2/src/modules/legal/MyPvc.tsx` |
| 64 | `v2/src/modules/operations/cash/CashLoadingHub.tsx` |
| 66 | `v2/src/modules/operations/cbr/CbrHub.tsx` |
| 68 | `v2/src/modules/operations/eod/EodHub.tsx` |
| 229 | `v2/src/modules/setup/workflow/Checklists.tsx` |
| 275 | `v2/src/modules/sites/SiteCreate.tsx` |
| 518 | `v2/src/modules/sites/TabAccount.tsx` |
| 197 | `v2/src/modules/sites/TabLegal.tsx` |

## 3. DELETED: old v1 screens the new app can never open (220 files, 77883 lines)
A v2 page has the same address and is listed first. 
| Lines | File |
|---:|---|
| 54 | `src/components/icons/RpRollsIcon.tsx` |
| 13 | `src/components/ui/Sparkline.tsx` |
| 441 | `src/data/financeAccountManagement.ts` |
| 70 | `src/data/hrmsAttendance.ts` |
| 145 | `src/data/hrmsLeave.ts` |
| 184 | `src/data/tasksCommand.ts` |
| 44 | `src/pages/broadcast/BroadcastLayout.tsx` |
| 24 | `src/pages/cbr/CashReplenishment.tsx` |
| 29 | `src/pages/cbr/CashReplenishmentForm.tsx` |
| 88 | `src/pages/cbr/CbrHub.tsx` |
| 480 | `src/pages/cbr/Consolidated.tsx` |
| 271 | `src/pages/cbr/EodSummary.tsx` |
| 184 | `src/pages/cbr/MobileCbr.tsx` |
| 381 | `src/pages/complaints/AiDashboard.tsx` |
| 452 | `src/pages/complaints/AssetDashboard.tsx` |
| 548 | `src/pages/complaints/Complaint360.tsx` |
| 428 | `src/pages/complaints/Complaint360Modals.tsx` |
| 731 | `src/pages/complaints/CreateComplaint.tsx` |
| 352 | `src/pages/complaints/ManagementDashboard.tsx` |
| 357 | `src/pages/complaints/OperationsDashboard.tsx` |
| 229 | `src/pages/email/CaseEmail.tsx` |
| 1104 | `src/pages/email/Compose.tsx` |
| 81 | `src/pages/email/EmailHub.tsx` |
| 956 | `src/pages/email/Mailbox.tsx` |
| 214 | `src/pages/email/ai.ts` |
| 85 | `src/pages/finance/AccountManagementHub.tsx` |
| 174 | `src/pages/finance/FinanceHub.tsx` |
| 108 | `src/pages/finance/GstHub.tsx` |
| 763 | `src/pages/finance/GstInvoiceData.tsx` |
| 770 | `src/pages/finance/GstInvoiceEntry.tsx` |
| 107 | `src/pages/finance/GstInvoiceHub.tsx` |
| 1575 | `src/pages/finance/GstList.tsx` |
| 983 | `src/pages/finance/GstMapping.tsx` |
| 74 | `src/pages/finance/HrPaymentsHub.tsx` |
| 789 | `src/pages/finance/PayoutList.tsx` |
| 89 | `src/pages/finance/SettlementBankHub.tsx` |
| 719 | `src/pages/finance/StaffExpenseList.tsx` |
| 751 | `src/pages/finance/StaffSalaryList.tsx` |
| 947 | `src/pages/finance/TdsComplianceList.tsx` |
| 534 | `src/pages/finance/shared.tsx` |
| 625 | `src/pages/franchise/ApnaAppList.tsx` |
| 498 | `src/pages/franchise/ApnaAppRecord.tsx` |
| 192 | `src/pages/franchise/FranchiseGrid.tsx` |
| 1014 | `src/pages/franchise/FranchisePages.tsx` |
| 1350 | `src/pages/franchise/Kyc.tsx` |
| 58 | `src/pages/governance/GovernanceHub.tsx` |
| 495 | `src/pages/governance/GovernanceView.tsx` |
| 750 | `src/pages/governance/PushNotifications.tsx` |
| 93 | `src/pages/governance/security/LiveSessions.tsx` |
| 49 | `src/pages/governance/security/LoginHistory.tsx` |
| 384 | `src/pages/governance/security/RolesPermissions.tsx` |
| 391 | `src/pages/governance/security/SecurityAdmin.tsx` |
| 107 | `src/pages/governance/security/SecurityAlerts.tsx` |
| 66 | `src/pages/governance/security/SecurityAudit.tsx` |
| 262 | `src/pages/governance/security/UsersAccess.tsx` |
| 640 | `src/pages/hrms/HrmsAttendance.tsx` |
| 2696 | `src/pages/hrms/HrmsExpenses.tsx` |
| 69 | `src/pages/hrms/HrmsHub.tsx` |
| 253 | `src/pages/hrms/HrmsLeave.tsx` |
| 233 | `src/pages/legal/AuditHistory.tsx` |
| 88 | `src/pages/legal/DocumentAudit.tsx` |
| 569 | `src/pages/legal/DocumentDetail.tsx` |
| 241 | `src/pages/legal/LegalData.tsx` |
| 98 | `src/pages/legal/LegalHub.tsx` |
| 611 | `src/pages/legal/OtherDocForm.tsx` |
| 767 | `src/pages/legal/OtherDocList.tsx` |
| 340 | `src/pages/legal/OtherDocRecord.tsx` |
| 709 | `src/pages/legal/PvcForm.tsx` |
| 808 | `src/pages/legal/PvcList.tsx` |
| 322 | `src/pages/legal/PvcRecord.tsx` |
| 386 | `src/pages/legal/SiteRecord.tsx` |
| 315 | `src/pages/masterdata/hub/AccountMapping.tsx` |
| 63 | `src/pages/masterdata/hub/AuditLog.tsx` |
| 116 | `src/pages/masterdata/hub/Categories.tsx` |
| 278 | `src/pages/masterdata/hub/EngineerMapping.tsx` |
| 194 | `src/pages/masterdata/hub/LegalTracking.tsx` |
| 247 | `src/pages/masterdata/hub/ManagerMapping.tsx` |
| 614 | `src/pages/masterdata/hub/MasterOverview.tsx` |
| 376 | `src/pages/masterdata/hub/StaffMapping.tsx` |
| 124 | `src/pages/masterdata/hub/TisRegister.tsx` |
| 272 | `src/pages/masterdata/hub/ui.tsx` |
| 185 | `src/pages/masterdata/sites/SiteCreate.tsx` |
| 441 | `src/pages/masterdata/sites/SiteMasterList.tsx` |
| 125 | `src/pages/masterdata/sites/SiteProfile.tsx` |
| 791 | `src/pages/masterdata/sites/TabsOps.tsx` |
| 487 | `src/pages/masterdata/sites/TabsProject.tsx` |
| 139 | `src/pages/masterdata/sites/ui.tsx` |
| 386 | `src/pages/onboarding/Applications.tsx` |
| 57 | `src/pages/onboarding/KycHub.tsx` |
| 732 | `src/pages/onboarding/OnboardingApprovals.tsx` |
| 86 | `src/pages/onboarding/OnboardingHub.tsx` |
| 133 | `src/pages/onboarding/SetupHub.tsx` |
| 862 | `src/pages/onboarding/employee/EmployeeList.tsx` |
| 2166 | `src/pages/onboarding/employee/EmployeeOnboardingForm.tsx` |
| 650 | `src/pages/onboarding/employee/EmployeeRecord.tsx` |
| 34 | `src/pages/operations/CashLoadingForm.tsx` |
| 126 | `src/pages/operations/CashLoadingHub.tsx` |
| 1074 | `src/pages/operations/CashLoadingOverview.tsx` |
| 27 | `src/pages/operations/CashLoadingRegister.tsx` |
| 166 | `src/pages/operations/ChargeBackDisputeForm.tsx` |
| 154 | `src/pages/operations/ChargeBackDisputeList.tsx` |
| 190 | `src/pages/operations/CrmEodDocketForm.tsx` |
| 149 | `src/pages/operations/CrmEodDocketList.tsx` |
| 118 | `src/pages/operations/CrmEodList.tsx` |
| 75 | `src/pages/operations/EodHub.tsx` |
| 189 | `src/pages/operations/EodOverview.tsx` |
| 167 | `src/pages/operations/FailedTxnsDisputeCreate.tsx` |
| 128 | `src/pages/operations/FailedTxnsDisputeList.tsx` |
| 93 | `src/pages/operations/FranchiseUploads.tsx` |
| 700 | `src/pages/operations/HampReport.tsx` |
| 293 | `src/pages/operations/MonthlyEodList.tsx` |
| 328 | `src/pages/operations/OperationsHub.tsx` |
| 115 | `src/pages/operations/ReconciliationHub.tsx` |
| 103 | `src/pages/operations/TdsLetterUpload.tsx` |
| 275 | `src/pages/operations/TdsLettersList.tsx` |
| 328 | `src/pages/operations/TxnDataList.tsx` |
| 396 | `src/pages/operations/WlaStatementList.tsx` |
| 107 | `src/pages/operations/WlaStatementUpload.tsx` |
| 162 | `src/pages/operations/alf/AlfForm.tsx` |
| 602 | `src/pages/operations/alf/AlfRegister.tsx` |
| 120 | `src/pages/operations/daak/AddressMasterPanel.tsx` |
| 167 | `src/pages/operations/daak/DaakHub.tsx` |
| 77 | `src/pages/operations/daak/DakExpensesTab.tsx` |
| 429 | `src/pages/operations/daak/InwardDakTab.tsx` |
| 351 | `src/pages/operations/daak/OutwardDakTab.tsx` |
| 466 | `src/pages/operations/eod2/EodRecordDetail.tsx` |
| 77 | `src/pages/operations/eod2/NcrMarkModal.tsx` |
| 82 | `src/pages/operations/eod2/OtcLink.tsx` |
| 270 | `src/pages/operations/intel/AiOverview.tsx` |
| 140 | `src/pages/operations/intel/ComplaintMaster.tsx` |
| 266 | `src/pages/operations/intel/ComplaintWorkflowPanel.tsx` |
| 94 | `src/pages/operations/intel/Masters.tsx` |
| 359 | `src/pages/operations/intel/Mis.tsx` |
| 79 | `src/pages/operations/intel/ServerOverview.tsx` |
| 22 | `src/pages/operations/recon2/AddressMasterPage.tsx` |
| 428 | `src/pages/operations/recon2/CbDetail.tsx` |
| 322 | `src/pages/operations/recon2/FtdDetail.tsx` |
| 669 | `src/pages/operations/rp-rolls/RpRollsEntryForm.tsx` |
| 1319 | `src/pages/operations/rp-rolls/RpRollsList.tsx` |
| 389 | `src/pages/payout/accounts/AccountPages.tsx` |
| 432 | `src/pages/payout/accounts/BeneficiaryForm.tsx` |
| 350 | `src/pages/payout/accounts/TlCalculation.tsx` |
| 449 | `src/pages/payout/accounts/TlRules.tsx` |
| 212 | `src/pages/payout/accounts/ui.tsx` |
| 547 | `src/pages/payout/business/AlfForecast.tsx` |
| 323 | `src/pages/payout/business/BmCashForecast.tsx` |
| 186 | `src/pages/payout/business/BmCategories.tsx` |
| 135 | `src/pages/payout/business/BmPayoutForm.tsx` |
| 112 | `src/pages/payout/business/BmPayouts.tsx` |
| 274 | `src/pages/payout/business/BmPnl.tsx` |
| 352 | `src/pages/payout/business/BmSiteForm.tsx` |
| 78 | `src/pages/payout/business/BmSites.tsx` |
| 40 | `src/pages/payout/business/BusinessHub.tsx` |
| 197 | `src/pages/payout/business/SiteActionsModal.tsx` |
| 488 | `src/pages/payout/business/SiteExpenses.tsx` |
| 13 | `src/pages/payout/business/formRoutes.tsx` |
| 334 | `src/pages/payout/business/ui.tsx` |
| 401 | `src/pages/payout/monthly/BatchDetail.tsx` |
| 180 | `src/pages/payout/overview/AiIntelligence.tsx` |
| 33 | `src/pages/payout/overview/AuditLog.tsx` |
| 138 | `src/pages/payout/overview/FinanceRules.tsx` |
| 150 | `src/pages/payout/overview/PayoutOverview.tsx` |
| 296 | `src/pages/payout/overview/Registers.tsx` |
| 94 | `src/pages/payout/overview/Reports.tsx` |
| 614 | `src/pages/payout/overview/Sections.tsx` |
| 263 | `src/pages/payout/overview/ui.tsx` |
| 265 | `src/pages/payout/plans/MappingForms.tsx` |
| 180 | `src/pages/payout/plans/MappingList.tsx` |
| 49 | `src/pages/payout/plans/PlanList.tsx` |
| 49 | `src/pages/payout/plans/PlanMapping.tsx` |
| 213 | `src/pages/payout/plans/PlanView.tsx` |
| 203 | `src/pages/payout/plans/PlanWizard.tsx` |
| 149 | `src/pages/payout/plans/grid.tsx` |
| 117 | `src/pages/payout/plans/mappingUi.tsx` |
| 286 | `src/pages/payout/plans/steps.tsx` |
| 104 | `src/pages/payout/plans/summary.tsx` |
| 266 | `src/pages/payout/plans/ui.tsx` |
| 200 | `src/pages/projects/AtmAssetPhotoUpload.tsx` |
| 193 | `src/pages/projects/ProjectAudit.tsx` |
| 424 | `src/pages/projects/ProjectRecord.tsx` |
| 400 | `src/pages/projects/ProjectRegister.tsx` |
| 48 | `src/pages/projects/ProjectsHub.tsx` |
| 838 | `src/pages/projects/SiteInstallationForm.tsx` |
| 322 | `src/pages/projects/SiteInstallationList.tsx` |
| 208 | `src/pages/reports/HubModals.tsx` |
| 1406 | `src/pages/reports/MonthlyCbrMis.tsx` |
| 862 | `src/pages/reports/MonthlyTxnsReport.tsx` |
| 809 | `src/pages/reports/ReportsHub.tsx` |
| 86 | `src/pages/reports/financial/Attachments.tsx` |
| 304 | `src/pages/reports/financial/Dlr.tsx` |
| 13 | `src/pages/reports/financial/FinancialReport.tsx` |
| 231 | `src/pages/reports/financial/ReportPages.tsx` |
| 706 | `src/pages/reports/financial/ReportSheet.tsx` |
| 234 | `src/pages/reports/financial/Shell.tsx` |
| 422 | `src/pages/reports/financial/defs.tsx` |
| 918 | `src/pages/setup/EscalationHierarchy.tsx` |
| 847 | `src/pages/setup/OrgUnitList.tsx` |
| 866 | `src/pages/setup/SlaRules.tsx` |
| 159 | `src/pages/setup/workflow/AddressMaster.tsx` |
| 90 | `src/pages/setup/workflow/EmailLog.tsx` |
| 474 | `src/pages/setup/workflow/EmailTemplateForm.tsx` |
| 119 | `src/pages/setup/workflow/EmailTemplates.tsx` |
| 21 | `src/pages/setup/workflow/MailModal.tsx` |
| 73 | `src/pages/setup/workflow/WorkflowAudit.tsx` |
| 417 | `src/pages/setup/workflow/WorkflowTasks.tsx` |
| 513 | `src/pages/tasks/CommandCenter.tsx` |
| 131 | `src/pages/tasks/CreateTaskModal.tsx` |
| 915 | `src/pages/tasks/CreateTaskPage.tsx` |
| 860 | `src/pages/tasks/TaskDetail.tsx` |
| 138 | `src/pages/tasks/TasksHub.tsx` |
| 375 | `src/pages/tasks/Workspace.tsx` |
| 128 | `src/pages/tasks/ui.tsx` |
| 207 | `src/pages/user/ChangePassword.tsx` |
| 155 | `src/pages/user/HelpCenter.tsx` |
| 79 | `src/pages/user/HelpSupportHub.tsx` |
| 68 | `src/pages/user/MyAccountHub.tsx` |
| 158 | `src/pages/user/TakeTour.tsx` |
| 61 | `src/pages/user/UserHub.tsx` |
| 208 | `src/pages/user/UserProfile.tsx` |
| 69 | `src/pages/work-management/WorkManagementHub.tsx` |

## 4. Old v1 app frame, only used by v1 itself (10 files, 1540 lines)
| Lines | File |
|---:|---|
| 173 | `src/App.tsx` |
| 163 | `src/components/layout/AppShell.tsx` |
| 36 | `src/components/layout/Brand.tsx` |
| 324 | `src/components/layout/Sidebar.tsx` |
| 168 | `src/components/layout/Topbar.tsx` |
| 41 | `src/components/ui/Toast.tsx` |
| 183 | `src/data/dashboard.ts` |
| 65 | `src/index.css` |
| 15 | `src/main.tsx` |
| 372 | `src/pages/Dashboard.tsx` |

## 5. Keep: type description files
Not imported by path, but TypeScript reads them next to the .jsx files.
| Lines | File |
|---:|---|
| 2 | `v2/src/ds/AuthLayout.d.ts` |
| 1 | `v2/src/ds/ToastProvider.d.ts` |
| 2 | `v2/src/ds/icons.d.ts` |
| 14 | `v2/src/ds/kit.d.ts` |
| 35 | `v2/src/ds/ui.d.ts` |
| 2 | `v2/src/ds/useToast.d.ts` |

## 6. Backend
All files are used: `src/seed/demoFields.ts` and `src/seed/index.ts` only by the seed scripts and tests.

Leftovers in the backend folder: `api.tgz` (1.7 MB) and `scripts/.tmp/`. Neither is in git.

## 7. Images nobody uses (same files in `public/` and `v2/public/`)
dexter-corner-clean-crop.png, dexter-corner-hires.png, dexter-corner-transparent.png, reference-corner-pattern.png, exact_corner_pattern.png, dexter-tile-corner.png, dexter-tile-corner-clean.png, mobile-atm-booth-header.png, mobile-reference-body.png (592 KB), mobile-reference-header.png, sample_accounts_card.png, test-corner.svg

## 8. Frontend functions exported but never used
Found by name. Check each one before removing it.
- `src/components/grid/BandedSheet.tsx`: SheetNote
- `src/components/ui/Field.tsx`: OtpInput
- `src/data/applicationStore.ts`: blankForm
- `src/data/applications.ts`: LANGUAGES_LIST
- `src/data/bizApi.ts`: isoToDmySlash
- `src/data/broadcasts.ts`: useBroadcastsLoad, markBroadcastRead, setSelectedBroadcast
- `src/data/cashLoadingOverview.ts`: resetOverviewStore
- `src/data/cbr.ts`: toConsolidated
- `src/data/complaints.ts`: LEGACY_REPORTING_AUTHORITIES, CATEGORY_LIST
- `src/data/email.ts`: useMailLoad, fetchCaseTimeline, blankMail
- `src/data/eodStore.ts`: EOD_TYPES
- `src/data/financeAccountManagement.ts`: useSettlementBanks, exportSettlementBanksCsv
- `src/data/financeApi.ts`: paiseToStr, serverStatusOf, useFinLoad, finAction, financeSummary
- `src/data/financeGstMapping.ts`: getGstMapping
- `src/data/financePayout.ts`: PAYOUT_SECTIONS, getPayout, emptyPayout, savePayout
- `src/data/financeSdStore.ts`: setSecurityDepositStatus
- `src/data/franchiseUploads.ts`: fetchFranchiseUpload
- `src/data/hampReport.ts`: resetHampStore
- `src/data/legal.ts`: fmtDots, resetLegal
- `src/data/legalOtherDocs.ts`: verifyOtherDoc
- `src/data/nav.ts`: containsPath
- `src/data/payoutApi.ts`: apiBankSync
- `src/data/projects.ts`: projectForSite, isBlockedProject
- `src/data/reportsFinancial.ts`: fetchSheetRow
- `src/data/reportsHub.ts`: runScheduleNow
- `src/data/tdsLetters.ts`: tdsOcrPreview
- `src/data/wlaStatements.ts`: wlaSitesOf, wlaOcrPreview
- `src/data/workflow.ts`: OPS_STATUSES, loadTemplateHistory
- `src/lib/auth.ts`: signIn
- `src/lib/live.ts`: liveConnected, onLiveStatus
- `src/lib/mask.ts`: maskAadhaar
- `src/lib/rbac.ts`: syncMyRights, saveRolePerms
- `src/pages/auth/AuthLayout.tsx`: maskIdentity
- `src/pages/email/Mailbox.tsx`: TrackerChip
- `src/pages/finance/shared.tsx`: WrappedBands, SourceNote, ReportHeading, InfoBanner, RecordSection, RecordFooter, TInput, LockedInput, RadioCards
- `src/pages/franchise/transfer/model.ts`: TIER_KIND
- `src/pages/mobile/data/mobileSession.ts`: myScopeNow
- `src/pages/payout/business/bmStore.ts`: ruleOr
- `src/pages/payout/overview/ai.ts`: AI_DISCLAIMER
- `src/pages/payout/overview/compute.ts`: tlSharesFor
- `src/pages/payout/plans/model.ts`: sitesOfVertical, gstOf
- `v2/src/ds/format.js`: parseSearch, roleLabel, isConsoleRole, roleTone, accountState, formatWhen, formatDate, kitchenStatus, kitchenAddress, kitchenHoursText, phoneText, ORDER_STATUS, SUBSCRIPTION_STATUS, compactNumber
- `v2/src/ds/icons.jsx`: Logo
- `v2/src/ds/kit.jsx`: GroupedMenu, ImageUpload, ListInput
- `v2/src/legacy/toast.ts`: Toaster
- `v2/src/lib/masters.ts`: canViewMasters
- `v2/src/lib/siteRef.tsx`: AtmIdLookup
- `v2/src/mobile/voice.ts`: voiceSupported
- `v2/src/modules/admin/access/api.ts`: fetchPreview
- `v2/src/modules/admin/opsPermissions.tsx`: OpsPermissionsPanel
- `v2/src/modules/finance/AccountHub.tsx`: PayoutAccountHub
- `v2/src/modules/finance/RecordForm.tsx`: gstFigures
- `v2/src/modules/franchiseApp/components/LiveViews.tsx`: NoticeBanner
- `v2/src/modules/franchiseApp/data/chargeBackDisputes.ts`: CHARGEBACK_ATMS
- `v2/src/modules/franchiseApp/data/mobileMockData.ts`: INITIAL_SITES, SUPPORT_LEVELS
- `v2/src/modules/franchise/FranchiseRecord.tsx`: KycTab
- `v2/src/modules/franchise/kycLocal.ts`: mockDocsChecked, mockAddVersion
- `v2/src/modules/franchise/links.tsx`: QuickLinks, FRANCHISE_LINKS, ONBOARDING_LINKS
- `v2/src/modules/franchise/networkReg.tsx`: LocalOnlyBanner, decideMappingServer, decideEntityServer, raiseMapping, raiseEntity
- `v2/src/modules/franchise/shared.tsx`: KYC_STATUSES
- `v2/src/modules/legal/data.tsx`: useSiteInfos, looksLikeId
- `v2/src/modules/legal/pvc.tsx`: ackMine
- `v2/src/modules/operations/cash/extras.ts`: reloadCashExtras
- `v2/src/modules/people/broadcast/broadcastTypes.ts`: B_STATUSES
- `v2/src/modules/people/email/mailTypes.ts`: trackerType
- `v2/src/modules/people/lib.ts`: togglePage
- `v2/src/modules/people/tasks/taskExtras.ts`: matchesDue, downloadTasksCsv
- `v2/src/modules/setup/config/api.ts`: isConfigAdmin, checklistApi
- `v2/src/modules/sites/actions.ts`: createSite
- `v2/src/modules/sites/hub/MasterOverview.tsx`: SetupTracker
- `v2/src/modules/sites/hub/kit.tsx`: dsTone
- `v2/src/shell/PageSwitch.tsx`: REGISTRATION_PAGES
- `v2/src/shell/nav.ts`: CLASSIC_URL, linkFor

## 9. Backend functions exported but never used in `src`
Scripts and tests may use some (the `set…Provider` ones are test hooks).
- `src/config/constants.ts`: SECURITY_ADMIN_ROLES
- `src/db/transaction.ts`: currentSession
- `src/lib/misc.ts`: addMs
- `src/lib/validate.ts`: zId
- `src/modules/access/enforce.ts`: requireAnyAccess
- `src/modules/calling/model.ts`: CALL_PURPOSES
- `src/modules/cashloading/model.ts`: clBalancePaise
- `src/modules/categories/model.ts`: CATEGORY_KEYS
- `src/modules/cbr/shared.ts`: assertOwnFranchise, ownFilter, mustFind
- `src/modules/closure/model.ts`: CLOSURE_REASONS, OUTSTANDING_HEADS, DEDUCTION_HEADS
- `src/modules/courier/model.ts`: ENVELOPE_TYPES, DAK_DEPARTMENTS, DOCUMENT_CATEGORIES, DAK_TAGS, DAK_BRANCHES
- `src/modules/disputes/chargeback.ts`: extractFromText, extractFromRow
- `src/modules/disputes/extractors.ts`: setChargebackExtractor
- `src/modules/disputes/jobs.ts`: reminderPlan, stopOpsBJobs
- `src/modules/disputes/mailbox.ts`: setMailboxFetcher
- `src/modules/disputes/model.ts`: FTD_OUTCOMES, RESPONSE_FROM, TXN_CONFIRMATIONS, CB_OUTCOMES, NATURES_OF_INCIDENT
- `src/modules/eod/model.ts`: EOD_CATEGORIES
- `src/modules/eod/service.ts`: EOD_CORRECTABLE_KEYS
- `src/modules/finance/clfLimit.ts`: isSelfFunding
- `src/modules/finance/clf/index.ts`: CLF_PAYMENT_TYPES
- `src/modules/finance/overage/index.ts`: OVERAGE_TYPES
- `src/modules/finance/sd/index.ts`: DEPOSIT_CATEGORIES
- `src/modules/finance/staffexpense/index.ts`: EXPENSE_CATEGORIES
- `src/modules/forecast/model.ts`: CRA_OPTIONS, ALF_REQUESTED_TO
- `src/modules/franchises/profile.ts`: PROFILE_KEYS
- `src/modules/franuploads/routes.ts`: UPLOAD_REVIEWERS
- `src/modules/hrms/heads.ts`: HEAD_CATEGORIES
- `src/modules/hrms/model.ts`: PAYMENT_MODES
- `src/modules/legal/model.ts`: CHEQUE_TYPES, CHEQUE_DISPATCH_TO, OTHER_CATEGORIES, NOTICE_TYPES
- `src/modules/legal/pvcModel.ts`: LEGACY_PERSON_TYPE, MODIFICATION_REASONS
- `src/modules/legal/pvcService.ts`: checkFranchisePvcCompliance, pvcComplianceGuard
- `src/modules/opsintel/model.ts`: HAMP_STATUSES
- `src/modules/opsintel/shared.ts`: ADMINS
- `src/modules/opsintel/statuses.ts`: statusesFor
- `src/modules/payout/common.ts`: parentsOf, notFoundIf
- `src/modules/payout/plans/model.ts`: PLAN_TYPES, TXN_TYPES
- `src/modules/privacy/model.ts`: CONSENT_CHANNELS
- `src/modules/projects/common.ts`: paiseToRupees
- `src/modules/projects/model.ts`: PENDING_CATEGORIES
- `src/modules/projects/service.ts`: ADMIN_ROLES, setChecklists
- `src/modules/rbac/service.ts`: opsCan
- `src/modules/reports/service.ts`: siteForSheet
- `src/modules/setupcfg/model.ts`: SLA_CATEGORIES, ESC_CATEGORIES, ESC_CHANNELS, ORG_TYPES
- `src/modules/setupcfg/service.ts`: createSlaRule, updateSlaRule, deleteSlaRule, createContact, updateContact, deleteContact, createUnit, updateUnit, deleteUnit, updateSchedule, updateRecipients
- `src/modules/support/model.ts`: TICKET_CATEGORIES
- `src/modules/tasks/model.ts`: DEPTS
- `src/modules/transfers/service.ts`: assertSuperAdmin
- `src/modules/wlaindent/model.ts`: DENOMS
- `src/modules/workflow/service.ts`: updateConfig, seedWorkflow
- `src/providers/ai.ts`: setAiProvider
- `src/providers/bankpayout.ts`: signGenericWebhook, setBankPayout
- `src/providers/captcha.ts`: setCaptchaProvider
- `src/providers/esign.ts`: setESignProvider
- `src/providers/gsp.ts`: setGsp
- `src/providers/index.ts`: setProviders
- `src/providers/kyc.ts`: setKycProvider
- `src/providers/ocr.ts`: setOcrProvider
- `src/providers/push.ts`: setPushProvider
- `src/seed/frontendData.ts`: seedFranchises, seedNetwork, seedSites, seedPortability
