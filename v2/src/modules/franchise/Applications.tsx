import { useEffect, useMemo, useState } from 'react'
import { PageSwitch, REGISTRATION_PAGES } from '~/shell/PageSwitch'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { applicationLoader, getApplication, setStatus, useApplications } from '@/data/applicationStore'
import type { Application } from '@/data/applications'
import { downloadCsv } from '@/lib/export'
import { ApplicationWizard } from './ApplicationWizard'
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Input, PageHeader, Pagination, SearchInput, Select, StatCard } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { fmtDateTime, timeAgo } from '~/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { APP_STATUSES, APP_TONE, APPLICANT_TYPES, csvDate, ToneBadge, useRights, type AppStatus } from './shared'
import ApplicationRecord from './ApplicationRecord'
import { ReasonModal } from './ReasonModal'
import { ONBOARDING_LINKS, QuickLinks, ViewOnlyNote } from './links'

// Applications: list of franchise applications from the current data layer (GET /onboarding/applications, with the
// wizard's own saves), filters in the URL. A row opens the application record; "New application" opens the wizard.

const FILTERS = ['tab', 'q', 'type', 'from', 'to'] as const
const SLA_MS = 48 * 3600_000
const istDay = (d: string) => (d ? new Date(new Date(d).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10) : '')

/** /onboarding/applications/:appId — "new" opens the form over the list, anything else is the record. */
export function ApplicationRoute() {
  const { appId = '' } = useParams()
  // Keyed on the id: switching records never shows the previous application, its KYC case or open dialogs.
  return appId === 'new' ? <Applications creating /> : <ApplicationRecord key={appId} />
}

export default function Applications({ creating = false }: { creating?: boolean }) {
  const navigate = useNavigate()
  const toast = useToast()
  const apps = useApplications()
  const load = applicationLoader.use()
  const allow = useRights('Onboarding')
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [selected, setSelected] = useState<string[]>([])
  const [rejecting, setRejecting] = useState<string[] | null>(null)
  const tab = (APP_STATUSES as string[]).includes(values.tab) ? (values.tab as AppStatus) : 'all'
  // As the current grid (re-keyed on every filter): the selection is dropped when the tab, search, filters or page change,
  // so a bulk decision never reaches rows that are no longer shown.
  const selKey = [tab, values.q, values.type, values.from, values.to, page, limit].join('|')
  useEffect(() => setSelected([]), [selKey])

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: apps.length }
    apps.forEach((a) => (c[a.status] = (c[a.status] ?? 0) + 1))
    return c
  }, [apps])
  const rows = useMemo(() => {
    const q = values.q.toLowerCase()
    return apps
      .filter((a) => {
        if (tab !== 'all' && a.status !== tab) return false
        if (values.type && a.type !== values.type) return false
        const day = istDay(a.submittedAt)
        if (values.from && day < values.from) return false
        if (values.to && day > values.to) return false
        return !q || `${a.id} ${a.applicantName} ${a.applicantEmail} ${a.form?.city ?? ''}`.toLowerCase().includes(q)
      })
      .sort((a, b) => (b.updatedAt || b.submittedAt).localeCompare(a.updatedAt || a.submittedAt))
  }, [apps, tab, values.type, values.from, values.to, values.q])
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const now = Date.now()
  const late = (a: Application) => !!a.submittedAt && now - new Date(a.submittedAt).getTime() > SLA_MS
  const overdue = apps.filter((a) => (a.status === 'Under review' || a.status === 'KYC pending') && late(a)).length
  // KPI tiles from the loaded applications only (the current page showed invented trend lines and percentages).
  const month = istDay(new Date().toISOString()).slice(0, 7)
  const kpis = {
    newThisMonth: apps.filter((a) => istDay(a.submittedAt).slice(0, 7) === month && a.status !== 'Draft').length,
    reviewLate: apps.filter((a) => a.status === 'Under review' && late(a)).length,
    kycLate: apps.filter((a) => a.status === 'KYC pending' && late(a)).length,
    approvedThisMonth: apps.filter((a) => a.status === 'Approved' && istDay(a.updatedAt || a.submittedAt).slice(0, 7) === month).length,
  }
  const kpiLoading = load.loading && !apps.length
  const filtered = Boolean(values.q || values.type || values.from || values.to)
  const allOnPage = pageRows.length > 0 && pageRows.every((r) => selected.includes(r.id))
  // Clears the filters only; the status tab stays (current "Clear filters" kept the tab). One URL update.
  const clearAll = () => {
    search.reset()
    update({ q: '', type: '', from: '', to: '' })
  }
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  const exportCsv = () => {
    downloadCsv(
      `applications-${csvDate()}`,
      ['App ID', 'Applicant name', 'Email', 'Type', 'Status', 'City', 'State', 'Date submitted (IST)'],
      rows.map((a) => [a.id, a.applicantName, a.applicantEmail, a.type, a.status, a.form?.city ?? '', a.form?.state ?? '', a.submittedAt ? fmtDateTime(a.submittedAt) : '']),
    )
    toast.success(`Exported ${rows.length} applications`)
  }
  // Bulk decisions (same as the current list): approve applies to applications in KYC pending (the server needs approved KYC),
  // reject to applications under review or in KYC pending, with a mandatory reason.
  const approve = () => {
    const ids = selected.filter((i) => getApplication(i)?.status === 'KYC pending')
    if (!ids.length) return toast.info('Nothing to approve', 'Only applications in KYC pending with approved KYC can be approved.')
    setStatus(ids, 'Approved')
    toast.success(`${ids.length} ${ids.length === 1 ? 'application' : 'applications'} sent for approval`, 'Any without approved KYC are refused by the server.')
    setSelected([])
  }
  const reject = (ids: string[], reason: string) => {
    setStatus(ids, 'Rejected', reason)
    toast.success(`${ids.length} ${ids.length === 1 ? 'application' : 'applications'} rejected`)
    setSelected([])
    setRejecting(null)
  }
  const rejectable = selected.filter((i) => ['Under review', 'KYC pending'].includes(getApplication(i)?.status ?? ''))

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Franchise registrations"
        meta={<Badge>{apps.length.toLocaleString('en-IN')}</Badge>}
        singleLine
        actions={
          <>
            <SearchInput className="w-full sm:w-64" value={search.draft} onChange={search.onChange} placeholder="Applicant, email, city or App ID" aria-label="Search applications" />
            {allow('Export') ? (
              <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
                Export CSV
              </Button>
            ) : null}
            {allow('Create') ? (
              <Button size="sm" icon="plus" onClick={() => navigate('/onboarding/applications/new')}>
                New application
              </Button>
            ) : null}
          </>
        }
      />
      <PageSwitch items={REGISTRATION_PAGES} active="/onboarding/applications" />
      <QuickLinks links={ONBOARDING_LINKS.filter((l) => !l.to.startsWith('/onboarding/applications'))} />
      <ViewOnlyNote module="Onboarding" />
      <div className="mb-3 grid shrink-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total applications" value={apps.length.toLocaleString('en-IN')} icon="copy" tone="brand" loading={kpiLoading} hint={`${kpis.newThisMonth} submitted this month`} to="/onboarding/applications" />
        <StatCard label="Under review" value={(counts['Under review'] ?? 0).toLocaleString('en-IN')} icon="listChecks" tone="info" loading={kpiLoading} hint={kpis.reviewLate ? `${kpis.reviewLate} waiting more than 48 hours` : 'None waiting more than 48 hours'} to="/onboarding/applications?tab=Under%20review" />
        <StatCard label="KYC pending" value={(counts['KYC pending'] ?? 0).toLocaleString('en-IN')} icon="shield" tone="warning" loading={kpiLoading} hint={kpis.kycLate ? `${kpis.kycLate} waiting more than 48 hours` : 'None waiting more than 48 hours'} to="/onboarding/applications?tab=KYC%20pending" />
        <StatCard label="Approved this month" value={kpis.approvedThisMonth.toLocaleString('en-IN')} icon="checkCircle" tone="success" loading={kpiLoading} hint={`${(counts.Approved ?? 0).toLocaleString('en-IN')} approved in all`} to="/onboarding/applications?tab=Approved" />
      </div>
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <Tabs
            inline
            value={tab}
            onChange={(v: string) => (update({ tab: v === 'all' ? '' : v }), setSelected([]))}
            tabs={[{ value: 'all', label: 'All', count: counts.all }, ...APP_STATUSES.map((s) => ({ value: s, label: s === 'Draft' ? 'Drafts' : s, count: counts[s] ?? 0 }))]}
          />
          <Select className="w-44" value={tab === 'all' ? '' : tab} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (update({ tab: e.target.value }), setSelected([]))} aria-label="Status">
            <option value="">Any status</option>
            {APP_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Select className="w-48" value={values.type} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ type: e.target.value })} aria-label="Applicant type">
            <option value="">Any applicant type</option>
            {APPLICANT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
          <span className="flex flex-wrap items-center gap-1.5">
            <Input type="date" className="w-36!" value={values.from} max={values.to || undefined} onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ from: e.target.value })} aria-label="Submitted from" />
            <span className="text-muted">–</span>
            <Input type="date" className="w-36!" value={values.to} min={values.from || undefined} onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ to: e.target.value })} aria-label="Submitted to" />
          </span>
          {filtered ? (
            <Button variant="ghost" size="sm" icon="x" onClick={clearAll}>
              Clear
            </Button>
          ) : null}
          {overdue ? (
            <span className="ml-auto text-xs text-muted">
              Review SLA 48 h · <span className="font-medium text-danger-700">{overdue} waiting longer</span>
            </span>
          ) : null}
        </div>

        {selected.length ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-brand-100 bg-brand-50 px-4 py-1.5 text-[13px]">
            <span className="font-medium text-brand-800">{selected.length} selected</span>
            {allow('Approve') ? (
              <Button size="sm" variant="secondary" icon="check" onClick={approve}>
                Approve
              </Button>
            ) : null}
            {allow('Reject') ? (
              <Button size="sm" variant="ghost" onClick={() => (rejectable.length ? setRejecting(rejectable) : toast.info('Nothing to reject', 'Only applications under review or in KYC pending can be rejected.'))}>
                Reject
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" icon="x" onClick={() => setSelected([])}>
              Clear selection
            </Button>
          </div>
        ) : null}

        {load.error && !apps.length ? (
          <ErrorState message={load.error} onRetry={() => applicationLoader.reload()} />
        ) : (
          <DataTable
            loading={load.loading && !apps.length}
            rows={pageRows}
            rowKey={(a: Application) => a.id}
            onRowClick={(a: Application) => navigate(`/onboarding/applications/${encodeURIComponent(a.id)}`)}
            minWidth={980}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'userPlus'}
                title={filtered || tab !== 'all' ? 'No applications match' : 'No applications yet'}
                description={filtered ? 'Try another search, date or type.' : tab !== 'all' ? `No application is ${tab === 'Draft' ? 'a draft' : tab.toLowerCase()}.` : 'Start one with “New application”.'}
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : null
                }
              />
            }
            columns={[
              {
                key: 'sel',
                header: <input type="checkbox" aria-label="Select all on this page" checked={allOnPage} onChange={() => setSelected((s) => (allOnPage ? s.filter((id) => !pageRows.some((r) => r.id === id)) : [...new Set([...s, ...pageRows.map((r) => r.id)])]))} />,
                className: 'w-8',
                cell: (a: Application) => <input type="checkbox" aria-label={`Select ${a.id}`} checked={selected.includes(a.id)} onChange={() => toggle(a.id)} />,
              },
              {
                key: 'app',
                header: 'Applicant',
                cell: (a: Application) => (
                  <span className="block min-w-0">
                    <Link to={`/onboarding/applications/${encodeURIComponent(a.id)}`} className="block max-w-[22rem] truncate font-medium text-ink hover:text-brand-700" title={a.applicantName}>
                      {a.applicantName}
                    </Link>
                    <span className="block text-[11px] text-muted">
                      <span className="tabular-nums">{a.id}</span> · {a.applicantEmail}
                    </span>
                  </span>
                ),
              },
              { key: 'type', header: 'Type', cell: (a: Application) => <span className="text-ink-soft">{a.type}</span> },
              { key: 'loc', header: 'Location', cell: (a: Application) => [a.form?.city, a.form?.state].filter(Boolean).join(', ') || '—' },
              { key: 'status', header: 'Status', cell: (a: Application) => <ToneBadge map={APP_TONE} value={a.status} /> },
              {
                key: 'sub',
                header: 'Submitted',
                cell: (a: Application) => {
                  const late = (a.status === 'Under review' || a.status === 'KYC pending') && a.submittedAt && now - new Date(a.submittedAt).getTime() > SLA_MS
                  return (
                    <span className="block whitespace-nowrap">
                      <span className="block">{a.submittedAt ? fmtDateTime(a.submittedAt) : '—'}</span>
                      {late ? <span className="block text-[11px] text-danger-700">Waiting {timeAgo(a.submittedAt).replace(' ago', '')}</span> : null}
                    </span>
                  )
                },
              },
              {
                key: 'act',
                header: '',
                align: 'right',
                cell: (a: Application) => (
                  <span className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" icon="copy" aria-label={`Copy ${a.id}`} onClick={() => (navigator.clipboard?.writeText(a.id), toast.info(`${a.id} copied`))} />
                    <Button size="sm" variant="secondary" iconRight="arrowRight" onClick={() => navigate(`/onboarding/applications/${encodeURIComponent(a.id)}`)}>
                      {a.status === 'Draft' ? 'Resume' : 'Open'}
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        )}
        {rows.length > 0 ? <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>

      {rejecting ? <ReasonModal title={`Reject ${rejecting.length} ${rejecting.length === 1 ? 'application' : 'applications'}`} confirm="Reject" onClose={() => setRejecting(null)} onConfirm={(r) => reject(rejecting, r)} /> : null}
      {creating ? <ApplicationWizard key="new" app={null} onClose={() => navigate('/onboarding/applications')} /> : null}
    </div>
  )
}
