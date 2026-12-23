import { useMemo, useState } from 'react'
import { get } from '@/lib/api'
import { Link, useNavigate } from 'react-router-dom'
import { del } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { downloadCsv } from '@/lib/export'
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
  LinkButton,
  PageHeader,
  Pagination,
  Segmented,
  Select,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { ColumnsPick, pickColumns, useColumnPick, FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { useApi } from '@/lib/useApi'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { isReportView } from '@/lib/reportView'
import { registerPath } from './data'
import PvcMis from './PvcMis'
import { PERSON_TYPE_LABEL } from './pvc'
import { DeleteDialog, FileButton, StatusPill, ViewOnlyNote, day, enc, istDay, sentence, useLegalAccess, type PvcRec } from './shared'

export const PVC_STATUSES = ['Active', 'Pending', 'Not Generated', 'Signature Pending']
/** Active and Expired records are locked (server: PVC_LOCKED_STATUSES). Changes go through "Request modification". */
export const PVC_LOCKED = ['Active', 'Expired']
export const isPvcLocked = (status?: string) => !!status && PVC_LOCKED.includes(status)
const FILTERS = ['q', 'status', 'site', 'franchise', 'model', 'pvcFrom', 'pvcTo', 'expFrom', 'expTo', 'expiring'] as const

type DirSite = { siteId: string; location?: string; district?: string; state?: string }

/** Police verification certificates register (GET /legal/pvc). `embedded`: shown as the PVC tab of Legal documents
 * (client 13.12.2026), without its own page header. */
export default function PvcList(props: { embedded?: boolean }) {
  return isReportView() ? <PvcMis /> : <PvcRegister {...props} />
}

function PvcRegister({ embedded = false }: { embedded?: boolean }) {
  const pick = useColumnPick('legal-pvc')
  const navigate = useNavigate()
  const toast = useToast()
  const a = useLegalAccess()
  const { values, page, update, clear } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [deleting, setDeleting] = useState<PvcRec | null>(null)
  const list = useApi(() => fetchAll<PvcRec>(registerPath(a.franchisee, 'pvc'), { sort: '-createdAt' }), [a.franchisee])
  const all = list.data ?? []
  // site location for "FR Name & Location" (client 13.12.2026)
  const dir = useApi(
    () =>
      a.franchisee
        ? Promise.resolve([] as DirSite[])
        : get<{ items: DirSite[] }>('/sites/directory')
            .then((x) => x.items)
            .catch(() => [] as DirSite[]),
    [a.franchisee],
  )
  const loc = useMemo(
    () => new Map((dir.data ?? []).map((x) => [x.siteId, [x.location, x.district].filter(Boolean).join(', ')])),
    [dir.data],
  )
  const today = istDay()
  const in30 = istDay(30)
  const siteIds = useMemo(() => [...new Set(all.map((r) => r.siteId).filter(Boolean))].sort(), [all])
  const franchises = useMemo(() => [...new Set(all.map((r) => r.franchiseName).filter(Boolean))].sort(), [all])
  const models = useMemo(() => [...new Set(all.map((r) => r.model).filter(Boolean))].sort(), [all])
  const rows = useMemo(() => {
    const q = values.q.toLowerCase()
    return all.filter((r) => {
      if (values.status && r.status !== values.status) return false
      if (values.site && r.siteId !== values.site) return false
      if (values.franchise && r.franchiseName !== values.franchise) return false
      if (values.model && r.model !== values.model) return false
      if (values.pvcFrom && (!r.pvcDate || r.pvcDate < values.pvcFrom)) return false
      if (values.pvcTo && (!r.pvcDate || r.pvcDate > values.pvcTo)) return false
      if (values.expFrom && (!r.expiryDate || r.expiryDate < values.expFrom)) return false
      if (values.expTo && (!r.expiryDate || r.expiryDate > values.expTo)) return false
      if (values.expiring === '30' && !(r.expiryDate && r.expiryDate >= today && r.expiryDate <= in30)) return false
      if (values.expiring === 'expired' && !(r.expiryDate && r.expiryDate < today)) return false
      if (q && !`${r.pvcId} ${r.siteId} ${r.atmId} ${r.franchiseName} ${r.mobileNumber}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [all, values, today, in30])
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = FILTERS.some((k) => values[k])
  const expiringSoon = all.filter((r) => r.expiryDate && r.expiryDate >= today && r.expiryDate <= in30).length
  const expiredCount = all.filter((r) => r.expiryDate && r.expiryDate < today).length
  const clearAll = () => {
    search.reset()
    clear()
  }
  const exportCsv = () => {
    downloadCsv(
      'police-verification-certificates',
      [
        'S.N.',
        'Record',
        'Site ID',
        'ATM ID',
        'Franchise name',
        'Mobile number',
        'Model',
        'Email',
        'PVC issued',
        'Expiry date',
        'Status',
        'Remark',
      ],
      rows.map((r, i) => [
        String(i + 1),
        r.pvcId,
        r.siteId,
        r.atmId,
        r.franchiseName,
        r.mobileNumber,
        r.model,
        r.email,
        r.pvcDate,
        r.expiryDate,
        r.status,
        r.remark,
      ]),
    )
    toast.success(`Exported ${rows.length} PVC records`)
  }
  const rec = (r: PvcRec) => `/legal/pvc/${enc(r.pvcId)}${a.report ? '?source=report' : ''}`

  return (
    // 19.12.2026 (design system): crisp page; one-line toolbar (count, status, search, Filters, Export); pinned Actions
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      {embedded ? null : (
        <PageHeader
          title={a.report ? 'PVC status report' : 'Police Verification Report (PVC)'}
          meta={
            list.data ? (
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                {expiringSoon ? <Badge tone="warning">{expiringSoon} expiring in 30 days</Badge> : null}
                {expiredCount ? <Badge tone="danger">{expiredCount} expired</Badge> : null}
              </span>
            ) : null
          }
          singleLine
          actions={
            <>
              {
                <>
                  <Button variant="secondary" size="sm" icon="refresh" onClick={list.reload}>
                    Refresh
                  </Button>
                  {/* 21.12.2026: no tabs here (client 14.12.2026); this opens Compliance, Persons, Reminders, Overrides and Policy */}
                  {a.franchisee || a.report ? null : (
                    <LinkButton to="/legal/pvc/persons" variant="brand-outline" size="sm" icon="shield">
                      Persons & compliance
                    </LinkButton>
                  )}
                  {a.create ? (
                    <LinkButton to="/legal/pvc/new" size="sm" icon="plus">
                      New PVC
                    </LinkButton>
                  ) : null}
                </>
              }
            </>
          }
        />
      )}
      {/* client 14.12.2026: no Compliance / Person register / Reminders / Overrides / Policy tabs, only the main table. */}
      {embedded ? null : <ViewOnlyNote />}
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun={['record', 'records']}
          view={
            <Segmented
              neutral
              label="Status"
              value={values.status || 'all'}
              onChange={(v: string) => update({ status: v === 'all' ? '' : v })}
              options={[
                { value: 'all', label: 'All', count: all.length },
                ...[...PVC_STATUSES, 'Expired'].map((s) => ({
                  value: s,
                  label: sentence(s),
                  count: all.filter((r) => r.status === s).length,
                })),
              ]}
            />
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search site, ATM, franchise, mobile or record',
            label: 'Search PVC records',
          }}
        >
          <FiltersButton
            count={
              [
                values.expiring,
                values.site,
                values.franchise,
                values.model,
                values.pvcFrom,
                values.pvcTo,
                values.expFrom,
                values.expTo,
              ].filter(Boolean).length
            }
            onReset={() => update({ expiring: '', site: '', franchise: '', model: '', pvcFrom: '', pvcTo: '', expFrom: '', expTo: '' })}
          >
            <FilterField label="Expiry">
              <Select
                value={values.expiring}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ expiring: e.target.value })}
                aria-label="Expiry"
              >
                <option value="">Any expiry</option>
                <option value="30">Expiring in 30 days ({expiringSoon})</option>
                <option value="expired">Expired ({expiredCount})</option>
              </Select>
            </FilterField>
            <FilterField label="Site ID">
              <Select
                value={values.site}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ site: e.target.value })}
                aria-label="Site ID"
              >
                <option value="">Site ID: all</option>
                {siteIds.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Franchise Name">
              <Select
                value={values.franchise}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ franchise: e.target.value })}
                aria-label="Franchise Name"
              >
                <option value="">Any franchise</option>
                {franchises.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Model">
              <Select
                value={values.model}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ model: e.target.value })}
                aria-label="Model"
              >
                <option value="">Any model</option>
                {models.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Date">
              <DateFilter
                fields={[
                  { key: 'pvc', label: 'Issued', from: values.pvcFrom, to: values.pvcTo },
                  { key: 'exp', label: 'Expires', from: values.expFrom, to: values.expTo },
                ]}
                onChange={(k, f, t) => update(k === 'pvc' ? { pvcFrom: f, pvcTo: t } : { expFrom: f, expTo: t })}
              />
            </FilterField>
          </FiltersButton>
          <ColumnsPick pick={pick} />
          {a.exportCsv ? (
            <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={list.loading && !list.data}
            rows={pageRows}
            rowKey={(r: PvcRec) => r.pvcId}
            onRowClick={(r: PvcRec) => navigate(rec(r))}
            minWidth={1120}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'shield'}
                title={filtered ? 'No matching PVC records' : 'No PVC records yet'}
                description={
                  filtered
                    ? 'Try another search or filter.'
                    : 'Record each police verification certificate with its issue and expiry dates.'
                }
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" icon="x" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : a.create ? (
                    <LinkButton to="/legal/pvc/new" size="sm" icon="plus">
                      New PVC
                    </LinkButton>
                  ) : null
                }
              />
            }
            columns={pickColumns(pick, [
              // client 13.12.2026 (PVC data table): S.N. | ATM ID & Site ID | FR Name & Location | Type & Model | PVC Issuance date |
              // Expiry Date | Status | PVC (View) | Remark (View) | Action
              {
                key: 'sn',
                header: 'S.N.',
                cell: (r: PvcRec) => <span className="text-muted tabular-nums">{rows.indexOf(r) + 1}</span>,
              },
              {
                key: 'site',
                header: 'ATM ID & Site ID',
                cell: (r: PvcRec) => (
                  <span className="block">
                    <Link to={rec(r)} className="block font-medium whitespace-nowrap text-ink tabular-nums hover:text-brand-700">
                      {r.siteId ? r.atmId || 'ATM pending' : `${r.type ?? 'Person'} · no site`}
                    </Link>
                    <span className="block whitespace-nowrap text-caption text-muted tabular-nums">{r.siteId || r.personId || ''}</span>
                  </span>
                ),
              },
              {
                key: 'fr',
                header: 'FR Name & Location',
                cell: (r: PvcRec) => (
                  <span className="block max-w-[14rem]">
                    <span className="block truncate text-ink" title={r.franchiseName}>
                      {r.franchiseName || '—'}
                    </span>
                    <span className="block truncate text-caption text-muted" title={loc.get(r.siteId)}>
                      {loc.get(r.siteId) || '—'}
                    </span>
                  </span>
                ),
              },
              {
                key: 'tm',
                header: 'Type & Model',
                cell: (r: PvcRec) => (
                  <span className="block whitespace-nowrap">
                    <span className="block text-ink">{r.type ? (PERSON_TYPE_LABEL[r.type] ?? r.type) : '—'}</span>
                    <span className="block text-caption text-muted">{r.model || '—'}</span>
                  </span>
                ),
              },
              {
                key: 'iss',
                header: 'PVC Issuance Date',
                cell: (r: PvcRec) => <span className="whitespace-nowrap">{day(r.pvcDate)}</span>,
              },
              {
                key: 'exp',
                header: 'Expiry Date',
                cell: (r: PvcRec) => {
                  const expired = !!r.expiryDate && r.expiryDate < today
                  const soon = !!r.expiryDate && !expired && r.expiryDate <= in30
                  return (
                    <span
                      className={
                        expired
                          ? 'whitespace-nowrap font-medium text-danger-700'
                          : soon
                            ? 'whitespace-nowrap font-medium text-warning-700'
                            : 'whitespace-nowrap'
                      }
                    >
                      {day(r.expiryDate)}
                      {expired ? ' · expired' : soon ? ' · soon' : ''}
                    </span>
                  )
                },
              },
              {
                key: 'st',
                header: 'Status',
                cell: (r: PvcRec) => (
                  <span className="whitespace-nowrap">
                    <StatusPill status={r.status} />
                  </span>
                ),
              },
              {
                key: 'cert',
                header: 'PVC',
                cell: (r: PvcRec) =>
                  r.status === 'Not Generated' ? (
                    a.edit ? (
                      <LinkButton to={`/legal/pvc/${enc(r.pvcId)}/edit`} size="sm" variant="brand-outline" icon="plus">
                        Generate
                      </LinkButton>
                    ) : (
                      <span className="text-subtle">—</span>
                    )
                  ) : r.fileName ? (
                    <span onClick={(e) => e.stopPropagation()}>
                      <FileButton file={{ fileId: r.fileId, name: r.fileName }} label="View" />
                    </span>
                  ) : (
                    <span className="text-subtle">—</span>
                  ),
              },
              {
                key: 'rm',
                header: 'Remark',
                cell: (r: PvcRec) =>
                  r.remark ? (
                    <Button
                      size="sm"
                      variant="brand-outline"
                      icon="eye"
                      title={r.remark}
                      onClick={(e: React.MouseEvent) => {
                        e.stopPropagation()
                        toast.info('Remark', r.remark)
                      }}
                    >
                      View
                    </Button>
                  ) : (
                    <span className="text-subtle">—</span>
                  ),
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (r: PvcRec) => (
                  <span className="flex gap-1 whitespace-nowrap" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
                    {isPvcLocked(r.status) ? (
                      <Badge title="Approved records are locked. Open the record to request a modification.">Locked</Badge>
                    ) : null}
                    {a.edit && !isPvcLocked(r.status) ? (
                      <LinkButton
                        to={`/legal/pvc/${enc(r.pvcId)}/edit`}
                        size="sm"
                        icon="edit"
                        aria-label={`Edit ${r.pvcId}`}
                        variant="edit-outline"
                      >
                        Edit
                      </LinkButton>
                    ) : null}
                    {a.remove && !isPvcLocked(r.status) ? (
                      <Button
                        size="sm"
                        icon="trash"
                        aria-label={`Delete ${r.pvcId}`}
                        onClick={(e: React.MouseEvent) => {
                          e.stopPropagation()
                          setDeleting(r)
                        }}
                        variant="danger-outline"
                      >
                        Delete
                      </Button>
                    ) : null}
                  </span>
                ),
              },
            ])}
          />
        )}
        {rows.length > 0 ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
      <DeleteDialog
        open={!!deleting}
        what={deleting ? `the PVC record for ${deleting.siteId}` : 'record'}
        onClose={() => setDeleting(null)}
        onDelete={async (reason) => {
          if (!deleting) return
          await del(`/legal/pvc/${enc(deleting.pvcId)}`, { reason })
          list.setData((d) => (d ? d.filter((x) => x.pvcId !== deleting.pvcId) : d))
          setDeleting(null)
          toast.success('PVC record deleted')
        }}
      />
    </div>
  )
}

/**
 * Date-range filter for the register filter rows: one from–to pair. With several date fields a small select picks the
 * field the pair edits; every field keeps its own range in the URL (a dot marks a field with a range set).
 */
export function DateFilter({
  fields,
  onChange,
}: {
  fields: { key: string; label: string; from: string; to: string }[]
  onChange: (key: string, from: string, to: string) => void
}) {
  const [pick, setPick] = useState(() => (fields.find((x) => x.from || x.to) ?? fields[0]).key)
  const f = fields.find((x) => x.key === pick) ?? fields[0]
  return (
    // 19.12.2026: sits inside the Filters panel, so it wraps to the panel width
    <span className="flex flex-wrap items-center gap-1 text-label text-muted">
      {fields.length > 1 ? (
        <Select
          className="w-full"
          value={f.key}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setPick(e.target.value)}
          aria-label="Date to filter by"
          title="Date to filter by"
        >
          {fields.map((x) => (
            <option key={x.key} value={x.key}>
              {x.label}
              {x.from || x.to ? ' •' : ''}
            </option>
          ))}
        </Select>
      ) : null}
      <Input
        type="date"
        className="min-w-0 flex-1"
        value={f.from}
        max={f.to || undefined}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(f.key, e.target.value, f.to)}
        aria-label={`${f.label} from`}
        title={`${f.label} from`}
      />
      –
      <Input
        type="date"
        className="min-w-0 flex-1"
        value={f.to}
        min={f.from || undefined}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(f.key, f.from, e.target.value)}
        aria-label={`${f.label} to`}
        title={`${f.label} to`}
      />
    </span>
  )
}
