// /finance/payouts: the Payouts landing page. One "waiting for approval" list across every payout area
// (runs, adjustments, failure confirmations, plans, site mappings, bank accounts, team leader rules and shares,
// BM sites), each row opening the record where the decision is made, plus the main figures.
// The full analytics page (filters, 12 KPIs, reconciliation, P&L, rule-based insights, MIS) is at
// /finance/payouts/analytics (Analytics.tsx).
import { ownEntryOk } from '@/lib/access'
import { PayoutMis } from './PayoutMis'
import { isReportView } from '@/lib/reportView'
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { getSession } from '@/lib/auth'
import { useRole } from '@/lib/rbac'
import { useLoaders } from '@/data/opsApi'
import { pendingRuleCount, planMappingStore, useBeneficiaryAccounts, useBusiness, useFinanceRules, usePlans, useTl } from '@/data/payout'
import { approvedLike } from './monthly/lib'
import { makerOf, type PlanX } from './plans/model'
import { metaOf as tlMetaOf, ruleStatus, tlMetaStore } from './accounts/model'
import { metaOf as bmMetaOf, useBmLocal } from './business/bmStore'
import { CRISP_SCOPE, Badge, Button, Card, DataTable, EmptyState, LinkButton, PageHeader, Pagination, Select } from '@/ds/ui'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { AreaTabs, LoadNotice, MetaBadge, NoteLine, dateTime, inr, isFirstLoad, monthName } from './shared'
import { OVERVIEW_LOADERS, combine, useRunHeaders, useRunSignals } from './data'

type Kind = 'run' | 'adjustment' | 'failure' | 'plan' | 'mapping' | 'account' | 'tlRule' | 'tlShare' | 'bmSite'
const KIND: Record<Kind, { label: string; tone: string }> = {
  run: { label: 'Payout run', tone: 'brand' },
  adjustment: { label: 'Adjustment', tone: 'warning' },
  failure: { label: 'Failed payment', tone: 'danger' },
  plan: { label: 'Plan', tone: 'violet' },
  mapping: { label: 'Site mapping', tone: 'indigo' },
  account: { label: 'Bank account', tone: 'teal' },
  tlRule: { label: 'Team leader rule', tone: 'sky' },
  tlShare: { label: 'Team leader share', tone: 'sky' },
  bmSite: { label: 'BM site', tone: 'info' },
}
type Item = { key: string; kind: Kind; title: string; sub: string; by: string; at?: string; amount?: number; to: string; own: boolean }
const FILTERS = ['q', 'kind'] as const

/** In MIS & Reports the page opens as a view-only report of every payout run and payment (PayoutMis). */
export default function Overview() {
  return isReportView() ? <PayoutMis /> : <PayoutsDesk />
}

function PayoutsDesk() {
  useRole()
  const navigate = useNavigate()
  // Run headers and the few line facts this page needs, not every run's lines (see ./data).
  const runs = useRunHeaders()
  const { signals, state: signalState } = useRunSignals(runs.batches, runs.full)
  const loadState = combine(useLoaders(...OVERVIEW_LOADERS), runs.state, signalState)
  const loading = isFirstLoad(loadState)
  const plans = usePlans() as PlanX[]
  const mappings = planMappingStore.use()
  const accounts = useBeneficiaryAccounts()
  const tl = useTl()
  const tlMeta = tlMetaStore.use()
  const business = useBusiness()
  const bmLocal = useBmLocal()
  const rules = useFinanceRules()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const s = getSession()
  const me = s?.name ?? ''
  const isMe = (by?: string, byId?: string) => !ownEntryOk() && (byId ? byId === s?.userId : !!by && by === me)

  const items = useMemo(() => {
    const out: Item[] = []
    const batchById = new Map(runs.batches.map((b) => [b.id, b]))
    runs.batches
      .filter((b) => b.status === 'Pending Approval')
      .forEach((b) =>
        out.push({
          key: `run-${b.id}`,
          kind: 'run',
          title: b.name,
          sub: `${b.type} · ${monthName(b.month)} · ${b.records} lines`,
          by: b.maker,
          at: b.createdAt,
          amount: runs.netOf(b),
          to: `/finance/payouts/monthly/${b.id}`,
          own: isMe(b.maker),
        }),
      )
    signals.adjustments.forEach((a) =>
      out.push({
        key: `adj-${a.id}`,
        kind: 'adjustment',
        title: `${a.kind} on ${a.atmId}`,
        sub: `${batchById.get(a.batchId)?.name ?? a.batchId} · ${inr(a.before)} → ${inr(a.after)} · ${a.reason}`,
        by: a.by,
        at: a.at,
        amount: a.delta,
        to: `/finance/payouts/monthly/${a.batchId}?tab=adjustments`,
        own: isMe(a.by, a.byId),
      }),
    )
    signals.failures.forEach((f) => {
      const b = batchById.get(f.batchId)
      if (!b) return
      out.push({
        key: `fail-${f.lineId}`,
        kind: 'failure',
        title: `Confirm failure on ${f.atmId}`,
        sub: `${b.name} · ${f.reason ?? 'Marked failed'}`,
        by: f.markedBy ?? '—',
        at: f.at,
        amount: f.amount,
        to: `/finance/payouts/monthly/${b.id}?tab=release`,
        own: f.markedBy === (s?.userId ?? me),
      })
    })
    plans
      .filter((p) => p.status === 'Pending Approval')
      .forEach((p) =>
        out.push({
          key: `plan-${p.code}-${p.version}`,
          kind: 'plan',
          title: `${p.name || 'Untitled'} v${p.version}`,
          sub: `${p.code} · ${p.reactivation ? 'Re-activation' : p.planType}`,
          by: makerOf(p),
          at: p.history[p.history.length - 1]?.at,
          to: `/finance/payouts/plans/${p.code}?v=${p.version}`,
          own: isMe(makerOf(p)),
        }),
      )
    mappings
      .filter((m) => m.status === 'Pending Approval')
      .forEach(
        (m) =>
          out.push({
            key: `map-${m.id}`,
            kind: 'mapping',
            title: `${m.atmId} → ${m.planCode} v${m.planVersion}`,
            sub: `${m.beneficiaryType} · ${m.beneficiaryName}`,
            by: m.maker,
            to: '/finance/plan-mapping',
            own: isMe(m.maker),
          }),
        // the current site-wise mapping page (where mappings are approved) takes no URL filter or id, so it opens there
      )
    accounts
      .filter((a) => a.status === 'Pending')
      .forEach((a) =>
        out.push({
          key: `acc-${a.id}`,
          kind: 'account',
          title: `${a.name} · ${a.bank}`,
          sub: `${a.beneficiaryType} · ${a.id} · from ${a.effectiveFrom}`,
          by: a.maker,
          at: a.history[a.history.length - 1]?.at,
          to: `/finance/payouts/accounts/approvals?review=${encodeURIComponent(a.id)}`,
          own: isMe(a.maker),
        }),
      )
    tl.rules
      .filter((r) => ruleStatus(r, tlMetaOf(tlMeta, r.id)) === 'Pending')
      .forEach((r) => {
        const m = tlMetaOf(tlMeta, r.id)
        out.push({
          key: `tlr-${r.id}`,
          kind: 'tlRule',
          title: `${r.tlName} · ${r.type === 'Percentage' ? `${r.value}%` : inr(r.value)}`,
          sub: `${r.id} · ${r.siteAtmIds.length} sites`,
          by: m.maker,
          at: m.history[m.history.length - 1]?.at,
          to: `/finance/team-leaders/${r.id}`,
          own: isMe(m.maker),
        })
      })
    tl.shares
      .filter((x) => x.approval === 'Pending')
      .forEach((x) =>
        out.push({
          key: `tls-${x.id}`,
          kind: 'tlShare',
          title: `${x.tlName} · ${monthName(x.month)}`,
          sub: x.id,
          by: '—',
          amount: x.share,
          to: '/finance/team-leaders/calculation',
          own: false,
        }),
      ) // the calculation screen takes no share id in the URL
    business.bmSites
      .filter((x) => x.approval === 'Pending')
      .forEach((x) => {
        const m = bmMetaOf(bmLocal, 'siteMeta', x.code)
        out.push({
          key: `bm-${x.code}`,
          kind: 'bmSite',
          title: `${x.atmId} · ${x.mf || x.superMf}`,
          sub: `${x.code} · ${x.businessModel}`,
          by: m.maker,
          at: m.createdAt,
          to: `/finance/business-model/sites/${x.code}`,
          own: isMe(m.maker),
        })
      })
    return out.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
  }, [runs, signals, plans, mappings, accounts, tl, tlMeta, business.bmSites, bmLocal]) // eslint-disable-line react-hooks/exhaustive-deps

  // Net payout counts approved runs only (Approved, Released, Completed): drafts, runs waiting for approval,
  // on-hold and rejected runs are left out. Latest month that has an approved run.
  const figures = useMemo(() => {
    const approved = runs.batches.filter((b) => approvedLike(b.status))
    const latest = approved.reduce((m, b) => (b.month > m ? b.month : m), '')
    const live = approved.filter((b) => b.month === latest)
    const toRelease = runs.batches.filter((b) => b.status === 'Approved')
    return {
      latest,
      net: live.reduce((t, b) => t + runs.netOf(b), 0),
      runs: live.length,
      toRelease: toRelease.length,
      utrPending: signals.utrPending,
    }
  }, [runs, signals])

  const q = values.q.toLowerCase()
  const base = items.filter((i) => !q || `${i.title} ${i.sub} ${i.by}`.toLowerCase().includes(q))
  const rows = base.filter((i) => !values.kind || i.kind === values.kind)
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const kinds = (Object.keys(KIND) as Kind[]).filter((k) => items.some((i) => i.kind === k))
  const pendingRules = pendingRuleCount(rules)
  // Clear resets the search only; the type tab stays.
  const filtered = Boolean(values.q)
  const narrowed = filtered || Boolean(values.kind)
  const clearAll = () => {
    search.reset()
    update({ q: '' })
  }

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <AreaTabs current="/finance/payouts" />
      <LoadNotice state={loadState} />
      <PageHeader
        title="Payouts"
        breadcrumbs={[{ label: 'Account Management', to: '/finance/account-management' }]}
        meta={
          <span className="flex items-center gap-1.5">
            {items.length ? (
              <MetaBadge
                tone="warning"
                title={items.filter((i) => i.own).length ? `${items.filter((i) => i.own).length} raised by you` : 'Across all payout areas'}
              >
                {items.length} waiting
              </MetaBadge>
            ) : null}
            <MetaBadge
              tone="brand"
              to={
                isReportView()
                  ? undefined
                  : figures.latest
                    ? `/finance/payouts/monthly?month=${figures.latest}`
                    : '/finance/payouts/monthly'
              }
              title={`Approved net payout${figures.latest ? ` · ${monthName(figures.latest)}` : ''}: ${figures.runs} approved or released run(s), after approved adjustments. Drafts, pending and on-hold runs not counted.`}
            >
              {inr(figures.net)} approved{figures.latest ? ` · ${monthName(figures.latest)}` : ''}
            </MetaBadge>
            <MetaBadge
              tone={figures.toRelease ? 'warning' : 'neutral'}
              to={isReportView() ? undefined : '/finance/payouts/monthly?status=approved'}
              title="Runs ready to release to the bank"
            >
              {figures.toRelease} to release
            </MetaBadge>
            <MetaBadge
              tone={figures.utrPending ? 'warning' : 'neutral'}
              to={isReportView() ? undefined : '/finance/payouts/monthly?status=released'}
              title="Released lines waiting for a bank UTR"
            >
              {figures.utrPending} UTR pending
            </MetaBadge>
          </span>
        }
        singleLine
        actions={
          <>
            {
              <>
                {isReportView() ? null : (
                  <>
                    <LinkButton to="/finance/payouts/audit" variant="brand-outline" size="sm" icon="history">
                      Audit log
                    </LinkButton>
                  </>
                )}
                {isReportView() ? null : (
                  <>
                    <LinkButton to="/finance/payouts/rules" variant="brand-outline" size="sm" icon="settings">
                      Finance rules
                    </LinkButton>
                  </>
                )}
                {isReportView() ? null : (
                  <LinkButton to="/finance/payouts/analytics" variant="brand-outline" size="sm" icon="chart">
                    Analytics & reconciliation
                  </LinkButton>
                )}
                {isReportView() ? null : (
                  <>
                    <LinkButton to="/finance/payouts/monthly/new?mode=file" size="sm" icon="plus">
                      New payout run
                    </LinkButton>
                  </>
                )}
              </>
            }
          </>
        }
      />

      {pendingRules > 0 && !isReportView() ? (
        <NoteLine
          tone="warning"
          text={`${pendingRules} business rules are waiting for Finance sign-off. Figures that depend on them are provisional.`}
          action={
            <LinkButton icon="settings" to="/finance/payouts/rules" variant="brand-outline" size="sm">
              Review rules
            </LinkButton>
          }
        />
      ) : null}

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <>
          <ListBar
            count={rows.length}
            noun={['item', 'items']}
            view={
              <Select
                className="w-56! shrink-0"
                value={values.kind}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ kind: e.target.value })}
                aria-label="Type"
              >
                <option value="">All waiting ({base.length})</option>
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {KIND[k].label} ({base.filter((i) => i.kind === k).length})
                  </option>
                ))}
              </Select>
            }
            search={{
              value: search.draft,
              onChange: search.onChange,
              placeholder: 'Search reference, name or maker',
              label: 'Search approvals',
            }}
          />
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={loading && !items.length}
            rows={pageRows}
            rowKey={(i: Item) => i.key}
            onRowClick={isReportView() ? undefined : (i: Item) => navigate(i.to)}
            minWidth={960}
            empty={
              <EmptyState
                icon={narrowed ? 'search' : 'checkCircle'}
                title={narrowed ? 'Nothing matches' : 'Nothing is waiting for approval'}
                description={
                  narrowed
                    ? 'Try another search or type.'
                    : 'Payout runs, adjustments, plans, mappings, bank accounts and team leader shares that need a checker appear here.'
                }
                action={
                  filtered ? (
                    <Button icon="refresh" variant="edit-outline" size="sm" onClick={clearAll}>
                      Reset filters
                    </Button>
                  ) : isReportView() ? undefined : (
                    <LinkButton icon="eye" to="/finance/payouts/monthly" variant="brand-outline" size="sm">
                      Open payout runs
                    </LinkButton>
                  )
                }
              />
            }
            columns={[
              { key: 'kind', header: 'Type', cell: (i: Item) => <Badge tone={KIND[i.kind].tone}>{KIND[i.kind].label}</Badge> },
              {
                key: 'what',
                header: 'Waiting for approval',
                cell: (i: Item) => (
                  <span className="block min-w-0">
                    <span className="block max-w-[30rem] truncate font-medium text-ink" title={i.title}>
                      {i.title}
                    </span>
                    <span className="block max-w-[30rem] truncate text-caption text-muted" title={i.sub}>
                      {i.sub}
                    </span>
                  </span>
                ),
              },
              {
                key: 'by',
                header: 'Raised by',
                cell: (i: Item) => (
                  <span className="whitespace-nowrap">
                    {i.by}
                    {i.own ? <span className="ml-1 text-caption text-warning-700">(you, another checker decides)</span> : null}
                  </span>
                ),
              },
              {
                key: 'at',
                header: 'When',
                cell: (i: Item) => <span className="whitespace-nowrap text-muted">{i.at ? dateTime(i.at) : '—'}</span>,
              },
              {
                key: 'amt',
                header: 'Amount',
                align: 'right',
                cell: (i: Item) => <span className="whitespace-nowrap tabular-nums">{i.amount == null ? '—' : inr(i.amount)}</span>,
              },
              ...(isReportView()
                ? []
                : [
                    {
                      key: 'open',
                      header: '',
                      align: 'right',
                      cell: (i: Item) => (
                        <LinkButton icon="eye" to={i.to} size="sm" variant="brand-outline" iconRight="arrowRight">
                          Open
                        </LinkButton>
                      ),
                    },
                  ]),
            ]}
          />
          {rows.length > 0 ? (
            <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
          ) : null}
        </>
      </Card>
    </div>
  )
}
