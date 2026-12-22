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
  LinkButton,
  PageHeader,
  Pagination,
  Segmented,
  Select,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { ColumnsPick, pickColumns, useColumnPick, FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { useMasterOptions } from '@/lib/masters'
import { useApi } from '@/lib/useApi'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { DateFilter } from './PvcList'
import { registerPath } from './data'
import { DeleteDialog, StatusPill, ViewOnlyNote, day, enc, useLegalAccess, type ChequeRec } from './shared'

/** List filter: every stored type. New records use CHEQUE_NEW_TYPES (client 13.12.2026). */
/** Fallbacks of the admin-editable masters 'chequePartyTypes' / 'chequeDispatchTo' (mock mode / offline). */
export const CHEQUE_TYPES = ['FR', 'SMF', 'MF', 'Employee', 'Vendor', 'Party Vendor']
export const CHEQUE_NEW_TYPES = ['FR', 'SMF', 'MF', 'Employee', 'Vendor']
export const CHEQUE_DISPATCH_TO = ['Hitachi', 'BOI', 'BOB']
export const CHEQUE_ACK = ['Acknowledged', 'Pending', 'Received', 'Rejected']
export const CHEQUE_BASE = '/legal/cheques'
const FILTERS = ['q', 'ack', 'type', 'franchise', 'bank', 'frFrom', 'frTo', 'bankFrom', 'bankTo'] as const

/** Cheques report (FM checks): cheque collections per site (GET /legal/cheques). */
type DirSite = { siteId: string; location?: string; district?: string; state?: string }

export default function ChequeList() {
  const pick = useColumnPick('legal-cheques')
  const navigate = useNavigate()
  const toast = useToast()
  const a = useLegalAccess()
  const { values, page, update } = useUrlFilters(FILTERS)
  const typeOptions = useMasterOptions('chequePartyTypes', { current: values.type || undefined, fallback: CHEQUE_TYPES }).options
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [deleting, setDeleting] = useState<ChequeRec | null>(null)
  const list = useApi(() => fetchAll<ChequeRec>(registerPath(a.franchisee, 'cheques'), { sort: '-createdAt' }), [a.franchisee])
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
    () => new Map((dir.data ?? []).map((x) => [x.siteId, [x.location, x.district, x.state].filter(Boolean).join(', ')])),
    [dir.data],
  )
  const franchises = useMemo(() => [...new Set(all.map((r) => r.franchiseeName).filter(Boolean))].sort(), [all])
  const banks = useMemo(() => [...new Set(all.map((r) => r.frBankName).filter(Boolean))].sort(), [all])
  const rows = useMemo(() => {
    const q = values.q.toLowerCase()
    return all.filter((r) => {
      if (values.ack && r.acknowledgement !== values.ack) return false
      if (values.type && r.type !== values.type) return false
      if (values.franchise && r.franchiseeName !== values.franchise) return false
      if (values.bank && r.frBankName !== values.bank) return false
      if (values.frFrom && (!r.frPodDate || r.frPodDate < values.frFrom)) return false
      if (values.frTo && (!r.frPodDate || r.frPodDate > values.frTo)) return false
      if (values.bankFrom && (!r.bankPodDate || r.bankPodDate < values.bankFrom)) return false
      if (values.bankTo && (!r.bankPodDate || r.bankPodDate > values.bankTo)) return false
      if (
        q &&
        !`${r.chequeId} ${r.siteId} ${r.atmId} ${r.franchiseeName} ${r.mobileNumber} ${r.hitachiChequeNumber} ${r.dexterChequeNumber} ${r.frPod} ${r.podToBank} ${r.chequeEntries.map((c) => c.chequeNumber).join(' ')}`
          .toLowerCase()
          .includes(q)
      )
        return false
      return true
    })
  }, [all, values])
  const count = (ack: string) => all.filter((r) => r.acknowledgement === ack).length
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = FILTERS.some((k) => k !== 'ack' && values[k])
  // One update (react-router 7: two setSearchParams calls in one tick overwrite each other): empty the filters, keep the tab.
  const clearAll = () => {
    search.reset()
    update(Object.fromEntries(FILTERS.map((k) => [k, k === 'ack' ? values.ack : ''])))
  }
  const rec = (r: ChequeRec) => `${CHEQUE_BASE}/${enc(r.chequeId)}${a.report ? '?source=report' : ''}`
  const exportCsv = () => {
    downloadCsv(
      'cheques-data-records',
      [
        'S.N.',
        'Record',
        'Site ID',
        'ATM ID',
        'FR name',
        'Mobile number',
        'Model',
        'Type',
        'FR bank name',
        'FR POD',
        'FR POD date',
        'Hitachi cheque number',
        'Dexter cheque number',
        'POD to bank',
        'Bank POD date',
        'Acknowledgement',
        'Cheques',
        'Remark',
      ],
      rows.map((r, i) => [
        String(i + 1),
        r.chequeId,
        r.siteId,
        r.atmId,
        r.franchiseeName,
        r.mobileNumber,
        r.model,
        r.type,
        r.frBankName,
        r.frPod,
        r.frPodDate,
        r.hitachiChequeNumber,
        r.dexterChequeNumber,
        r.podToBank,
        r.bankPodDate,
        r.acknowledgement,
        String(r.chequeEntries.length),
        r.remark,
      ]),
    )
    toast.success(`Exported ${rows.length} cheque records`)
  }

  return (
    // 19.12.2026 (design system): crisp page; one-line toolbar (count, status, search, Filters, Export); pinned Actions
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title={a.report ? 'FM cheques report' : 'Cheques (FM checks)'}
        meta={
          list.data ? (
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              {count('Pending') ? <Badge tone="warning">{count('Pending')} pending</Badge> : null}
              {count('Rejected') ? <Badge tone="danger">{count('Rejected')} rejected</Badge> : null}
            </span>
          ) : null
        }
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={list.reload}>
              Refresh
            </Button>
            {a.create ? (
              <LinkButton to={`${CHEQUE_BASE}/new`} size="sm" icon="plus">
                New cheque record
              </LinkButton>
            ) : null}
          </>
        }
      />
      <ViewOnlyNote />
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun={['record', 'records']}
          view={
            <Segmented
              neutral
              label="Acknowledgement"
              value={values.ack || 'all'}
              onChange={(v: string) => update({ ack: v === 'all' ? '' : v })}
              options={[
                { value: 'all', label: 'All', count: all.length },
                ...CHEQUE_ACK.map((s) => ({ value: s, label: s, count: count(s) })),
              ]}
            />
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search site, ATM, franchise, cheque or POD number',
            label: 'Search cheque records',
          }}
        >
          <FiltersButton
            count={
              [values.type, values.franchise, values.bank, values.frFrom, values.frTo, values.bankFrom, values.bankTo].filter(Boolean)
                .length
            }
            onReset={() => update({ type: '', franchise: '', bank: '', frFrom: '', frTo: '', bankFrom: '', bankTo: '' })}
          >
            <FilterField label="Collection type">
              <Select
                value={values.type}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ type: e.target.value })}
                aria-label="Collection type"
              >
                <option value="">Any type</option>
                {typeOptions.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Franchise">
              <Select
                value={values.franchise}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ franchise: e.target.value })}
                aria-label="Franchise"
              >
                <option value="">Any franchise</option>
                {franchises.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="FR bank">
              <Select
                value={values.bank}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ bank: e.target.value })}
                aria-label="FR bank"
              >
                <option value="">Any FR bank</option>
                {banks.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Date">
              <DateFilter
                fields={[
                  { key: 'fr', label: 'FR POD', from: values.frFrom, to: values.frTo },
                  { key: 'bank', label: 'Bank POD', from: values.bankFrom, to: values.bankTo },
                ]}
                onChange={(k, f, t) => update(k === 'fr' ? { frFrom: f, frTo: t } : { bankFrom: f, bankTo: t })}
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
            rowKey={(r: ChequeRec) => r.chequeId}
            onRowClick={(r: ChequeRec) => navigate(rec(r))}
            minWidth={1280}
            empty={
              <EmptyState
                icon={filtered || values.ack ? 'search' : 'banknote'}
                title={filtered || values.ack ? 'No matching cheque records' : 'No cheque records yet'}
                description={filtered ? 'Try another search or filter.' : 'Record each cheque collection with its POD details and scans.'}
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" icon="x" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : a.create ? (
                    <LinkButton to={`${CHEQUE_BASE}/new`} size="sm" icon="plus">
                      New cheque record
                    </LinkButton>
                  ) : null
                }
              />
            }
            columns={pickColumns(pick, [
              // client 13.12.2026 (cheques data table): S.N. | Site ID & ATM ID | FR Name & Location | Mobile Number | Type & Model |
              // FR POD | POD Date | POD to WLAO | WLAO POD Date | Acknowledgement | Remark | Action
              { key: 'sn', header: 'S.N.', cell: (r: ChequeRec) => <span className="text-muted tabular-nums">{rows.indexOf(r) + 1}</span> },
              {
                key: 'site',
                header: 'Site ID & ATM ID',
                cell: (r: ChequeRec) => (
                  <span className="block">
                    <Link to={rec(r)} className="block font-medium whitespace-nowrap text-ink tabular-nums hover:text-brand-700">
                      {r.siteId}
                    </Link>
                    <span className="block whitespace-nowrap text-caption text-muted tabular-nums">{r.atmId || 'ATM pending'}</span>
                  </span>
                ),
              },
              {
                key: 'fr',
                header: 'FR Name & Location',
                cell: (r: ChequeRec) => (
                  <span className="block max-w-[13rem]">
                    <span className="block truncate text-ink" title={r.franchiseeName}>
                      {r.franchiseeName || '—'}
                    </span>
                    <span className="block truncate text-caption text-muted" title={loc.get(r.siteId)}>
                      {loc.get(r.siteId) || '—'}
                    </span>
                  </span>
                ),
              },
              {
                key: 'mob',
                header: 'Mobile Number',
                cell: (r: ChequeRec) => <span className="whitespace-nowrap tabular-nums">{r.mobileNumber || '—'}</span>,
              },
              {
                key: 'type',
                header: 'Type & Model',
                cell: (r: ChequeRec) => (
                  <span className="block whitespace-nowrap">
                    {r.type ? <Badge tone="indigo">{r.type}</Badge> : <span className="text-subtle">—</span>}
                    <span className="mt-0.5 block text-caption text-muted">{r.model || '—'}</span>
                  </span>
                ),
              },
              {
                key: 'frpod',
                header: 'FR POD',
                cell: (r: ChequeRec) => <span className="whitespace-nowrap text-xs tabular-nums">{r.frPod || '—'}</span>,
              },
              { key: 'frpodd', header: 'POD Date', cell: (r: ChequeRec) => <span className="whitespace-nowrap">{day(r.frPodDate)}</span> },
              {
                key: 'bpod',
                header: 'POD to WLAO',
                cell: (r: ChequeRec) => <span className="whitespace-nowrap text-xs tabular-nums">{r.podToBank || '—'}</span>,
              },
              {
                key: 'bpodd',
                header: 'WLAO POD Date',
                cell: (r: ChequeRec) => <span className="whitespace-nowrap">{day(r.bankPodDate)}</span>,
              },
              {
                key: 'ack',
                header: 'Acknowledgement',
                cell: (r: ChequeRec) => (
                  <span className="whitespace-nowrap">
                    <StatusPill status={r.acknowledgement} />
                  </span>
                ),
              },
              {
                key: 'rm',
                header: 'Remark',
                cell: (r: ChequeRec) => (
                  <span className="block max-w-[10rem] truncate text-muted" title={r.remark}>
                    {r.remark || '—'}
                  </span>
                ),
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (r: ChequeRec) => (
                  <span className="flex gap-1 whitespace-nowrap" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
                    {a.edit ? (
                      <LinkButton
                        to={`${CHEQUE_BASE}/${enc(r.chequeId)}/edit`}
                        size="sm"
                        icon="edit"
                        aria-label={`Edit ${r.chequeId}`}
                        variant="edit-outline"
                      >
                        Edit
                      </LinkButton>
                    ) : null}
                    {a.remove ? (
                      <Button
                        size="sm"
                        icon="trash"
                        aria-label={`Delete ${r.chequeId}`}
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
        what={deleting ? `the cheque record for ${deleting.siteId}` : 'record'}
        onClose={() => setDeleting(null)}
        onDelete={async (reason) => {
          if (!deleting) return
          await del(`/legal/cheques/${enc(deleting.chequeId)}`, { reason })
          list.setData((d) => (d ? d.filter((x) => x.chequeId !== deleting.chequeId) : d))
          setDeleting(null)
          toast.success('Cheque record deleted')
        }}
      />
    </div>
  )
}
