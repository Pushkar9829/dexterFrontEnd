// Client 14.12.2026: Sumit's EOD "Consolidated Report / Overview" (frontend-main pages/operations/EodOverview.tsx):
// Filter card, Daily CBR EOD Upload Tracker (site × day) and CBR Last Counter Cleared Status.
// Sumit's page reads a browser demo store; here a day counts as uploaded when the EOD is in the history ledger
// (CRM EOD after cash acknowledgement, or an NCR / Perto mark) or a CRM EOD request exists for that day.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSites } from '@/data/network'
import { crmEodSites, dispenserEodSites, eodLoader, useEod } from '@/data/eodStore'
import { counterStore } from '@/data/cbr'
import { downloadCsv } from '@/lib/export'
import { CRISP_CARD, CRISP_SCOPE, PIN_ACTIONS, Badge, Button, Card, CardHeader, DataTable, EmptyState, Field, Input, LinkButton, PageHeader, Pagination, Select } from '~/ds/ui'
import { usePageSize } from '~/lib/listState'
import { NoAccess, day, onSelect, todayIso, when } from '../shared'
import { NcrMarkModal, useEodRights } from './common'

type Row = { id: string; date: string; atmId: string; siteId: string; location: string; crm: boolean; uploaded: boolean; file: string; on: string; by: string; ref?: string }
const EMPTY = { atmId: '', siteId: '', location: '', date: '', status: '', by: '', from: '', to: '' }
const lastDays = (n: number) => {
  const t = new Date(`${todayIso()}T00:00:00Z`).getTime()
  return Array.from({ length: n }, (_, i) => new Date(t - i * 86400_000).toISOString().slice(0, 10))
}

export default function EodOverview() {
  const { records, history } = useEod()
  const { sites } = useSites()
  const rights = useEodRights()
  const counters = counterStore.use()
  const [draft, setDraft] = useState(EMPTY)
  const [applied, setApplied] = useState(EMPTY)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = usePageSize(20)
  const [mark, setMark] = useState<Row | null>(null)
  const [exportOpen, setExportOpen] = useState(false)

  const eodSites = useMemo(() => [...crmEodSites(sites), ...dispenserEodSites(sites)], [sites])
  const allRows = useMemo<Row[]>(() => {
    const dates = lastDays(7)
    return dates.flatMap((d) =>
      eodSites.map((s) => {
        const crm = s.machineType === 'CRM'
        const h = history.find((x) => x.siteId === s.siteId && x.date === d)
        const rec = crm ? records.find((r) => r.siteId === s.siteId && r.eodDate === d && r.stage !== 'Rejected') : undefined
        const uploaded = !!h || !!rec
        return {
          id: `${s.atmId}|${d}`,
          date: d,
          atmId: s.atmId,
          siteId: s.siteId,
          location: s.location,
          crm,
          uploaded,
          file: rec?.counterSlip.file || (h ? (h.source === 'NCR / Perto EOD mark' ? 'EOD done mark' : '—') : '—'),
          on: h?.at ?? rec?.docket?.at ?? rec?.rule.checkedAt ?? '',
          by: h?.by ?? rec?.docket?.by ?? (rec ? rec.channel : '—'),
          ref: rec?.id ?? (h && h.source !== 'NCR / Perto EOD mark' ? h.refId : undefined),
        }
      }),
    )
  }, [eodSites, history, records])

  const rows = useMemo(() => {
    const f = applied
    const has = (v: string, q: string) => v.toLowerCase().includes(q.trim().toLowerCase())
    return allRows.filter(
      (r) =>
        (!f.atmId || r.atmId === f.atmId) &&
        (!f.siteId || r.siteId === f.siteId) &&
        (!f.location || has(r.location, f.location)) &&
        (!f.date || r.date === f.date) &&
        (!f.by || has(r.by, f.by)) &&
        (f.status !== 'uploaded' || r.uploaded) &&
        (f.status !== 'pending' || !r.uploaded) &&
        (!f.from || r.date >= f.from) &&
        (!f.to || r.date <= f.to),
    )
  }, [allRows, applied])

  if (!rights.view) return <NoAccess what="EOD overview" />
  const atmOptions = [...new Set(eodSites.map((s) => s.atmId))].sort()
  const siteOptions = [...new Set(eodSites.map((s) => s.siteId))].sort()
  const set = (k: keyof typeof EMPTY) => onSelect((v) => setDraft((p) => ({ ...p, [k]: v })))
  const exportCsv = (list: Row[], name: string) => {
    downloadCsv(name, ['S.N.', 'Date', 'ATM ID', 'Site ID', 'Location', 'Status', 'File Name', 'Uploaded On', 'Uploaded By'], list.map((r, i) => [String(i + 1), r.date, r.atmId, r.siteId, r.location, r.uploaded ? 'Uploaded' : 'Pending', r.file, r.on ? when(r.on) : '—', r.by]))
    setExportOpen(false)
  }

  return (
    <div data-crisp-page className={`flex flex-col gap-4 pb-8 ${CRISP_SCOPE}`}>
      <PageHeader
        title="Consolidated Report / Overview"
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'EOD', to: '/operations/eod' }, { label: 'Consolidated Report / Overview' }]}
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => void eodLoader.reload()}>
              Refresh
            </Button>
            <LinkButton to="/cbr/consolidated" variant="secondary" size="sm" iconRight="arrowRight">
              Open CBR Register
            </LinkButton>
          </>
        }
      />
      <p className="-mt-2 text-[13px] text-muted">Daily cash balance report upload status and physical counter clearance tracker across all ATMs.</p>

      <Card className={CRISP_CARD}>
        <CardHeader icon="filter" tone="brand" title="Filter" description="Use below filters to search and view CBR EOD records." />
        <div className="grid gap-3 p-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          <Field label="ATM ID">
            <Select value={draft.atmId} onChange={set('atmId')}>
              <option value="">Select ATM ID</option>
              {atmOptions.map((x) => <option key={x}>{x}</option>)}
            </Select>
          </Field>
          <Field label="Site ID">
            <Select value={draft.siteId} onChange={set('siteId')}>
              <option value="">Select site ID</option>
              {siteOptions.map((x) => <option key={x}>{x}</option>)}
            </Select>
          </Field>
          <Field label="Location">
            <Input value={draft.location} onChange={set('location')} placeholder="Enter location" />
          </Field>
          <Field label="EOD Date">
            <Input type="date" value={draft.date} onChange={set('date')} />
          </Field>
          <Field label="Upload Status">
            <Select value={draft.status} onChange={set('status')}>
              <option value="">Select status</option>
              <option value="uploaded">Uploaded</option>
              <option value="pending">Pending</option>
            </Select>
          </Field>
          <Field label="Uploaded By">
            <Input value={draft.by} onChange={set('by')} placeholder="Enter uploader name" />
          </Field>
          <Field label="Date From">
            <Input type="date" value={draft.from} max={draft.to || undefined} onChange={set('from')} />
          </Field>
          <Field label="Date To">
            <Input type="date" value={draft.to} min={draft.from || undefined} onChange={set('to')} />
          </Field>
        </div>
        <div className="flex items-center justify-end gap-2 px-4 pb-4">
          <Button size="sm" icon="search" onClick={() => (setApplied(draft), setPage(1))}>Search</Button>
          <Button size="sm" variant="secondary" icon="x" onClick={() => (setDraft(EMPTY), setApplied(EMPTY), setPage(1))}>Reset</Button>
          {rights.export ? (
            <span className="relative">
              <Button size="sm" variant="secondary" icon="download" onClick={() => setExportOpen((o) => !o)}>Export CSV</Button>
              {exportOpen ? (
                <span className="absolute right-0 z-30 mt-1 flex w-48 flex-col rounded-lg border border-line bg-surface py-1 shadow-lg">
                  <button type="button" className="px-3 py-1.5 text-left text-[12px] hover:bg-subtle" onClick={() => exportCsv(rows, 'cbr-eod-overview-filtered')}>Export Filtered ({rows.length})</button>
                  <button type="button" className="px-3 py-1.5 text-left text-[12px] hover:bg-subtle" onClick={() => exportCsv(allRows, 'cbr-eod-overview-all')}>Export All ({allRows.length})</button>
                </span>
              ) : null}
            </span>
          ) : null}
        </div>
      </Card>

      <Card className={`overflow-hidden ${CRISP_CARD}`}>
        <CardHeader icon="fileText" tone="brand" title="Daily CBR EOD Upload Tracker" action={<span className="text-[12.5px] text-muted">Total Records: <strong className="text-ink">{rows.length}</strong></span>} />
        <DataTable
          rows={rows.slice((page - 1) * limit, page * limit)}
          rowKey={(r: Row) => r.id}
          minWidth={1200}
          empty={<EmptyState icon="search" title="No matching CBR upload records found." />}
          columns={[
            { key: 'sn', header: 'S.N.', cell: (r: Row) => <span className="text-muted">{rows.indexOf(r) + 1}</span> },
            { key: 'd', header: 'Date', cell: (r: Row) => <span className="whitespace-nowrap">{day(r.date)}</span> },
            { key: 'atm', header: 'ATM ID', cell: (r: Row) => <span className="font-semibold text-ink">{r.atmId}</span> },
            { key: 'site', header: 'Site ID', cell: (r: Row) => r.siteId },
            { key: 'loc', header: 'Location', cell: (r: Row) => r.location || '—' },
            { key: 'st', header: 'Status', cell: (r: Row) => (r.uploaded ? <Badge tone="success">Uploaded</Badge> : <Badge tone="danger">Pending</Badge>) },
            { key: 'f', header: 'Attached File', cell: (r: Row) => <span className="block max-w-[14rem] truncate" title={r.file}>{r.file}</span> },
            { key: 'on', header: 'Uploaded On', cell: (r: Row) => <span className="whitespace-nowrap">{r.on ? when(r.on) : '—'}</span> },
            { key: 'by', header: 'Uploaded By', cell: (r: Row) => r.by },
            {
              key: 'a',
              header: 'Actions',
              ...PIN_ACTIONS,
              cell: (r: Row) =>
                r.uploaded ? (
                  r.ref ? <LinkButton size="sm" variant="secondary" icon="eye" to={`/operations/eod/record/${r.ref}`}>✓ Verified</LinkButton> : <span className="text-[12px] font-semibold text-success-700">✓ Verified</span>
                ) : !rights.create ? (
                  '—'
                ) : r.crm ? (
                  <LinkButton size="sm" variant="secondary" icon="plus" to="/operations/eod/crm/new">Raise EOD</LinkButton>
                ) : (
                  <Button size="sm" onClick={() => setMark(r)}>Mark Uploaded</Button>
                ),
            },
          ]}
        />
        {rows.length > 0 ? <Pagination page={page} limit={limit} total={rows.length} onPage={setPage} onLimit={setLimit} /> : null}
      </Card>

      <Card className={`overflow-hidden ${CRISP_CARD}`}>
        <CardHeader icon="fileText" tone="brand" title="CBR Last Counter Cleared Status" action={<span className="text-[12px] text-muted">Monitoring {counters.length} registered ATMs</span>} />
        <DataTable
          rows={counters}
          rowKey={(c: (typeof counters)[number]) => c.atmId}
          minWidth={900}
          empty={<EmptyState icon="search" title="No counter clears" description="Counter clears recorded from the CBR EOD summary show up here." />}
          columns={[
            { key: 'atm', header: 'ATM ID', cell: (c: (typeof counters)[number]) => <span className="font-semibold text-ink">{c.atmId}</span> },
            { key: 'make', header: 'Make / Machine', cell: (c: (typeof counters)[number]) => c.make },
            { key: 'eod', header: 'EOD Recorded At', cell: (c: (typeof counters)[number]) => c.eodAt.replace('T', ' ') },
            { key: 'clr', header: 'Last Counter Cleared', cell: (c: (typeof counters)[number]) => c.lastClear.replace('T', ' ') },
            { key: 'by', header: 'Cleared By', cell: (c: (typeof counters)[number]) => c.by || '—' },
            { key: 'st', header: 'Status', cell: () => <Badge tone="success">Cleared</Badge> },
          ]}
        />
      </Card>

      <NcrMarkModal open={!!mark} onClose={() => setMark(null)} initialSiteId={mark?.siteId} initialDate={mark?.date} />
    </div>
  )
}
