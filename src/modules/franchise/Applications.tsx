import { apiEnabled } from '@/lib/api'
import { ApplicantLink } from './ApplicantLink'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { applicationLoader, getApplication, setStatus, useApplications } from '@/data/applicationStore'
import type { Application } from '@/data/applications'
import { downloadCsv } from '@/lib/export'
import { ApplicationWizard } from './ApplicationWizard'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { SelectionBar } from '@/ds/selection'
import { fmtDateTime, timeAgo } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { APP_STATUSES, APPLICANT_TYPES, csvDate, useRights, type AppStatus } from './shared'
import ApplicationRecord from './ApplicationRecord'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { isoDay } from '@/lib/format'
import { ViewOnlyNote } from '@/modules/common/ViewOnlyNote'

// Applications: list of franchise applications from the current data layer (GET /onboarding/applications, with the
// wizard's own saves), filters in the URL. A row opens the application record; "New application" opens the wizard.

const FILTERS = ['tab', 'q', 'type', 'from', 'to'] as const
const SLA_MS = 48 * 3600_000
const istDay = (d: string) => isoDay(d)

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
  const [invite, setInvite] = useState(false)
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
  // Header counts from the loaded applications only (the current page showed invented trend lines and percentages).
  const month = istDay(new Date().toISOString()).slice(0, 7)
  const kpis = {
    newThisMonth: apps.filter((a) => istDay(a.submittedAt).slice(0, 7) === month && a.status !== 'Draft').length,
    reviewLate: apps.filter((a) => a.status === 'Under review' && late(a)).length,
    kycLate: apps.filter((a) => a.status === 'KYC pending' && late(a)).length,
    approvedThisMonth: apps.filter((a) => a.status === 'Approved' && istDay(a.updatedAt || a.submittedAt).slice(0, 7) === month).length,
  }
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
      rows.map((a) => [
        a.id,
        a.applicantName,
        a.applicantEmail,
        a.type,
        a.status,
        a.form?.city ?? '',
        a.form?.state ?? '',
        a.submittedAt ? fmtDateTime(a.submittedAt) : '',
      ]),
    )
    toast.success(`Exported ${rows.length} applications`)
  }
  // Bulk decisions (same as the current list): approve applies to applications in KYC pending (the server needs approved KYC),
  // reject to applications under review or in KYC pending, with a mandatory reason.
  const approve = () => {
    const ids = selected.filter((i) => getApplication(i)?.status === 'KYC pending')
    if (!ids.length) return toast.info('Nothing to approve', 'Only applications in KYC pending with approved KYC can be approved.')
    setStatus(ids, 'Approved')
    toast.success(
      `${ids.length} ${ids.length === 1 ? 'application' : 'applications'} sent for approval`,
      'Any without approved KYC are refused by the server.',
    )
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
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Franchise registrations"
        meta={
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            {counts['Under review'] ? (
              <span title={kpis.reviewLate ? `${kpis.reviewLate} waiting more than 48 hours` : 'None waiting more than 48 hours'}>
                <Badge tone="info">{counts['Under review'].toLocaleString('en-IN')} under review</Badge>
              </span>
            ) : null}
            {counts['KYC pending'] ? (
              <span title={kpis.kycLate ? `${kpis.kycLate} waiting more than 48 hours` : 'None waiting more than 48 hours'}>
                <Badge tone="warning">{counts['KYC pending'].toLocaleString('en-IN')} KYC pending</Badge>
              </span>
            ) : null}
            {kpis.approvedThisMonth ? (
              <span title={`${(counts.Approved ?? 0).toLocaleString('en-IN')} approved in all`}>
                <Badge tone="success">{kpis.approvedThisMonth.toLocaleString('en-IN')} approved this month</Badge>
              </span>
            ) : null}
            {overdue ? (
              <Badge tone="danger" title="Review SLA 48 h: under review or KYC pending for longer">
                {overdue} past 48 h SLA
              </Badge>
            ) : null}
          </span>
        }
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => applicationLoader.reload()}>
              Refresh
            </Button>
            {apiEnabled && allow('Create') ? (
              <Button variant="brand-outline" size="sm" icon="send" onClick={() => setInvite(true)}>
                Send form to applicant
              </Button>
            ) : null}
            {allow('Create') ? (
              <Button size="sm" icon="plus" onClick={() => navigate('/franchise/registrations/new')}>
                New application
              </Button>
            ) : null}
          </>
        }
      />
      <ViewOnlyNote module="Onboarding" />
      {invite ? <ApplicantLink onClose={() => setInvite(false)} onDone={() => applicationLoader.reload()} /> : null}
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun={['application', 'applications']}
          view={
            <Select
              className="w-48! shrink-0"
              value={tab === 'all' ? '' : tab}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (update({ tab: e.target.value }), setSelected([]))}
              aria-label="Status"
            >
              <option value="">All statuses ({counts.all.toLocaleString('en-IN')})</option>
              {APP_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s === 'Draft' ? 'Drafts' : s} ({(counts[s] ?? 0).toLocaleString('en-IN')})
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search applicant, email, city or App ID',
            label: 'Search applications',
          }}
        >
          <FiltersButton
            count={[values.type, values.from, values.to].filter(Boolean).length}
            onReset={() => update({ type: '', from: '', to: '' })}
          >
            <FilterField label="Applicant type">
              <Select
                value={values.type}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ type: e.target.value })}
                aria-label="Applicant type"
              >
                <option value="">Any applicant type</option>
                {APPLICANT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Date">
              <span className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted">
                <Input
                  type="date"
                  className="min-w-0 flex-1"
                  value={values.from}
                  max={values.to || undefined}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ from: e.target.value })}
                  aria-label="Submitted from"
                />
                <span className="text-muted">–</span>
                <Input
                  type="date"
                  className="min-w-0 flex-1"
                  value={values.to}
                  min={values.from || undefined}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ to: e.target.value })}
                  aria-label="Submitted to"
                />
              </span>
            </FilterField>
          </FiltersButton>
          {allow('Export') ? (
            <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
              Export CSV
            </Button>
          ) : null}
        </ListBar>

        <SelectionBar count={selected.length} onClear={() => setSelected([])}>
          {allow('Approve') ? (
            <Button size="sm" variant="success-outline" icon="check" onClick={approve}>
              Approve
            </Button>
          ) : null}
          {allow('Reject') ? (
            <Button
              size="sm"
              variant="danger-outline"
              icon="x"
              onClick={() =>
                rejectable.length
                  ? setRejecting(rejectable)
                  : toast.info('Nothing to reject', 'Only applications under review or in KYC pending can be rejected.')
              }
            >
              Reject
            </Button>
          ) : null}
        </SelectionBar>

        {load.error && !apps.length ? (
          <ErrorState message={load.error} onRetry={() => applicationLoader.reload()} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={load.loading && !apps.length}
            rows={pageRows}
            rowKey={(a: Application) => a.id}
            onRowClick={(a: Application) => navigate(`/franchise/registrations/${encodeURIComponent(a.id)}`)}
            minWidth={980}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'userPlus'}
                title={filtered || tab !== 'all' ? 'No applications match' : 'No applications yet'}
                description={
                  filtered
                    ? 'Try another search, date or type.'
                    : tab !== 'all'
                      ? `No application is ${tab === 'Draft' ? 'a draft' : tab.toLowerCase()}.`
                      : 'Start one with “New application”.'
                }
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
                header: (
                  <input
                    type="checkbox"
                    aria-label="Select all on this page"
                    checked={allOnPage}
                    onChange={() =>
                      setSelected((s) =>
                        allOnPage
                          ? s.filter((id) => !pageRows.some((r) => r.id === id))
                          : [...new Set([...s, ...pageRows.map((r) => r.id)])],
                      )
                    }
                  />
                ),
                className: 'w-8',
                cell: (a: Application) => (
                  <input type="checkbox" aria-label={`Select ${a.id}`} checked={selected.includes(a.id)} onChange={() => toggle(a.id)} />
                ),
              },
              {
                key: 'app',
                header: 'Applicant Name',
                cell: (a: Application) => (
                  <span className="block min-w-0">
                    <Link
                      to={`/franchise/registrations/${encodeURIComponent(a.id)}`}
                      className="block max-w-[22rem] truncate font-medium text-ink hover:text-brand-700"
                      title={a.applicantName}
                    >
                      {a.applicantName}
                    </Link>
                    <span
                      className="block max-w-[22rem] truncate text-caption whitespace-nowrap text-muted"
                      title={a.applicantEmail || undefined}
                    >
                      <span className="tabular-nums">{a.id}</span> · {a.applicantEmail}
                    </span>
                  </span>
                ),
              },
              { key: 'type', header: 'Type', cell: (a: Application) => <span className="whitespace-nowrap text-ink-soft">{a.type}</span> },
              {
                key: 'loc',
                header: 'Location',
                cell: (a: Application) => {
                  const loc = [a.form?.city, a.form?.state].filter(Boolean).join(', ')
                  return (
                    <span className="block max-w-[14rem] truncate" title={loc || undefined}>
                      {loc || '—'}
                    </span>
                  )
                },
              },
              {
                key: 'status',
                header: 'Status',
                cell: (a: Application) => (
                  <span className="whitespace-nowrap">
                    <StatusBadge value={a.status} />
                  </span>
                ),
              },
              {
                key: 'sub',
                header: 'Date Submitted',
                cell: (a: Application) => {
                  const late =
                    (a.status === 'Under review' || a.status === 'KYC pending') &&
                    a.submittedAt &&
                    now - new Date(a.submittedAt).getTime() > SLA_MS
                  return (
                    <span className="block whitespace-nowrap">
                      <span className="block">{a.submittedAt ? fmtDateTime(a.submittedAt) : '—'}</span>
                      {late ? (
                        <span className="block text-caption text-danger-700">Waiting {timeAgo(a.submittedAt).replace(' ago', '')}</span>
                      ) : null}
                    </span>
                  )
                },
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (a: Application) => (
                  <span className="flex gap-1 whitespace-nowrap">
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="copy"
                      aria-label={`Copy ${a.id}`}
                      onClick={() => (navigator.clipboard?.writeText(a.id), toast.info(`${a.id} copied`))}
                    >
                      Copy ID
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        )}
        {rows.length > 0 ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>

      {rejecting ? (
        <ReasonDialog
          title={`Reject ${rejecting.length} ${rejecting.length === 1 ? 'application' : 'applications'}`}
          confirmLabel="Reject"
          onClose={() => setRejecting(null)}
          onConfirm={(r) => reject(rejecting, r)}
          tone="danger"
          minLength={3}
          maxLength={300}
          hint="Recorded in the history and the audit trail"
        />
      ) : null}
      {creating ? <ApplicationWizard key="new" app={null} onClose={() => navigate('/franchise/registrations')} /> : null}
    </div>
  )
}
