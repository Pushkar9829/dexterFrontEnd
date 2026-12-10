import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { del } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { downloadCsv } from '@/lib/export'
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Input, LinkButton, PageHeader, Pagination, SearchInput, Select } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { PageSwitch } from '~/shell/PageSwitch'
import { registerPath } from './data'
import { PVC_PAGES } from './pvc'
import { DeleteDialog, StatusPill, ViewOnlyNote, day, enc, istDay, sentence, useLegalAccess, type PvcRec } from './shared'

export const PVC_STATUSES = ['Active', 'Pending', 'Not Generated', 'Signature Pending']
/** Active and Expired records are locked (server: PVC_LOCKED_STATUSES). Changes go through "Request modification". */
export const PVC_LOCKED = ['Active', 'Expired']
export const isPvcLocked = (status?: string) => !!status && PVC_LOCKED.includes(status)
const FILTERS = ['q', 'status', 'site', 'franchise', 'model', 'pvcFrom', 'pvcTo', 'expFrom', 'expTo', 'expiring'] as const

/** Police verification certificates register (GET /legal/pvc). */
export default function PvcList() {
  const navigate = useNavigate()
  const toast = useToast()
  const a = useLegalAccess()
  const { values, page, update, clear } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [deleting, setDeleting] = useState<PvcRec | null>(null)
  const list = useApi(() => fetchAll<PvcRec>(registerPath(a.franchisee, 'pvc'), { sort: '-createdAt' }), [a.franchisee])
  const all = list.data ?? []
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
      ['S.N.', 'Record', 'Site ID', 'ATM ID', 'Franchise name', 'Mobile number', 'Model', 'Email', 'PVC issued', 'Expiry date', 'Status', 'Remark'],
      rows.map((r, i) => [String(i + 1), r.pvcId, r.siteId, r.atmId, r.franchiseName, r.mobileNumber, r.model, r.email, r.pvcDate, r.expiryDate, r.status, r.remark]),
    )
    toast.success(`Exported ${rows.length} PVC records`)
  }
  const rec = (r: PvcRec) => `/legal/pvc/${enc(r.pvcId)}${a.report ? '?source=report' : ''}`

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        breadcrumbs={[{ label: 'Legal documents', to: a.report ? '/legal?source=report' : '/legal' }]}
        title={a.report ? 'PVC status report' : 'Police verification (PVC)'}
        meta={
          list.data ? (
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <Badge>{rows.length} {rows.length === 1 ? 'record' : 'records'}</Badge>
              {expiringSoon ? <Badge tone="warning">{expiringSoon} expiring in 30 days</Badge> : null}
              {expiredCount ? <Badge tone="danger">{expiredCount} expired</Badge> : null}
            </span>
          ) : null
        }
        singleLine
        actions={
          <>
            {a.exportCsv ? (
              <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
                Export CSV
              </Button>
            ) : null}
            {a.create ? (
              <LinkButton to="/legal/pvc/new" size="sm" icon="plus">
                New PVC
              </LinkButton>
            ) : null}
          </>
        }
      />
      <PageSwitch items={PVC_PAGES} active="/legal/pvc" />
      <ViewOnlyNote />
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2 [&>*]:min-w-[6.5rem] [&>*]:flex-1">
          <Select value={values.status} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ status: e.target.value })} aria-label="Status">
            <option value="">All ({all.length})</option>
            {[...PVC_STATUSES, 'Expired'].map((s) => (
              <option key={s} value={s}>
                {sentence(s)} ({all.filter((r) => r.status === s).length})
              </option>
            ))}
          </Select>
          <SearchInput className="!min-w-44 !flex-[1.6]" value={search.draft} onChange={search.onChange} placeholder="Site, ATM, franchise, mobile or record" aria-label="Search PVC records" />
          <Select value={values.expiring} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ expiring: e.target.value })} aria-label="Expiry">
            <option value="">Any expiry</option>
            <option value="30">Expiring in 30 days ({expiringSoon})</option>
            <option value="expired">Expired ({expiredCount})</option>
          </Select>
          <Select value={values.site} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ site: e.target.value })} aria-label="Site ID">
            <option value="">Site ID: all</option>
            {siteIds.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
          <Select value={values.franchise} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ franchise: e.target.value })} aria-label="Franchise Name">
            <option value="">Any franchise</option>
            {franchises.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </Select>
          <Select value={values.model} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ model: e.target.value })} aria-label="Model">
            <option value="">Any model</option>
            {models.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Select>
          <DateFilter
            fields={[
              { key: 'pvc', label: 'Issued', from: values.pvcFrom, to: values.pvcTo },
              { key: 'exp', label: 'Expires', from: values.expFrom, to: values.expTo },
            ]}
            onChange={(k, f, t) => update(k === 'pvc' ? { pvcFrom: f, pvcTo: t } : { expFrom: f, expTo: t })}
          />
          {filtered ? (
            <Button className="!min-w-0 !flex-none" variant="ghost" size="sm" icon="x" onClick={clearAll}>
              Clear
            </Button>
          ) : null}
        </div>
        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            loading={list.loading && !list.data}
            rows={pageRows}
            rowKey={(r: PvcRec) => r.pvcId}
            onRowClick={(r: PvcRec) => navigate(rec(r))}
            minWidth={1120}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'shield'}
                title={filtered ? 'No matching PVC records' : 'No PVC records yet'}
                description={filtered ? 'Try another search or filter.' : 'Record each police verification certificate with its issue and expiry dates.'}
                action={filtered ? <Button variant="secondary" size="sm" onClick={clearAll}>Clear filters</Button> : a.create ? <LinkButton to="/legal/pvc/new" size="sm" icon="plus">New PVC</LinkButton> : null}
              />
            }
            columns={[
              { key: 'sn', header: 'S.N.', cell: (r: PvcRec) => <span className="text-muted tabular-nums">{rows.indexOf(r) + 1}</span> },
              {
                key: 'site',
                header: 'Site',
                cell: (r: PvcRec) => (
                  <span className="block">
                    <Link to={rec(r)} className="block font-medium text-ink tabular-nums hover:text-brand-700">
                      {r.siteId}
                    </Link>
                    <span className="block whitespace-nowrap text-[11px] text-muted tabular-nums">ATM {r.atmId || 'pending'} · {r.pvcId}</span>
                  </span>
                ),
              },
              {
                key: 'fr',
                header: 'Franchise Name',
                cell: (r: PvcRec) => (
                  <span className="block max-w-[14rem]">
                    <span className="block truncate text-ink" title={r.franchiseName}>{r.franchiseName || '—'}</span>
                    {r.mobileNumber ? <span className="block whitespace-nowrap text-[11px] text-muted tabular-nums">{r.mobileNumber}</span> : null}
                  </span>
                ),
              },
              { key: 'md', header: 'Model', cell: (r: PvcRec) => (r.model ? <span className="whitespace-nowrap">{r.model}</span> : <span className="text-subtle">—</span>) },
              { key: 'iss', header: 'Issued', cell: (r: PvcRec) => <span className="whitespace-nowrap">{day(r.pvcDate)}</span> },
              {
                key: 'exp',
                header: 'Expires',
                cell: (r: PvcRec) => {
                  const expired = !!r.expiryDate && r.expiryDate < today
                  const soon = !!r.expiryDate && !expired && r.expiryDate <= in30
                  return <span className={expired ? 'whitespace-nowrap font-medium text-danger-700' : soon ? 'whitespace-nowrap font-medium text-warning-700' : 'whitespace-nowrap'}>{day(r.expiryDate)}{expired ? ' · expired' : soon ? ' · soon' : ''}</span>
                },
              },
              { key: 'st', header: 'Status', cell: (r: PvcRec) => <span className="whitespace-nowrap"><StatusPill status={r.status} /></span> },
              {
                key: 'cert',
                header: 'Certificate',
                cell: (r: PvcRec) =>
                  r.status === 'Not Generated' ? (
                    a.edit ? (
                      <LinkButton to={`/legal/pvc/${enc(r.pvcId)}/edit`} size="sm" variant="secondary" icon="plus">
                        Generate
                      </LinkButton>
                    ) : (
                      <span className="text-subtle">—</span>
                    )
                  ) : (
                    <span className="block max-w-[10rem] truncate text-xs text-muted" title={r.fileName}>
                      {r.fileName || '—'}
                    </span>
                  ),
              },
              { key: 'rm', header: 'Remark', cell: (r: PvcRec) => <span className="block max-w-[12rem] truncate text-muted" title={r.remark}>{r.remark || '—'}</span> },
              {
                key: 'act',
                header: '',
                align: 'right',
                cell: (r: PvcRec) => (
                  <span className="flex justify-end gap-1 whitespace-nowrap">
                    {isPvcLocked(r.status) ? (
                      <Badge title="Approved records are locked. Open the record to request a modification.">Locked</Badge>
                    ) : null}
                    {a.edit && !isPvcLocked(r.status) ? <LinkButton to={`/legal/pvc/${enc(r.pvcId)}/edit`} size="icon-sm" variant="ghost" icon="edit" aria-label={`Edit ${r.pvcId}`} /> : null}
                    {a.remove && !isPvcLocked(r.status) ? <Button size="icon-sm" variant="ghost" icon="trash" aria-label={`Delete ${r.pvcId}`} onClick={() => setDeleting(r)} /> : null}
                  </span>
                ),
              },
            ]}
          />
        )}
        {rows.length > 0 ? <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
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
export function DateFilter({ fields, onChange }: { fields: { key: string; label: string; from: string; to: string }[]; onChange: (key: string, from: string, to: string) => void }) {
  const [pick, setPick] = useState(() => (fields.find((x) => x.from || x.to) ?? fields[0]).key)
  const f = fields.find((x) => x.key === pick) ?? fields[0]
  return (
    <span className="!min-w-0 !flex-none flex items-center gap-1 text-[12px] text-muted">
      {fields.length > 1 ? (
        <Select className="w-[6.5rem] shrink-0" value={f.key} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setPick(e.target.value)} aria-label="Date to filter by" title="Date to filter by">
          {fields.map((x) => (
            <option key={x.key} value={x.key}>
              {x.label}
              {x.from || x.to ? ' •' : ''}
            </option>
          ))}
        </Select>
      ) : null}
      <Input type="date" className="w-[8.5rem]!" value={f.from} max={f.to || undefined} onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(f.key, e.target.value, f.to)} aria-label={`${f.label} from`} title={`${f.label} from`} />
      –
      <Input type="date" className="w-[8.5rem]!" value={f.to} min={f.from || undefined} onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(f.key, f.from, e.target.value)} aria-label={`${f.label} to`} title={`${f.label} to`} />
    </span>
  )
}
