// Financial Report sheets: consolidated list (/reports/financial/:report) and one record (/reports/financial/:report/:recordId).
// Current app: pages/reports/financial/ReportPages.tsx (ReportList, ReportRecord). Same sheet definitions, scope chooser
// (F.Y. for BS, month for FFM EOD), deposit-date range (Overage deposit), allowed-value filters, View action, attachment
// preview, notes and footers. The scope, date range and filters live in the URL.
// Reports & MIS paths are always in report mode in the current app, so "Add record", Update and Save never show there;
// both pages are view-only here too (the record page keeps the "View-only report mode" badge).
import { useMemo, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { dmy, type Attachment, type Row } from '@/data/reportsFinancial'
import { Button, Card, EmptyState, ErrorState, Input, LinkButton, Loading, Select } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { DEFS, type DefCtx, type ReportDef } from './defs'
import { AttachmentModal, ChipSelect, FinancialFrame, ViewOnly } from './Frame'
import { Sheet, type SheetCol } from './Sheet'
import { useSheetRows } from './data'

const enc = encodeURIComponent
const noop = () => undefined

export function SheetListPage() {
  const { report = '' } = useParams()
  const def = DEFS[report]
  if (!def) return <Navigate to="/reports/financial/bs" replace />
  return <SheetList key={report} def={def} />
}

function SheetList({ def }: { def: ReportDef }) {
  const { rows: all, loading, error, reload } = useSheetRows(def)
  const [params, setParams] = useSearchParams()
  const [viewing, setViewing] = useState<Attachment | null>(null)
  const scopeKey = def.scope?.key ?? 'scope'
  const scope = def.scope
    ? def.scope.options.some((o) => o.value === params.get(scopeKey))
      ? params.get(scopeKey)!
      : def.scope.default
    : ''
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  const base = `/reports/financial/${def.slug}`
  const filterDefs = def.filterDefs?.(all) ?? []
  const filters = Object.fromEntries(filterDefs.map((f) => [f.key, params.get(f.key) ?? '']))
  /** one URL write per change (keeps ?source and any other params) */
  const update = (next: Record<string, string>) =>
    setParams(
      (prev) => {
        const q = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(next)) {
          if (v && !(k === scopeKey && v === def.scope?.default)) q.set(k, v)
          else q.delete(k)
        }
        return q
      },
      { replace: true },
    )

  const inScope = useMemo(
    () =>
      all.filter((r) => {
        if (def.scope && r[def.scope.key] !== scope) return false
        if (def.rangeKey && ((from && r[def.rangeKey] < from) || (to && r[def.rangeKey] > to))) return false
        return true
      }),
    [all, def, scope, from, to],
  )
  const rows = inScope.filter((r) =>
    filterDefs.every((f) => {
      const v = filters[f.key]
      if (!v) return true
      return f.key === 'acStatus' ? (r[f.key] ?? '').split('\n').includes(v) : r[f.key] === v
    }),
  )

  const ctx: DefCtx = { mode: 'list', scope, editing: false, sn: '', change: noop, view: setViewing }
  const band = def.list(ctx)
  const sn: SheetCol = { key: 'sn', label: 'S.N.', width: 56, value: (r) => String(inScope.indexOf(r) + 1) }
  const search = params.get('source') ? `?source=${enc(params.get('source')!)}` : ''
  const action: SheetCol = {
    key: '__action',
    label: 'Action',
    virtual: true,
    width: 100,
    render: (r) => (
      <LinkButton to={`${base}/${enc(r.id)}${search}`} variant="brand-outline" size="sm" icon="eye">
        View
      </LinkButton>
    ),
  }
  const period = from || to ? `${from ? dmy(from) : '…'} to ${to ? dmy(to) : '…'}` : ''
  const count = `${rows.length} ${rows.length === 1 ? def.noun[0] : def.noun[1]}`
  const activeFilters = Object.values(filters).filter(Boolean).length

  return (
    <>
      <FinancialFrame
        sub={def.sub(scope)}
        tabRight={
          <>
            {def.scope ? (
              <ChipSelect label={def.scope.label} value={scope} onChange={(v) => update({ [scopeKey]: v })} options={def.scope.options} />
            ) : null}
            <ViewOnly />
          </>
        }
        name={def.heading(scope)}
        chip={def.chip}
        meta={def.meta(inScope, def.rangeKey ? period : scope, 'list')}
        metaRight={
          def.rangeKey ? (
            <span className="flex flex-wrap items-center gap-1.5">
              <Icon name="calendar" size={13} className="text-muted" />
              <span>Deposit date:</span>
              <Input
                type="date"
                className="w-36!"
                aria-label="Deposit date from"
                value={from}
                max={to || undefined}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ from: e.target.value })}
              />
              <span>–</span>
              <Input
                type="date"
                className="w-36!"
                aria-label="Deposit date to"
                value={to}
                min={from || undefined}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ to: e.target.value })}
              />
              {from || to ? (
                <Button variant="ghost" size="sm" icon="x" onClick={() => update({ from: '', to: '' })} aria-label="Clear date range">
                  Clear
                </Button>
              ) : null}
            </span>
          ) : (
            def.viewNote
          )
        }
        notes={loading || error ? undefined : def.notes(inScope, scope, 'list')}
        footerLeft={def.footerLeft?.(scope, 'list')}
        footerRight={def.footerRight(scope)}
      >
        {error ? (
          <Card>
            <ErrorState title={`Could not load the ${def.label} report`} message={error} onRetry={reload} />
          </Card>
        ) : loading ? (
          <Card>
            <Loading label={`Loading the ${def.label} report…`} />
          </Card>
        ) : (
          <Sheet
            title={def.toolbarTitle}
            countLabel={count}
            rows={rows}
            lead={[sn]}
            bands={[{ ...band, cols: [...band.cols, action] }]}
            exportName={`${def.slug}-report`}
            searchPlaceholder={def.searchPlaceholder}
            hideBandHeader={def.hideBandHeader}
            bandRight={(b) => b.note}
            noun={def.noun[1]}
            empty={def.empty}
            filterCount={activeFilters}
            filterPanel={
              filterDefs.length
                ? [
                    ...filterDefs.map((f) => (
                      <Select
                        key={f.key}
                        aria-label={f.label}
                        value={filters[f.key]}
                        onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ [f.key]: e.target.value })}
                      >
                        <option value="">All · {f.label}</option>
                        {f.options.map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </Select>
                    )),
                    activeFilters ? (
                      <Button
                        key="clear"
                        variant="ghost"
                        size="sm"
                        icon="x"
                        onClick={() => update(Object.fromEntries(filterDefs.map((f) => [f.key, ''])))}
                      >
                        Clear filters
                      </Button>
                    ) : null,
                  ]
                : undefined
            }
            strip={def.listStrip ? { left: count, right: 'Select View to open a record' } : undefined}
            footer={def.listStrip ? { left: `${count} · ${def.sourceCols} source columns`, right: 'View-only report' } : undefined}
          />
        )}
      </FinancialFrame>
      {viewing ? <AttachmentModal file={viewing} onClose={() => setViewing(null)} /> : null}
    </>
  )
}

export function SheetRecordPage() {
  const { report = '', recordId = '' } = useParams()
  const def = DEFS[report]
  if (!def) return <Navigate to="/reports/financial/bs" replace />
  return <SheetRecord key={`${report}/${recordId}`} def={def} recordId={recordId} />
}

function SheetRecord({ def, recordId }: { def: ReportDef; recordId: string }) {
  const { rows: all, loading, error, reload } = useSheetRows(def)
  const [params] = useSearchParams()
  const [viewing, setViewing] = useState<Attachment | null>(null)
  const row: Row | undefined = all.find((r) => r.id === recordId)
  const back = `/reports/financial/${def.slug}${params.get('source') ? `?source=${enc(params.get('source')!)}` : ''}`
  const scope = def.scope && row ? row[def.scope.key] || def.scope.default : (def.scope?.default ?? '')
  const peers = def.scope && row ? all.filter((r) => r[def.scope!.key] === row[def.scope!.key]) : all
  const sn = String(peers.findIndex((r) => r.id === recordId) + 1)
  const ctx: DefCtx = { mode: 'record', scope, editing: false, sn, change: noop, view: setViewing }
  const snCol: SheetCol = { key: 'sn', label: 'S.N.', width: 56, value: () => sn }

  return (
    <>
      <FinancialFrame
        sub={def.sub(scope)}
        only={def.slug}
        tabRight={
          <>
            <LinkButton to={back} variant="ghost" size="sm" icon="arrowLeft">
              All {def.label} records
            </LinkButton>
            <ViewOnly />
          </>
        }
        name={def.heading(scope)}
        chip={def.chip}
        meta={row ? def.meta([row], def.rangeKey ? dmy(row[def.rangeKey] ?? '') : scope, 'record') : undefined}
        metaRight={row ? def.viewNote : undefined}
        notes={row ? def.notes([row], scope, 'record') : undefined}
        footerLeft={def.footerLeft?.(scope, 'record')}
        footerRight={def.footerRight(scope)}
      >
        {error ? (
          <Card>
            <ErrorState title={`Could not load the ${def.label} report`} message={error} onRetry={reload} />
          </Card>
        ) : loading ? (
          <Card>
            <Loading label="Loading the record…" />
          </Card>
        ) : !row ? (
          <Card>
            <EmptyState
              icon="search"
              title="Record not found"
              description="It may have been removed from this sheet."
              action={
                <Link to={back} className="text-body font-medium text-brand-700 hover:underline">
                  Back to {def.label}
                </Link>
              }
            />
          </Card>
        ) : (
          <Sheet
            title={def.toolbarTitle}
            countLabel={`1 ${def.noun[0]}`}
            rows={[row]}
            lead={[snCol]}
            bands={def.bands(ctx)}
            exportName={`${def.slug}-${recordId}`}
            searchPlaceholder={def.searchPlaceholder}
            repeatLead={def.repeatLead}
            hideBandHeader={def.hideBandHeader}
            bandRight={(b) => b.note}
            noun={def.noun[0]}
            rowHeight={52}
            strip={def.slug === 'overage-deposit' ? { left: '1 deposit record', right: 'View-only report' } : undefined}
            footer={
              def.slug === 'overage-deposit'
                ? { left: `1 record · ${def.sourceCols} source columns`, right: 'View-only report' }
                : undefined
            }
          />
        )}
      </FinancialFrame>
      {viewing ? <AttachmentModal file={viewing} onClose={() => setViewing(null)} /> : null}
    </>
  )
}
