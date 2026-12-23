// CBR EOD summary (`/operations/cbr-register/eod-summary`): upload status per ATM-day for the last 7 days (an ATM-day counts as
// uploaded once a CBR or cash loading record for that ATM and date is submitted with a document) plus the last
// counter clear per ATM (`/cbr/daily/counters`). Same data as the current page: search, column filters, column
// chooser, CSV export, row click → record (or the datewise register), print, edit mode with open / create links and
// "Record counter clear". Edit is hidden in report mode (`?source=report`).
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { SiteRef, resolveSite } from '@/lib/siteRef'
import { downloadCsv } from '@/lib/export'
import { useReportMode } from '@/lib/useReportMode'
import { isReportView } from '@/lib/reportView'
import EodSummaryMis from './EodSummaryMis'
import { dmy } from '@/data/cbrSites'
import { cbrMaster, counterLoader, counterStore, recordCounterClear, type CashKind, type CashRecord, type CounterClear } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import { apiEnabled } from '@/data/opsApi'
import { formPathOf, isUploaded, isoAddDays } from './cashRows'
import {
  PIN_ACTIONS,
  LinkButton,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { StatusPill, day, onSelect } from '../shared'
import { GridTools, PrintStyle, reportLink, useGrid, type Col } from './gridTools'
import { todayIso } from '@/lib/format'

type UploadRow = { id: string; kind: CashKind; atmId: string; siteId: string; date: string; uploaded: boolean; rec?: CashRecord }
type CounterRow = CounterClear & { siteId: string }

const DAYS = 7
const nowLocal = () => {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
const fmtDT = (iso?: string) => (iso ? `${day(iso.slice(0, 10))} ${iso.slice(11, 16)}` : '')
const recPath = (id: string, isReport?: boolean) => reportLink(`/operations/cbr-overview/daily/${id}`, !!isReport)

export default function EodSummary() {
  return isReportView() ? <EodSummaryMis /> : <EodSummaryPage />
}

function EodSummaryPage() {
  const { isReport } = useReportMode()
  const navigate = useNavigate()
  const toast = useToast()
  const cbr = cbrMaster.store.use()
  const cl = clMaster.store.use()
  const cbrLoad = cbrMaster.loader.use()
  const clLoad = clMaster.loader.use()
  const counters = counterStore.use()
  const ctrLoad = counterLoader.use()
  const [editing, setEditing] = useState(false)
  const [clearing, setClearing] = useState<{ atmId: string; at: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [upPage, setUpPage] = useState(1)
  const [upLimit, setUpLimit] = useState(12)
  const [ctrPage, setCtrPage] = useState(1)

  const { all, endDate, sites } = useMemo(() => {
    const recs = [...cbr, ...cl]
    const end = recs.reduce((m, r) => (r.date > m ? r.date : m), '') || todayIso()
    const dates = Array.from({ length: DAYS }, (_, i) => isoAddDays(end, -i))
    const siteMap = new Map<string, { siteId: string; atmId: string; kind: CashKind }>()
    recs.forEach((r) => {
      if (!siteMap.has(r.siteId)) siteMap.set(r.siteId, { siteId: r.siteId, atmId: r.atmId, kind: r.kind })
    })
    const best = (list: CashRecord[]) => list.find((r) => isUploaded(r)) ?? list.find((r) => r.status !== 'Rejected') ?? list[0]
    const rows: UploadRow[] = dates.flatMap((d) =>
      [...siteMap.values()].map((s) => {
        const rec = best(recs.filter((r) => r.siteId === s.siteId && r.date === d))
        return { id: `${s.atmId}|${d}`, kind: s.kind, atmId: s.atmId, siteId: s.siteId, date: d, uploaded: !!rec && isUploaded(rec), rec }
      }),
    )
    return { all: rows, endDate: end, sites: [...siteMap.values()] }
  }, [cbr, cl])
  const notCount = all.filter((r) => !r.uploaded).length

  const counterRows: CounterRow[] = sites.map((s) => {
    const c = counters.find((x) => x.atmId === s.atmId)
    const site = resolveSite(s.siteId)
    return {
      siteId: s.siteId,
      atmId: s.atmId,
      eodAt: c?.eodAt ?? `${endDate}T21:30`,
      make: c?.make ?? site?.machineType ?? '—',
      lastClear: c?.lastClear ?? '',
      by: c?.by,
    }
  })

  const upCols: Col<UploadRow>[] = useMemo(
    () => [
      { key: 'atmId', label: 'ATM ID', filterable: true, text: (r) => r.atmId, cell: (r) => <SiteRef id={r.atmId} /> },
      { key: 'kind', label: 'Register', filterable: true, text: (r) => (r.kind === 'CBR' ? 'CBR' : 'Cash Loading') },
      { key: 'date', label: 'CBR date', filterable: true, align: 'right', text: (r) => dmy(r.date), cell: (r) => day(r.date) },
      {
        key: 'uploaded',
        label: 'CBR uploaded',
        filterable: true,
        align: 'right',
        text: (r) => (r.uploaded ? 'Uploaded' : 'Not uploaded'),
        cell: (r) => (r.uploaded ? <Badge tone="success">Uploaded</Badge> : <Badge tone="danger">Not uploaded</Badge>),
      },
      {
        key: 'status',
        label: 'Record status',
        filterable: true,
        text: (r) => r.rec?.status ?? '—',
        cell: (r) => (r.rec ? <StatusPill status={r.rec.status} locked={r.rec.locked} /> : <span className="text-muted">No record</span>),
      },
    ],
    [],
  )
  const g = useGrid(all, upCols)
  const upRows = g.rows
  const upPages = Math.max(1, Math.ceil(upRows.length / upLimit))
  const upCur = Math.min(upPage, upPages)

  const exportCsv = () => {
    downloadCsv(
      'cbr-eod-summary',
      [...upCols.map((c) => c.label), ...(editing ? ['Action'] : [])],
      upRows.map((r) => [...upCols.map((c) => c.text(r)), ...(editing ? [''] : [])]),
    )
    toast.success(`Exported ${upRows.length} ATM-days`)
  }

  const openRow = (r: UploadRow) =>
    navigate(
      r.rec
        ? recPath(r.rec.id, isReport)
        : reportLink(`/operations/cbr-overview?kind=${r.kind === 'Cash Loading' ? 'cl' : 'cbr'}&site=${r.siteId}`, false),
    )

  const saveClear = async () => {
    if (!clearing) return
    if (!clearing.atmId || !clearing.at) return toast.info('Select an ATM and the clear date and time')
    if (Date.parse(clearing.at) > Date.now()) return toast.info('Clear date and time cannot be in the future')
    const row = counterRows.find((c) => c.atmId === clearing.atmId)
    const atmId = clearing.atmId
    setBusy(true)
    try {
      await recordCounterClear(atmId, clearing.at, { eodAt: row?.eodAt ?? `${endDate}T21:30`, make: row?.make ?? '—' })
    } catch (e) {
      setBusy(false)
      toast.error(`Counter clear not recorded: ${e instanceof Error ? e.message : 'server error'}`)
      return
    }
    setBusy(false)
    toast.success(`Counter clear recorded for ${atmId}`)
    setClearing(null)
  }
  const prevClear = clearing?.atmId ? counterRows.find((c) => c.atmId === clearing.atmId) : undefined
  const loadError = apiEnabled ? cbrLoad.error || clLoad.error : ''

  return (
    <div data-crisp-page className={`flex flex-col gap-3 pb-8 ${CRISP_SCOPE}`}>
      <PrintStyle />
      <div className="no-print">
        <PageHeader
          info="EOD upload status per ATM from the CBR Master and the Cash Loading Master, plus the last counter clear."
          title="CBR EOD summary"
          breadcrumbs={[
            { label: 'Operations', to: '/operations' },
            { label: 'CBR register', to: reportLink('/operations/cbr-register', isReport) },
          ]}
          meta={
            <>
              <Badge tone={notCount ? 'warning' : 'success'}>{notCount ? `${notCount} awaiting upload` : 'All uploaded'}</Badge>
              {isReport ? <Badge tone="info">View-only report</Badge> : editing ? <Badge tone="warning">Editing</Badge> : null}
            </>
          }
          actions={
            <>
              {editing ? (
                <>
                  <Button variant="secondary" size="sm" icon="refresh" onClick={() => setClearing({ atmId: '', at: nowLocal() })}>
                    Record counter clear
                  </Button>
                  <Button size="sm" icon="check" onClick={() => setEditing(false)}>
                    Done
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="secondary" size="sm" icon="printer" onClick={() => window.print()}>
                    Print report
                  </Button>
                  {!isReport ? (
                    <Button variant="edit-outline" size="sm" icon="edit" onClick={() => setEditing(true)}>
                      Edit
                    </Button>
                  ) : null}
                </>
              )}
            </>
          }
        />
      </div>

      {loadError ? (
        <Alert
          tone="error"
          className="no-print"
          action={
            <Button
              size="sm"
              variant="secondary"
              icon="refresh"
              onClick={() => {
                void cbrMaster.loader.reload()
                void clMaster.loader.reload()
              }}
            >
              Retry
            </Button>
          }
        >
          Could not load from the server: {loadError}
        </Alert>
      ) : null}

      <Card className="overflow-hidden">
        <CardHeader
          title="MONEY SPOT ATM DAILY CBR"
          description={`Upload status per ATM from submitted CBR / cash loading records · last ${DAYS} days to ${day(endDate)}`}
        />
        <ListBar
          className="no-print"
          count={upRows.length}
          noun={['ATM-day', 'ATM-days']}
          search={{
            value: g.q,
            onChange: (v: string) => {
              g.setQ(v)
              setUpPage(1)
            },
            placeholder: 'Search ATM ID',
            label: 'Search',
          }}
        >
          <GridTools cols={upCols} g={g} />
          <Button variant="secondary" size="sm" icon="download" disabled={!upRows.length} onClick={exportCsv}>
            Export CSV
          </Button>
        </ListBar>
        <DataTable
          numberFrom={(upCur - 1) * upLimit}
          loading={apiEnabled && (cbrLoad.loading || clLoad.loading) && !all.length}
          rows={upRows.slice((upCur - 1) * upLimit, upCur * upLimit)}
          rowKey={(r: UploadRow) => r.id}
          minWidth={900}
          onRowClick={editing ? undefined : openRow}
          empty={
            <EmptyState
              icon="inbox"
              title={all.length ? 'No matching ATM-days' : 'No CBR / cash loading records yet'}
              description={all.length ? 'Change the search or column filters.' : undefined}
            />
          }
          columns={[
            ...g.visible.map((c) => ({
              key: c.key,
              header: c.label,
              align: c.align,
              cell: (r: UploadRow) => (c.cell ? c.cell(r) : c.text(r)),
            })),
            ...(editing
              ? [
                  {
                    key: 'action',
                    header: 'Actions',
                    ...PIN_ACTIONS,
                    cell: (r: UploadRow) =>
                      r.rec ? (
                        <LinkButton to={recPath(r.rec.id)} size="sm" variant="brand-outline" icon="eye">
                          Open {r.rec.id}
                        </LinkButton>
                      ) : (
                        <LinkButton to={formPathOf(r.kind)} size="sm" variant="secondary" icon="plus">
                          Create {r.kind === 'CBR' ? 'CBR' : 'cash loading'}
                        </LinkButton>
                      ),
                  },
                ]
              : []),
          ]}
        />
        {upRows.length ? (
          <Pagination
            page={upCur}
            limit={upLimit}
            total={upRows.length}
            onPage={setUpPage}
            onLimit={(n: number) => {
              setUpLimit(n)
              setUpPage(1)
            }}
            limits={[12, 25, 50, 100]}
          />
        ) : null}
      </Card>
      <Card className="overflow-hidden">
        <CardHeader
          title="CBR LAST COUNTER CLEARED"
          description={`Same ATMs · ${counterRows.length} ATMs · flagged when not cleared for over 7 days`}
        />
        {apiEnabled && ctrLoad.error ? (
          <Alert
            tone="error"
            className="m-3"
            action={
              <Button size="sm" variant="secondary" icon="refresh" onClick={() => void counterLoader.reload()}>
                Retry
              </Button>
            }
          >
            Could not load counter clears: {ctrLoad.error}
          </Alert>
        ) : null}
        <DataTable
          numberFrom={(ctrPage - 1) * 12}
          rows={counterRows.slice((ctrPage - 1) * 12, ctrPage * 12)}
          rowKey={(c: CounterRow) => c.atmId}
          minWidth={800}
          empty={<EmptyState icon="inbox" title="No ATMs yet" />}
          columns={[
            { key: 'atmId', header: 'ATM ID', cell: (c: CounterRow) => <SiteRef id={c.atmId} /> },
            { key: 'eodAt', header: 'EOD date and time', align: 'right', cell: (c: CounterRow) => fmtDT(c.eodAt) },
            { key: 'make', header: 'Make', align: 'right', cell: (c: CounterRow) => c.make },
            {
              key: 'lastClear',
              header: 'Last clear date and time',
              align: 'right',
              cell: (c: CounterRow) => {
                if (!c.lastClear) return <span className="text-warning-700">Not recorded</span>
                const days = Math.round((Date.parse(`${endDate}T23:59`) - Date.parse(c.lastClear)) / 86400000)
                return (
                  <span className="inline-flex items-center gap-2">
                    {days > 7 ? <Badge tone="warning">{days} days</Badge> : null}
                    {fmtDT(c.lastClear)}
                  </span>
                )
              },
            },
            ...(editing
              ? [
                  { key: 'by', header: 'Recorded by', cell: (c: CounterRow) => c.by || <span className="text-muted">—</span> },
                  {
                    key: 'action',
                    header: 'Actions',
                    ...PIN_ACTIONS,
                    cell: (c: CounterRow) => (
                      <Button size="sm" variant="secondary" icon="refresh" onClick={() => setClearing({ atmId: c.atmId, at: nowLocal() })}>
                        Record counter clear
                      </Button>
                    ),
                  },
                ]
              : []),
          ]}
        />
        {counterRows.length > 12 ? (
          <Pagination page={ctrPage} limit={12} total={counterRows.length} onPage={setCtrPage} onLimit={() => undefined} limits={[12]} />
        ) : null}
      </Card>

      {clearing ? (
        <Modal
          open
          size="lg"
          title="Record counter clear"
          description="Log when the ATM's cash counters were cleared after EOD."
          onClose={() => setClearing(null)}
          footer={
            <>
              <Button variant="danger-outline" icon="x" onClick={() => setClearing(null)}>
                Cancel
              </Button>
              <Button icon="check" loading={busy} onClick={() => void saveClear()}>
                Record clear
              </Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="ATM ID" required>
              <Select value={clearing.atmId} onChange={onSelect((atmId) => setClearing({ ...clearing, atmId }))}>
                <option value="">Select ATM</option>
                {counterRows.map((c) => (
                  <option key={c.atmId} value={c.atmId}>
                    {c.atmId}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Clear date and time" required>
              <Input
                type="datetime-local"
                max={nowLocal()}
                value={clearing.at}
                onChange={onSelect((at) => setClearing({ ...clearing, at }))}
              />
            </Field>
            {prevClear ? (
              <p className="text-label text-muted sm:col-span-2">
                Previous clear: {fmtDT(prevClear.lastClear) || '—'} · Make {prevClear.make}
              </p>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </div>
  )
}
