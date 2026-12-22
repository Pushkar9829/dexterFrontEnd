// /finance/payouts/plans: payout plans (latest version per code). Same data and actions as the current Plan list:
// search, vertical and status filters, CSV download, view, edit (new version for active plans), delete a draft.
// Create plan opens the v2 plan wizard (PlanWizard.tsx); site-wise mapping opens PlanMapping.tsx.
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { downloadCsv } from '@/lib/export'
import { planMappingStore, usePlans, VERTICALS, type PayoutPlan } from '@/data/payout'
import { activeVersionOf, latestByCode, PLAN_STATUSES, planKey, planTotal, versionsOf, type PlanX } from './plans/model'
import { toast } from '@/lib/toast'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  LinkButton,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { planActionOn } from './actions'
import { usePendingReactivations } from './pendingReactivation'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { AreaTabs, PayoutDataNotice, Status, inr, labelOf, useFirstLoad, type SelectEvent } from './shared'
import { todayIso } from '@/lib/format'

const FILTERS = ['q', 'status', 'vertical'] as const

export default function Plans() {
  useRole()
  const navigate = useNavigate()
  const plans = usePlans()
  const mappings = planMappingStore.use()
  const pendingRx = usePendingReactivations(plans)
  const loading = useFirstLoad()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [toDelete, setToDelete] = useState<PayoutPlan | null>(null)
  const [deleting, setDeleting] = useState(false)

  const latest = useMemo(() => latestByCode(plans).sort((a, b) => b.code.localeCompare(a.code)), [plans])
  const base = useMemo(() => {
    const k = values.q.toLowerCase()
    return latest.filter(
      (p) => (!values.vertical || p.vertical === values.vertical) && (!k || `${p.name} ${p.code}`.toLowerCase().includes(k)),
    )
  }, [latest, values.q, values.vertical])
  const rows = base.filter((p) => !values.status || p.status === values.status)
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  // Clear resets search and vertical only; the status tab stays.
  const filtered = Boolean(values.q || values.vertical)
  const narrowed = filtered || Boolean(values.status)
  const activeVersions = plans.filter((p) => p.status === 'Active').length
  const pendingMaps = mappings.filter((m) => m.status === 'Pending Approval').length

  const exportCsv = () => {
    if (!rows.length) return toast('No plans to export', 'info')
    downloadCsv(
      `plan-list-${todayIso()}`,
      [
        'S.N.',
        'Plan Name',
        'Plan Code',
        'Version',
        'Business Vertical',
        'Site Category',
        'Plan Type',
        'Model Type',
        'Total Investment (INR)',
        'Status',
      ],
      rows.map((p, i) => [
        String(i + 1),
        p.name,
        p.code,
        `v${p.version}`,
        p.vertical,
        p.siteCategory,
        p.planType,
        p.modelType,
        (planTotal(p) / 100).toFixed(2),
        p.status,
      ]),
    )
    toast(`${rows.length} plan(s) exported`)
  }
  const editTitle = (p: PayoutPlan) =>
    p.status === 'Pending Approval'
      ? 'Waiting for approval. The checker must reject it before it can be edited.'
      : p.status === 'Draft'
        ? 'Edit draft'
        : `Editing creates version ${Math.max(...versionsOf(plans, p.code).map((x) => x.version)) + 1}; v${p.version} is kept`
  const clearAll = () => {
    search.reset()
    update({ q: '', vertical: '' })
  }

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <AreaTabs current="/finance/payouts/plans" />
      <PayoutDataNotice />
      <PageHeader
        title="Payout plans"
        meta={
          <>
            <Badge>{latest.length} plans</Badge>
            <Badge tone="success">{activeVersions} active versions</Badge>
          </>
        }
        singleLine
        actions={
          <>
            <LinkButton to="/finance/plan-mapping" variant="brand-outline" size="sm" icon="mapPin">
              Site-wise mapping{pendingMaps ? ` · ${pendingMaps} waiting` : ''}
            </LinkButton>
            <LinkButton to="/finance/payouts/plans/new" size="sm" icon="plus">
              Create plan
            </LinkButton>
          </>
        }
      />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD} [&_.scrollbar-thin]:no-hscrollbar`}>
        <ListBar
          count={rows.length}
          of={base.length}
          noun={['plan', 'plans']}
          view={
            <Select
              className="w-44 shrink-0"
              value={values.status}
              onChange={(e: SelectEvent) => update({ status: e.target.value })}
              aria-label="Status"
            >
              <option value="">All statuses ({base.length})</option>
              {PLAN_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {labelOf(s)} ({base.filter((p) => p.status === s).length})
                </option>
              ))}
            </Select>
          }
          search={{ value: search.draft, onChange: search.onChange, placeholder: 'Search plan name or code', label: 'Search plans' }}
        >
          <FiltersButton count={values.vertical ? 1 : 0} onReset={() => update({ vertical: '' })}>
            <FilterField label="Business vertical">
              <Select
                value={values.vertical}
                onChange={(e: SelectEvent) => update({ vertical: e.target.value })}
                aria-label="Business vertical"
              >
                <option value="">All verticals</option>
                {VERTICALS.map((v) => (
                  <option key={v} value={v}>
                    {v === 'Business Model' ? 'Business model' : 'Franchise model'}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          {filtered ? (
            <Button className="shrink-0" variant="edit-outline" size="sm" icon="refresh" onClick={clearAll}>
              Reset
            </Button>
          ) : null}
          <Button className="shrink-0" variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
            Export CSV
          </Button>
        </ListBar>

        <DataTable
          numberFrom={(page - 1) * limit}
          loading={loading && !plans.length}
          rows={pageRows}
          rowKey={(p: PayoutPlan) => planKey(p)}
          onRowClick={(p: PayoutPlan) => navigate(`/finance/payouts/plans/${p.code}?v=${p.version}`)}
          minWidth={1120}
          empty={
            <EmptyState
              icon={narrowed ? 'search' : 'layers'}
              title={narrowed ? 'No plans match' : 'No payout plans yet'}
              description={
                narrowed
                  ? 'Try another search, status or vertical.'
                  : 'Create a plan with its transaction slabs, incentives and rental / MG rules.'
              }
              action={
                filtered ? (
                  <Button icon="refresh" variant="edit-outline" size="sm" onClick={clearAll}>
                    Reset filters
                  </Button>
                ) : narrowed ? null : (
                  <LinkButton to="/finance/payouts/plans/new" size="sm" icon="plus">
                    Create plan
                  </LinkButton>
                )
              }
            />
          }
          columns={[
            {
              key: 'name',
              header: 'Plan',
              cell: (p: PayoutPlan) => (
                <span className="block max-w-72">
                  <span className="block truncate font-medium text-ink" title={p.name}>
                    {p.name || <span className="text-muted">Untitled draft</span>}
                  </span>
                  <span className="block text-caption whitespace-nowrap text-muted tabular-nums">
                    {p.code} · v{p.version}
                  </span>
                </span>
              ),
            },
            {
              key: 'vert',
              header: 'Vertical',
              cell: (p: PayoutPlan) => (
                <span className="whitespace-nowrap">{p.vertical === 'Business Model' ? 'Business model' : 'Franchise model'}</span>
              ),
            },
            { key: 'cat', header: 'Site category', cell: (p: PayoutPlan) => p.siteCategory || '—' },
            { key: 'type', header: 'Plan type', cell: (p: PayoutPlan) => <span className="whitespace-nowrap">{p.planType}</span> },
            { key: 'model', header: 'Model', cell: (p: PayoutPlan) => p.modelType },
            {
              key: 'inv',
              header: 'Total investment',
              align: 'right',
              cell: (p: PayoutPlan) => <span className="whitespace-nowrap tabular-nums">{inr(planTotal(p))}</span>,
            },
            {
              key: 'status',
              header: 'Status',
              cell: (p: PayoutPlan) => {
                const active = p.status !== 'Active' ? activeVersionOf(plans, p.code) : undefined
                const rx = pendingRx.get(p.code)
                return (
                  <span className="flex flex-col items-start gap-0.5">
                    <Status value={p.status} />
                    {active ? <span className="text-caption text-success-700">v{active.version} active</span> : null}
                    {rx ? (
                      <Badge
                        tone="warning"
                        title={`v${rx.version} · requested by ${rx.requestedByName}: ${rx.reason}. Waiting for a different approver; another request is not allowed.`}
                      >
                        Re-activation pending{rx.version !== p.version ? ` · v${rx.version}` : ''}
                      </Badge>
                    ) : null}
                  </span>
                )
              },
            },
            {
              key: 'act',
              header: 'Actions',
              ...PIN_ACTIONS,
              cell: (p: PayoutPlan) => (
                <span className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                  <Button
                    size="sm"
                    variant="brand-outline"
                    icon="eye"
                    onClick={() => navigate(`/finance/payouts/plans/${p.code}?v=${p.version}`)}
                    aria-label={`Open ${p.code}`}
                  >
                    Open
                  </Button>
                  <Button
                    size="sm"
                    variant="edit-outline"
                    icon="edit"
                    disabled={p.status === 'Pending Approval'}
                    onClick={() => navigate(`/finance/payouts/plans/${p.code}/edit`)}
                    aria-label={`Edit ${p.code}`}
                    title={editTitle(p)}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="danger-outline"
                    icon="trash"
                    disabled={p.status !== 'Draft'}
                    onClick={() => setToDelete(p)}
                    aria-label={`Delete ${p.code}`}
                    title={p.status === 'Draft' ? 'Delete draft' : 'Only draft plans can be deleted'}
                  >
                    Delete
                  </Button>
                </span>
              ),
            },
          ]}
        />
        {rows.length > 0 ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>

      <ConfirmDialog
        open={!!toDelete}
        title="Delete draft plan?"
        description={toDelete ? `${toDelete.code} v${toDelete.version} · ${toDelete.name || 'Untitled draft'}` : undefined}
        confirmLabel="Delete draft"
        busy={deleting}
        onClose={() => setToDelete(null)}
        onConfirm={async () => {
          if (!toDelete || deleting) return
          // waits for the server: the toast only when the draft is really gone, the server's message otherwise
          setDeleting(true)
          const r = await planActionOn(toDelete as PlanX, 'delete')
          setDeleting(false)
          if (!r.ok) return toast(r.error, 'error')
          toast(`Draft ${toDelete.code} v${toDelete.version} deleted`)
          setToDelete(null)
        }}
      >
        {toDelete ? (
          <p>
            Only this draft version is removed.{toDelete.version > 1 ? ` Earlier versions of ${toDelete.code} stay on record.` : ''} This
            cannot be undone.
          </p>
        ) : null}
      </ConfirmDialog>
    </div>
  )
}
