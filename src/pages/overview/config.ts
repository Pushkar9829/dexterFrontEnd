// What each sidebar group's Overview page shows: number cards, bar breakdowns and short lists, all read from the
// backend's existing summary and list endpoints. A source the role may not read (403) is skipped, and every card that
// needs it is hidden.
import { get } from '@/lib/api'
import { fromPaise } from '@/lib/format'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Data = any
export type Bar = { label: string; value: number; hint?: string }
export type Row = { label: string; meta?: string; tone?: 'danger' | 'warning' | 'info' | 'neutral' }

export type StatDef = {
  from: string
  label: string
  icon: string
  tone?: string
  to?: string
  value: (d: Data) => number | string | null | undefined
  hint?: (d: Data) => string | undefined
}
export type BarDef = { from: string; title: string; icon: string; to?: string; money?: boolean; items: (d: Data) => Bar[] }
export type ListDef = { from: string; title: string; icon: string; to?: string; empty: string; rows: (d: Data) => Row[] }
export type OverviewDef = { sources: Record<string, () => Promise<Data>>; stats: StatDef[]; bars: BarDef[]; lists?: ListDef[] }

// ---- helpers ----
const q = (p: string, query?: Record<string, string | number | boolean>) => () => get<Data>(p, query)
const all = (p: string, query: Record<string, string | number | boolean> = {}) => q(p, { limit: 200, ...query })
const total =
  (p: string, query: Record<string, string | number | boolean> = {}) =>
  () =>
    get<Data>(p, { limit: 1, ...query }).then((d) => d?.total ?? 0)
/** { a: 1, b: 2 } -> bars, largest first. */
export const bars = (o: Record<string, unknown> | null | undefined, top = 10): Bar[] =>
  Object.entries(o ?? {})
    .map(([label, value]) => ({ label, value: Number(value) || 0 }))
    .filter((b) => b.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, top)
/** Count list items by a field. */
const countBy = (items: Data[] | undefined, field: string) => {
  const out: Record<string, number> = {}
  for (const it of items ?? []) {
    const k = String(it?.[field] ?? '—')
    out[k] = (out[k] ?? 0) + 1
  }
  return out
}
const sum = (o: Record<string, unknown> | null | undefined) => Object.values(o ?? {}).reduce<number>((s, v) => s + (Number(v) || 0), 0)
export const nf = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-IN'))
export const inr = (paise: number | null | undefined) => fromPaise(paise, 'none')
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—')
const SEV: Record<string, Row['tone']> = { High: 'danger', Critical: 'danger', Medium: 'warning', Low: 'info', Info: 'neutral' }

const FIN_LABEL: Record<string, string> = {
  'gst-mappings': 'GST mapping',
  'gst-invoices': 'GST invoices',
  clf: 'Cash loading funds',
  'security-deposits': 'Security deposits',
  'settlement-banks': 'Settlement banks',
  'settlement-mappings': 'Settlement mapping',
  'account-openings': 'Account openings',
  'ac-change-requests': 'A/c change requests',
  'payout-accounts': 'Payout accounts',
  salaries: 'Salaries',
  'staff-expenses': 'Staff expenses',
  'tds-compliance': 'TDS compliance',
}
const PAYOUT_PENDING: Record<string, string> = {
  planApprovals: 'Plans',
  mappingApprovals: 'Mappings',
  batchApprovals: 'Batches',
  beneficiaryApprovals: 'Bank accounts',
  tlRuleApprovals: 'TL rules',
  tlShareApprovals: 'TL shares',
  bmSiteApprovals: 'BM sites',
  expenseApprovals: 'Expenses',
  financeRuleDecisions: 'Finance rules',
}
const INTEL_LABEL: Record<string, string> = {
  pendingCbr: 'CBR pending',
  pendingEod: 'EOD pending',
  pendingCashLoading: 'Cash loading pending',
  openChargebacks: 'Open charge-backs',
  escalatedChargebacks: 'Escalated charge-backs',
  openFieldDisputes: 'Field disputes',
  openComplaints: 'Open complaints',
  breachedComplaints: 'SLA-breached complaints',
  pendingWla: 'WLA pending',
  overdueTasks: 'Overdue tasks',
}
const relabel = (o: Record<string, unknown> | undefined, names: Record<string, string>) =>
  Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [names[k] ?? k, v]))

/** Keyed by the group's short key (nav.ts, before display names). */
export const OVERVIEWS: Record<string, OverviewDef> = {
  Overview: {
    sources: { dash: q('/dashboard/summary'), intel: q('/ops-intel/overview', { ai: false }) },
    stats: [
      {
        from: 'dash',
        label: 'Waiting for approval',
        icon: 'checkCircle',
        tone: 'warning',
        to: '/communication-hub/my-work',
        value: (d) => d.kpis?.find((k: Data) => k.key === 'approvals')?.value,
      },
      {
        from: 'dash',
        label: 'Active tasks',
        icon: 'listChecks',
        tone: 'info',
        to: '/communication-hub/my-work',
        value: (d) => d.kpis?.find((k: Data) => k.key === 'tasks')?.value,
      },
      {
        from: 'intel',
        label: 'Overdue tasks',
        icon: 'clock',
        tone: 'warning',
        to: '/communication-hub/team-tasks/command-center',
        value: (d) => d.counts?.overdueTasks,
      },
      {
        from: 'intel',
        label: 'Open complaints',
        icon: 'message',
        tone: 'brand',
        to: '/operations/complaints',
        value: (d) => d.counts?.openComplaints,
        hint: (d) => `${nf(d.counts?.breachedComplaints)} past SLA`,
      },
      {
        from: 'intel',
        label: 'Open charge-backs',
        icon: 'alertTriangle',
        to: '/operations/reconciliation',
        value: (d) => d.counts?.openChargebacks,
        hint: (d) => `${nf(d.counts?.escalatedChargebacks)} escalated`,
      },
      {
        from: 'intel',
        label: 'Cash records pending',
        icon: 'banknote',
        tone: 'teal',
        to: '/operations/cbr-register',
        value: (d) => (d.counts?.pendingCbr ?? 0) + (d.counts?.pendingEod ?? 0) + (d.counts?.pendingCashLoading ?? 0),
        hint: (d) => `CBR ${nf(d.counts?.pendingCbr)} · EOD ${nf(d.counts?.pendingEod)} · Loading ${nf(d.counts?.pendingCashLoading)}`,
      },
    ],
    bars: [
      {
        from: 'dash',
        title: 'Approvals by area',
        icon: 'checkCircle',
        to: '/communication-hub/my-work',
        items: (d) =>
          bars(
            relabel(d.approvals, {
              legal: 'Legal documents',
              installations: 'Site installations',
              applications: 'Franchise applications',
              kyc: 'KYC',
              expenseClaims: 'Expense claims',
              broadcasts: 'Announcements',
            }),
          ),
      },
      {
        from: 'dash',
        title: 'Open tickets',
        icon: 'inbox',
        items: (d) => (d.tickets ?? []).map((t: Data) => ({ label: t.name, value: t.value ?? 0 })),
      },
    ],
  },

  Reports: {
    sources: { intel: q('/ops-intel/overview', { ai: false }) },
    stats: [
      {
        from: 'intel',
        label: 'Cash records pending',
        icon: 'banknote',
        tone: 'teal',
        to: '/operations/mis',
        value: (d) => (d.counts?.pendingCbr ?? 0) + (d.counts?.pendingEod ?? 0) + (d.counts?.pendingCashLoading ?? 0),
        hint: (d) => `CBR ${nf(d.counts?.pendingCbr)} · EOD ${nf(d.counts?.pendingEod)} · Loading ${nf(d.counts?.pendingCashLoading)}`,
      },
      {
        from: 'intel',
        label: 'Open complaints',
        icon: 'message',
        tone: 'brand',
        to: '/operations/ai-overview',
        value: (d) => d.counts?.openComplaints,
        hint: (d) => `${nf(d.counts?.breachedComplaints)} past SLA`,
      },
      {
        from: 'intel',
        label: 'Open charge-backs',
        icon: 'alertTriangle',
        to: '/operations/ai-overview',
        value: (d) => d.counts?.openChargebacks,
        hint: (d) => `${nf(d.counts?.escalatedChargebacks)} escalated`,
      },
      { from: 'intel', label: 'WLA statements pending', icon: 'fileText', to: '/operations/mis', value: (d) => d.counts?.pendingWla },
    ],
    bars: [
      {
        from: 'intel',
        title: 'Operations queues',
        icon: 'layers',
        to: '/operations/ai-overview',
        items: (d) => bars(relabel(d.counts, INTEL_LABEL)),
      },
    ],
    lists: [
      {
        from: 'intel',
        title: 'What needs attention',
        icon: 'alertCircle',
        to: '/operations/ai-overview',
        empty: 'Nothing flagged right now.',
        rows: (d) => (d.facts ?? []).slice(0, 8).map((f: Data) => ({ label: f.text, meta: f.area, tone: SEV[f.severity] })),
      },
    ],
  },

  'Sites & franchises': {
    sources: { sites: q('/sites/overview'), proj: q('/projects/summary'), apps: q('/onboarding/applications', { limit: 1 }) },
    stats: [
      {
        from: 'sites',
        label: 'ATM sites',
        icon: 'atm',
        tone: 'teal',
        to: '/projects/site-master',
        value: (d) => nf(d.total),
        hint: (d) => `${nf(d.operational)} operational`,
      },
      {
        from: 'sites',
        label: 'Legal complete',
        icon: 'scale',
        to: '/legal/documents',
        value: (d) => nf(d.legalComplete),
        hint: (d) => `${pct(d.legalComplete, d.total)} of sites`,
      },
      {
        from: 'sites',
        label: 'Account mapped',
        icon: 'landmark',
        to: '/finance/settlement-bank',
        value: (d) => nf(d.accountMapped),
        hint: (d) => `${pct(d.accountMapped, d.total)} of sites`,
      },
      // Submitted applications (Under review / KYC pending): their sites are created on approval.
      {
        from: 'apps',
        label: 'Sites awaiting approval',
        icon: 'clock',
        tone: 'warning',
        to: '/franchise/network-registrations/approvals?tab=Applications',
        value: (d) => nf((d.counts?.['Under review'] ?? 0) + (d.counts?.['KYC pending'] ?? 0)),
        hint: () => 'Applications under review or KYC',
      },
      {
        from: 'proj',
        label: 'Installations running',
        icon: 'wrench',
        tone: 'info',
        to: '/projects/installation',
        value: (d) => nf(d.installationsRunning),
        hint: (d) => `${nf(d.pendingAdminApproval)} awaiting admin approval`,
      },
    ],
    bars: [
      {
        from: 'sites',
        title: 'Sites by state',
        icon: 'mapPin',
        to: '/projects/site-master',
        items: (d) => (d.byState ?? []).slice(0, 10).map((s: Data) => ({ label: s.state || '—', value: s.count })),
      },
      {
        from: 'sites',
        title: 'Sites by type',
        icon: 'atm',
        items: (d) => (d.byType ?? []).map((s: Data) => ({ label: s.siteType || '—', value: s.count })),
      },
      { from: 'proj', title: 'Projects by stage', icon: 'folder', to: '/projects/active', items: (d) => bars(d.lifecycle) },
      {
        from: 'sites',
        title: 'Site setup progress',
        icon: 'listChecks',
        items: (d) => (d.steps ?? []).map((s: Data) => ({ label: s.label, value: s.completed, hint: s.dept ? `· ${s.dept}` : undefined })),
      },
    ],
  },

  Franchise: {
    sources: { fr: q('/franchises/stats'), apps: all('/onboarding/applications'), kyc: all('/onboarding/kyc') },
    stats: [
      {
        from: 'fr',
        label: 'Franchises',
        icon: 'building',
        tone: 'violet',
        to: '/franchise/master-data',
        value: (d) => nf((d.rows ?? []).reduce((s: number, r: Data) => s + r.count, 0)),
        hint: (d) => `${nf((d.rows ?? []).reduce((s: number, r: Data) => s + r.atms, 0))} ATMs`,
      },
      { from: 'apps', label: 'Applications', icon: 'userPlus', tone: 'info', to: '/franchise/registrations', value: (d) => nf(d.total) },
      { from: 'kyc', label: 'KYC records', icon: 'checkCircle', to: '/franchise/kyc', value: (d) => nf(d.total) },
    ],
    bars: [
      {
        from: 'fr',
        title: 'Franchises by tier',
        icon: 'building',
        to: '/franchise/master-data',
        items: (d) => bars(countSum(d.rows, 'tier')),
      },
      {
        from: 'fr',
        title: 'Franchises by status',
        icon: 'building',
        to: '/franchise/master-data',
        items: (d) => bars(countSum(d.rows, 'status')),
      },
      {
        from: 'apps',
        title: 'Applications by status',
        icon: 'userPlus',
        to: '/franchise/registrations',
        items: (d) => bars(d.counts && typeof d.counts === 'object' ? d.counts : countBy(d.items, 'status')),
      },
      { from: 'kyc', title: 'KYC by status', icon: 'checkCircle', to: '/franchise/kyc', items: (d) => bars(countBy(d.items, 'status')) },
    ],
  },

  Service: {
    sources: {
      cmp: q('/complaints/dashboard'),
      cb: all('/disputes/chargebacks'),
      ftx: all('/disputes/failed-txns'),
      up: total('/franchise-uploads', { status: 'Pending Verification' }),
      inward: all('/courier/inward'),
    },
    stats: [
      {
        from: 'cmp',
        label: 'Open complaints',
        icon: 'message',
        tone: 'brand',
        to: '/operations/complaints',
        value: (d) => nf(d.open),
        hint: (d) => `${nf(d.total)} in total`,
      },
      {
        from: 'cmp',
        label: 'Past SLA',
        icon: 'alertTriangle',
        tone: 'warning',
        to: '/operations/complaints',
        value: (d) => nf(d.breached),
        hint: (d) => `${nf(d.atRisk)} at risk · ${nf(d.escalated)} escalated`,
      },
      {
        from: 'cmp',
        label: 'SLA met',
        icon: 'checkCircle',
        tone: 'success',
        value: (d) => (d.slaMetPct == null ? '—' : `${Math.round(d.slaMetPct)}%`),
        hint: (d) => `${nf(d.resolved)} resolved · ${nf(d.closed)} closed`,
      },
      { from: 'cb', label: 'Charge-backs', icon: 'alertTriangle', to: '/operations/reconciliation', value: (d) => nf(d.total) },
      { from: 'ftx', label: 'Failed transactions', icon: 'arrowLeftRight', to: '/operations/reconciliation', value: (d) => nf(d.total) },
      { from: 'up', label: 'Uploads to review', icon: 'smartphone', tone: 'info', to: '/franchise/uploads', value: (d) => nf(d) },
    ],
    bars: [
      { from: 'cmp', title: 'Open by priority', icon: 'alertCircle', to: '/operations/complaints', items: (d) => bars(d.openByPriority) },
      { from: 'cmp', title: 'Open by category', icon: 'message', to: '/operations/complaints', items: (d) => bars(d.openByCategory) },
      { from: 'cmp', title: 'Open by department', icon: 'users', items: (d) => bars(d.openByDepartment) },
      {
        from: 'cb',
        title: 'Charge-backs by status',
        icon: 'alertTriangle',
        to: '/operations/reconciliation',
        items: (d) => bars(countBy(d.items, 'status')),
      },
      {
        from: 'ftx',
        title: 'Failed transactions by status',
        icon: 'arrowLeftRight',
        to: '/operations/reconciliation',
        items: (d) => bars(countBy(d.items, 'status')),
      },
      {
        from: 'inward',
        title: 'Inward post by status',
        icon: 'send',
        to: '/operations/postal-courier',
        items: (d) => bars(countBy(d.items, 'status')),
      },
    ],
    lists: [
      {
        from: 'cmp',
        title: 'Repeat issues',
        icon: 'history',
        to: '/operations/complaints',
        empty: 'No ATM has repeat complaints.',
        rows: (d) =>
          (d.repeatIssues ?? []).slice(0, 8).map((r: Data) => ({
            label: `${r.atmId} · ${r.category}`,
            meta: `${r.count} complaints`,
            tone: r.count >= 3 ? 'danger' : 'warning',
          })),
      },
    ],
  },

  'Cash & ATM operations': {
    sources: {
      cbr: q('/cbr/summary'),
      cl: q('/cash-loading/summary'),
      eod: q('/eod/summary'),
      alf: q('/alf/kpis'),
      up: q('/cbr/daily/eod-summary', { limit: 200 }),
    },
    stats: [
      {
        from: 'cbr',
        label: 'CBR to verify / approve',
        icon: 'banknote',
        tone: 'warning',
        to: '/operations/cbr-register',
        value: (d) => nf((d.pendingVerification ?? 0) + (d.pendingApproval ?? 0)),
        hint: (d) => `${inr(d.approvedAmountPaise)} approved`,
      },
      {
        from: 'cl',
        label: 'Cash loading pending',
        icon: 'truck',
        tone: 'info',
        to: '/operations/cash-loading-overview',
        value: (d) => nf((d.pendingVerification ?? 0) + (d.pendingApproval ?? 0)),
        hint: (d) => `${inr(d.approvedAmountPaise)} approved`,
      },
      {
        from: 'eod',
        label: 'EOD exceptions',
        icon: 'clock',
        tone: 'warning',
        to: '/operations/eod',
        value: (d) => nf(d.ruleExceptions),
        hint: (d) => `${nf(d.awaitingApproval)} awaiting approval · ${nf(d.total)} total`,
      },
      {
        from: 'alf',
        label: 'ALF outstanding',
        icon: 'wallet',
        tone: 'brand',
        to: '/operations/alf',
        value: (d) => inr(d.outstandingPaise),
        hint: (d) => `${nf(d.overdue)} overdue`,
      },
      {
        from: 'alf',
        label: 'ALF disbursed',
        icon: 'trendingUp',
        tone: 'teal',
        to: '/operations/alf',
        value: (d) => inr(d.disbursedPaise),
        hint: (d) => `${inr(d.recoveredPaise)} recovered`,
      },
      {
        from: 'up',
        label: 'EOD uploads (7 days)',
        icon: 'checkCircle',
        tone: 'success',
        to: '/operations/eod',
        value: (d) => {
          const done = (d.items ?? []).reduce((s: number, i: Data) => s + i.uploadedDays, 0)
          return pct(done, (d.items ?? []).length * (d.dates ?? []).length)
        },
        hint: (d) => `${nf((d.items ?? []).length)} FFM sites`,
      },
    ],
    bars: [
      { from: 'cbr', title: 'CBR by status', icon: 'banknote', to: '/operations/cbr-register', items: (d) => bars(d.byStatus) },
      {
        from: 'cl',
        title: 'Cash loading by status',
        icon: 'truck',
        to: '/operations/cash-loading-overview',
        items: (d) => bars(d.byStatus),
      },
      { from: 'eod', title: 'EOD by stage', icon: 'clock', to: '/operations/eod', items: (d) => bars(d.byStage) },
      { from: 'alf', title: 'ALF by status', icon: 'wallet', to: '/operations/alf', items: (d) => bars(d.byStatus) },
      {
        from: 'cbr',
        title: 'CBR amounts approved',
        icon: 'banknote',
        money: true,
        items: (d) =>
          bars({ 'Total approved': d.approvedAmountPaise, Withdrawals: d.approvedWithdrawalPaise, Indents: d.approvedIndentPaise }),
      },
      {
        from: 'up',
        title: 'Sites missing EOD uploads',
        icon: 'alertCircle',
        to: '/operations/eod',
        items: (d) =>
          (d.items ?? [])
            .filter((i: Data) => i.pendingDays > 0)
            .sort((a: Data, b: Data) => b.pendingDays - a.pendingDays)
            .slice(0, 8)
            .map((i: Data) => ({
              label: [i.atmId || i.siteId, i.location].filter(Boolean).join(' · '),
              value: i.pendingDays,
              hint: 'days',
            })),
      },
    ],
  },

  Money: {
    sources: { fin: q('/finance/summary'), pay: q('/payout/overview'), dash: q('/finance/dashboard') },
    stats: [
      {
        from: 'fin',
        label: 'Finance approvals',
        icon: 'checkCircle',
        tone: 'warning',
        to: '/finance?tab=approvals',
        value: (d) => nf(d.pendingApprovals),
        hint: () => 'Pending at Finance or Admin',
      },
      {
        from: 'dash',
        label: 'Approved SD',
        icon: 'shield',
        tone: 'success',
        to: '/finance/security-deposits',
        value: (d) => inr(d.kpis?.approvedSd),
        hint: (d) => `Pending ${inr(d.kpis?.pendingSd)}`,
      },
      {
        from: 'dash',
        label: 'Available CLF',
        icon: 'banknote',
        tone: 'brand',
        to: '/finance/clf',
        value: (d) => inr(d.kpis?.availableClf),
        hint: (d) => `Approved ${inr(d.kpis?.totalClf)} · utilized ${inr(d.kpis?.utilizedClf)}`,
      },
      {
        from: 'dash',
        label: 'GST payment pending',
        icon: 'fileText',
        tone: 'warning',
        to: '/finance/gst',
        value: (d) => inr(d.kpis?.paymentPending),
        hint: (d) => `${nf(d.kpis?.reconciledInvoices)} reconciled · paid ${inr(d.kpis?.totalPaid)}`,
      },
      {
        from: 'pay',
        label: 'Payout net',
        icon: 'wallet',
        tone: 'brand',
        to: '/finance/payouts',
        value: (d) => inr(d.amounts?.net),
        hint: (d) => `Gross ${inr(d.amounts?.gross)}`,
      },
      {
        from: 'pay',
        label: 'Paid out',
        icon: 'checkCircle',
        tone: 'success',
        to: '/finance/payouts/monthly',
        value: (d) => inr(d.amounts?.paid),
        hint: (d) => `${pct(d.amounts?.paid ?? 0, d.amounts?.net ?? 0)} of net`,
      },
      { from: 'pay', label: 'TDS deducted', icon: 'fileText', to: '/finance/tds-compliance', value: (d) => inr(d.amounts?.tds) },
      {
        from: 'pay',
        label: 'Payout approvals',
        icon: 'listChecks',
        tone: 'info',
        to: '/finance/payouts',
        value: (d) => nf(sum(d.pending)),
        hint: (d) => `${nf(d.batches?.total)} batches`,
      },
      {
        from: 'pay',
        label: 'Payout warnings',
        icon: 'alertTriangle',
        tone: 'warning',
        to: '/finance/payouts',
        value: (d) => nf((d.insights ?? []).length),
      },
    ],
    bars: [
      {
        from: 'fin',
        title: 'Waiting for approval, by register',
        icon: 'checkCircle',
        items: (d) =>
          bars(
            Object.fromEntries(
              Object.entries(d.modules ?? {}).map(([k, v]: [string, Data]) => [
                FIN_LABEL[k] ?? k,
                (v?.Submitted ?? 0) + (v?.Verified ?? 0),
              ]),
            ),
          ),
      },
      {
        from: 'fin',
        title: 'Drafts, by register',
        icon: 'fileText',
        items: (d) =>
          bars(Object.fromEntries(Object.entries(d.modules ?? {}).map(([k, v]: [string, Data]) => [FIN_LABEL[k] ?? k, v?.Draft ?? 0]))),
      },
      {
        from: 'fin',
        title: 'Approved records, by register',
        icon: 'checkCircle',
        items: (d) =>
          bars(Object.fromEntries(Object.entries(d.modules ?? {}).map(([k, v]: [string, Data]) => [FIN_LABEL[k] ?? k, v?.Approved ?? 0]))),
      },
      {
        from: 'pay',
        title: 'Payout approvals pending',
        icon: 'listChecks',
        to: '/finance/payouts',
        items: (d) => bars(relabel(d.pending, PAYOUT_PENDING)),
      },
      {
        from: 'pay',
        title: 'Payout batches by status',
        icon: 'wallet',
        to: '/finance/payouts/monthly',
        items: (d) => bars(d.batches?.byStatus),
      },
      {
        from: 'pay',
        title: 'Payout amounts',
        icon: 'wallet',
        money: true,
        items: (d) => bars({ Gross: d.amounts?.gross, TDS: d.amounts?.tds, Net: d.amounts?.net, Paid: d.amounts?.paid }),
      },
    ],
    lists: [
      {
        from: 'pay',
        title: 'Payout warnings',
        icon: 'alertTriangle',
        to: '/finance/payouts',
        empty: 'No payout warnings.',
        rows: (d) =>
          (d.insights ?? [])
            .slice(0, 8)
            .map((i: Data) => ({ label: `${i.kind}${i.atmId ? ` · ${i.atmId}` : ''}`, meta: i.detail, tone: SEV[i.severity] })),
      },
    ],
  },

  Legal: {
    sources: { legal: q('/legal/overview') },
    stats: [
      {
        from: 'legal',
        label: 'Action required',
        icon: 'scale',
        tone: 'warning',
        to: '/legal/documents',
        value: (d) => nf(d.byStatus?.['Action Required'] ?? 0),
        hint: (d) => `${nf(d.byStatus?.['Under Review'] ?? 0)} under review`,
      },
      { from: 'legal', label: 'Overdue', icon: 'clock', tone: 'warning', to: '/legal/documents', value: (d) => nf(d.overdue) },
      {
        from: 'legal',
        label: 'Sites cleared',
        icon: 'checkCircle',
        tone: 'success',
        to: '/legal/sites',
        value: (d) => nf(d.sitesCleared),
        hint: (d) => `of ${nf(d.sites)} sites (${pct(d.sitesCleared, d.sites)})`,
      },
      {
        from: 'legal',
        label: 'Cheques to acknowledge',
        icon: 'fileText',
        to: '/legal/cheques',
        value: (d) => nf(d.chequesPendingAck),
        hint: (d) => `${nf(d.cheques)} cheques`,
      },
      {
        from: 'legal',
        label: 'Police verification expiring',
        icon: 'shield',
        tone: 'info',
        to: '/legal/pvc',
        value: (d) => nf(d.pvcExpiringIn30Days),
        hint: () => 'In the next 30 days',
      },
      {
        from: 'legal',
        label: 'Other documents to review',
        icon: 'inbox',
        to: '/legal/other-documents',
        value: (d) => nf(d.otherDocsPendingReview),
      },
    ],
    bars: [
      { from: 'legal', title: 'Documents by status', icon: 'scale', to: '/legal/documents', items: (d) => bars(d.byStatus) },
      {
        from: 'legal',
        title: 'Documents by type',
        icon: 'fileText',
        to: '/legal/documents',
        items: (d) =>
          bars(
            countSum(
              (d.byKind ?? []).map((k: Data) => ({ ...k, kind: KIND[k.kind] ?? k.kind })),
              'kind',
              'count',
            ),
          ),
      },
      {
        from: 'legal',
        title: 'Waiting for action, by type',
        icon: 'alertCircle',
        to: '/legal/documents',
        items: (d) =>
          bars(
            countSum(
              (d.byKind ?? [])
                .filter((k: Data) => k.status === 'Action Required' || k.status === 'Resubmission Required')
                .map((k: Data) => ({ ...k, kind: KIND[k.kind] ?? k.kind })),
              'kind',
              'count',
            ),
          ),
      },
    ],
  },

  People: {
    sources: {
      att: q('/hrms/attendance', { limit: 1 }),
      leave: all('/hrms/leaves'),
      emp: total('/employees', { status: 'Active' }),
      exp: q('/hrms/expenses/summary'),
    },
    stats: [
      { from: 'emp', label: 'Active employees', icon: 'users', tone: 'teal', to: '/hrms/employees', value: (d) => nf(d) },
      {
        from: 'att',
        label: 'Present',
        icon: 'checkCircle',
        tone: 'success',
        to: '/hrms/attendance',
        value: (d) => nf(d.stats?.present),
        hint: (d) => `${nf(d.stats?.total)} attendance records`,
      },
      {
        from: 'att',
        label: 'Late / half day',
        icon: 'clock',
        tone: 'warning',
        to: '/hrms/attendance',
        value: (d) => nf((d.stats?.late ?? 0) + (d.stats?.halfDay ?? 0)),
        hint: (d) => `${nf(d.stats?.onLeave)} on leave`,
      },
      {
        from: 'leave',
        label: 'Leave requests',
        icon: 'calendar',
        tone: 'info',
        to: '/hrms/leave',
        value: (d) => nf(d.total),
        hint: (d) => `${nf(countBy(d.items, 'status').Pending ?? 0)} pending`,
      },
      {
        from: 'exp',
        label: 'Expense claims',
        icon: 'receipt',
        tone: 'brand',
        to: '/hrms/expenses',
        value: (d) => inr(d.totalPaise),
        hint: (d) => `${nf((d.heads ?? []).reduce((s: number, h: Data) => s + h.claims, 0))} claims`,
      },
    ],
    bars: [
      {
        from: 'exp',
        title: 'Expenses by head',
        icon: 'receipt',
        to: '/hrms/expenses',
        money: true,
        items: (d) => (d.heads ?? []).slice(0, 10).map((h: Data) => ({ label: h.head, value: h.totalPaise })),
      },
      { from: 'leave', title: 'Leave by status', icon: 'calendar', to: '/hrms/leave', items: (d) => bars(countBy(d.items, 'status')) },
      { from: 'leave', title: 'Leave by type', icon: 'calendar', to: '/hrms/leave', items: (d) => bars(countBy(d.items, 'type')) },
      {
        from: 'att',
        title: 'Attendance',
        icon: 'clock',
        to: '/hrms/attendance',
        items: (d) => bars({ Present: d.stats?.present, Late: d.stats?.late, 'Half day': d.stats?.halfDay, 'On leave': d.stats?.onLeave }),
      },
    ],
  },

  Communication: {
    sources: { bc: all('/broadcasts'), unread: total('/notifications', { unread: true }), push: q('/broadcasts/push') },
    stats: [
      {
        from: 'bc',
        label: 'Announcements',
        icon: 'megaphone',
        tone: 'brand',
        to: '/communication-hub/announcements',
        value: (d) => nf(d.total),
      },
      {
        from: 'bc',
        label: 'Average read rate',
        icon: 'checkCircle',
        tone: 'success',
        to: '/communication-hub/announcements',
        value: (d) => avgPct(d.items, 'readPct'),
        hint: (d) => `${avgPct(d.items, 'ackPct')} acknowledged`,
      },
      {
        from: 'unread',
        label: 'Your unread notifications',
        icon: 'bell',
        tone: 'warning',
        to: '/communication-hub/notifications',
        value: (d) => nf(d),
      },
      {
        from: 'push',
        label: 'Push messages',
        icon: 'smartphone',
        tone: 'info',
        to: '/communication-hub/push-notifications',
        value: (d) => nf((d.items ?? []).length),
      },
    ],
    bars: [
      {
        from: 'bc',
        title: 'Announcements by status',
        icon: 'megaphone',
        to: '/communication-hub/announcements',
        items: (d) => bars(countBy(d.items, 'status')),
      },
      { from: 'bc', title: 'Announcements by audience', icon: 'users', items: (d) => bars(countBy(d.items, 'audience')) },
      { from: 'bc', title: 'Announcements by priority', icon: 'alertCircle', items: (d) => bars(countBy(d.items, 'priority')) },
      {
        from: 'push',
        title: 'Push messages by status',
        icon: 'smartphone',
        to: '/communication-hub/push-notifications',
        items: (d) => bars(countBy(d.items, 'status')),
      },
    ],
  },

  Work: {
    sources: { cc: q('/tasks/command-center', { period: 'month' }) },
    stats: [
      {
        from: 'cc',
        label: 'Open tasks',
        icon: 'listChecks',
        tone: 'info',
        to: '/communication-hub/team-tasks',
        value: (d) => nf(d.open),
        hint: (d) => `${nf(d.total)} this month`,
      },
      {
        from: 'cc',
        label: 'Overdue',
        icon: 'clock',
        tone: 'warning',
        to: '/communication-hub/team-tasks/command-center',
        value: (d) => nf(d.overdueOpen),
      },
      {
        from: 'cc',
        label: 'Waiting for approval',
        icon: 'checkCircle',
        to: '/communication-hub/team-tasks',
        value: (d) => nf(d.pendingApproval),
        hint: (d) => `${nf(d.blocked)} blocked`,
      },
      {
        from: 'cc',
        label: 'SLA met',
        icon: 'checkCircle',
        tone: 'success',
        to: '/communication-hub/team-tasks/command-center',
        value: (d) => `${d.slaCompliancePct ?? 100}%`,
        hint: (d) => `Average turnaround ${d.avgTatHours ?? 0}h`,
      },
    ],
    bars: [
      {
        from: 'cc',
        title: 'Open tasks by department',
        icon: 'users',
        to: '/communication-hub/team-tasks/command-center',
        items: (d) =>
          bars(
            countSum(
              (d.cells ?? []).map((c: Data) => ({ ...c, open: c.total - c.closed })),
              'dept',
              'open',
            ),
          ),
      },
      {
        from: 'cc',
        title: 'Blocked tasks by department',
        icon: 'alertCircle',
        to: '/communication-hub/team-tasks/command-center',
        items: (d) => (d.blockers ?? []).map((b: Data) => ({ label: b.department || '—', value: b.count })),
      },
    ],
  },

  'Access control': {
    sources: {
      alerts: all('/security/alerts'),
      devices: all('/security/devices'),
      sessions: total('/security/sessions', { status: 'Active' }),
      logins: all('/security/login-events'),
      auditFail: total('/audit', { outcome: 'failure' }),
    },
    stats: [
      {
        from: 'alerts',
        label: 'Open security alerts',
        icon: 'alertCircle',
        tone: 'warning',
        to: '/identity-and-access/alerts',
        value: (d) => nf(countBy(d.items, 'status').Open ?? 0),
        hint: (d) => `${nf(d.total)} in total`,
      },
      {
        from: 'devices',
        label: 'Devices',
        icon: 'monitor',
        to: '/identity-and-access/devices',
        value: (d) => nf(d.total),
        hint: (d) => `${nf(countBy(d.items, 'status').Pending ?? 0)} awaiting approval`,
      },
      {
        from: 'sessions',
        label: 'Live sessions',
        icon: 'power',
        tone: 'success',
        to: '/identity-and-access/sessions',
        value: (d) => nf(d),
      },
      {
        from: 'logins',
        label: 'Failed sign-ins',
        icon: 'lock',
        tone: 'warning',
        to: '/identity-and-access/sessions?view=history',
        value: (d) => nf((d.items ?? []).filter((e: Data) => e.status !== 'Success').length),
        hint: (d) => `of the last ${nf((d.items ?? []).length)} sign-ins`,
      },
      { from: 'auditFail', label: 'Failed actions (audit)', icon: 'inbox', to: '/identity-and-access/audit-log', value: (d) => nf(d) },
    ],
    bars: [
      {
        from: 'alerts',
        title: 'Alerts by severity',
        icon: 'alertCircle',
        to: '/identity-and-access/alerts',
        items: (d) => bars(countBy(d.items, 'severity')),
      },
      {
        from: 'alerts',
        title: 'Alerts by status',
        icon: 'alertCircle',
        to: '/identity-and-access/alerts',
        items: (d) => bars(countBy(d.items, 'status')),
      },
      {
        from: 'devices',
        title: 'Devices by status',
        icon: 'monitor',
        to: '/identity-and-access/devices',
        items: (d) => bars(countBy(d.items, 'status')),
      },
      {
        from: 'logins',
        title: 'Recent sign-ins by result',
        icon: 'history',
        to: '/identity-and-access/sessions?view=history',
        items: (d) => bars(countBy(d.items, 'status')),
      },
    ],
  },

  Privacy: {
    sources: { p: q('/privacy/dashboard') },
    stats: [
      {
        from: 'p',
        label: 'Active consents',
        icon: 'checkCircle',
        tone: 'success',
        to: '/governance/privacy/consent',
        value: (d) => nf(d.consents?.active),
        hint: (d) => `${nf(d.consents?.withdrawn)} withdrawn`,
      },
      {
        from: 'p',
        label: 'Open grievances',
        icon: 'message',
        tone: 'warning',
        to: '/governance/privacy/grievances',
        value: (d) => nf(d.grievances?.open),
        hint: (d) => `${nf(d.grievances?.overdue)} overdue`,
      },
      {
        from: 'p',
        label: 'Rights requests',
        icon: 'listChecks',
        tone: 'info',
        to: '/governance/privacy/rights',
        value: (d) => nf(d.rights?.open),
        hint: () => 'Open requests',
      },
      {
        from: 'p',
        label: 'Open breaches',
        icon: 'alertTriangle',
        tone: 'warning',
        to: '/governance/privacy/breaches',
        value: (d) => nf(d.breaches?.open),
      },
      { from: 'p', label: 'Deletions due', icon: 'database', to: '/governance/privacy/retention', value: (d) => nf(d.deletionDue) },
      { from: 'p', label: 'Vendors pending', icon: 'building', to: '/governance/privacy/vendors', value: (d) => nf(d.vendorsPending) },
    ],
    bars: [
      {
        from: 'p',
        title: 'Privacy work',
        icon: 'lock',
        items: (d) =>
          bars({
            'Open grievances': d.grievances?.open,
            'Overdue grievances': d.grievances?.overdue,
            'Rights requests': d.rights?.open,
            'Open breaches': d.breaches?.open,
            'Deletions due': d.deletionDue,
            'Vendors pending': d.vendorsPending,
          }),
      },
      {
        from: 'p',
        title: 'Consents',
        icon: 'checkCircle',
        items: (d) => bars({ Active: d.consents?.active, Withdrawn: d.consents?.withdrawn }),
      },
    ],
    lists: [
      {
        from: 'p',
        title: 'Breach report deadlines',
        icon: 'clock',
        to: '/governance/privacy/breaches',
        empty: 'No open breach timers.',
        rows: (d) =>
          (d.breaches?.timers ?? []).map((t: Data) => ({
            label: `${t.breachId} · ${t.title}`,
            meta:
              Number(t.hoursLeft) < 0
                ? `${t.state} · ${Math.abs(Number(t.hoursLeft)).toFixed(1)}h past deadline`
                : `${t.state} · ${t.hoursLeft}h left`,
            tone: t.state === 'Report overdue' ? 'danger' : 'warning',
          })),
      },
    ],
  },

  Settings: {
    sources: { sites: q('/sites/overview'), users: all('/users') },
    stats: [
      {
        from: 'users',
        label: 'Users',
        icon: 'users',
        tone: 'teal',
        to: '/identity-and-access/users-access',
        value: (d) => nf(d.total),
        hint: (d) => `${nf(countBy(d.items, 'status').Active ?? 0)} active`,
      },
      { from: 'sites', label: 'Sites in master data', icon: 'database', to: '/master-data/overview', value: (d) => nf(d.total) },
      {
        from: 'sites',
        label: 'Fully mapped sites',
        icon: 'checkCircle',
        tone: 'success',
        to: '/master-data/overview',
        value: (d) => nf(d.accountMapped),
        hint: (d) => `${pct(d.accountMapped, d.total)} account-mapped`,
      },
    ],
    bars: [
      {
        from: 'users',
        title: 'Users by role',
        icon: 'key',
        to: '/identity-and-access/access-control',
        items: (d) => bars(countBy(d.items, 'role'), 12),
      },
      {
        from: 'users',
        title: 'Users by status',
        icon: 'users',
        to: '/identity-and-access/users-access',
        items: (d) => bars(countBy(d.items, 'status')),
      },
      {
        from: 'sites',
        title: 'Master-data setup steps done',
        icon: 'listChecks',
        to: '/master-data/overview',
        items: (d) => (d.steps ?? []).map((s: Data) => ({ label: s.label, value: s.completed, hint: s.dept ? `· ${s.dept}` : undefined })),
      },
    ],
  },
}

const KIND: Record<string, string> = {
  LOI: 'Letter of intent',
  AFF: 'Affidavit',
  AGR: 'Agreement',
  KYC: 'KYC',
  PVC: 'Police verification',
  BNK: 'Bank documents',
}

/** Sum a numeric field (default `count`) of rows by another field. */
function countSum(rows: Data[] | undefined, by: string, field = 'count') {
  const out: Record<string, number> = {}
  for (const r of rows ?? []) out[String(r?.[by] ?? '—')] = (out[String(r?.[by] ?? '—')] ?? 0) + (Number(r?.[field]) || 0)
  return out
}
function avgPct(items: Data[] | undefined, field: string) {
  const vals = (items ?? []).map((i) => Number(i?.[field])).filter((n) => Number.isFinite(n))
  return vals.length ? `${Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)}%` : '—'
}
