// ALF forecast (`/operations/alf-forecast`): additional loading funds for ATM sites. Same store, validations and server
// calls (/forecast/alf) as the current page. Tabs (`?tab=`): ALF forecast (add / edit / delete Drafts, submit selected,
// CSV template + bulk upload, export), ALF history (status filter, reverse after the reversal date), ALF approval
// (maker-checker approve / reject) and ALF report (by type and status, by state, by bank, export).
// The period / type / location filters sit in the Filters box next to the tabs and are kept in the URL, with the tab search, page and rows.
import { useMemo, useState } from 'react'
import { apiAlfStatus, apiDeleteAlf, apiEnabled, apiSaveAlf, forecastLoader } from '@/data/payoutApi'
import { downloadCsv } from '@/lib/export'
import { useAccess } from '@/lib/access'
import { useSites, type Site } from '@/data/network'
import { businessStore, fromPaise, logPayout, pid, sumP, useBusiness, type AlfRow, nowIso } from '@/data/payout'
import { checkerBlock, metaOf, parseRupees, rupeesInput, touchMeta, useBmLocal, type MakerMeta } from '@/modules/payouts/business/bmStore'
import { PickFile } from '@/ds/FileDrop'
import {
  CRISP_CARD,
  PIN_ACTIONS,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DataTable,
  EmptyState,
  Field,
  Input,
  Pagination,
  Select,
  StatCard,
} from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { FilterField, FiltersButton, FilterText } from '@/modules/setup/workflow/shared'
import { MiniTable, onSelect } from '../shared'
import { ForecastSwitch, OpsFrame, StatusTag, TotalsBar, dmy, dmyTime, rs, selectColumn, tableNum } from './common'
import { RupeeText } from '@/ds/RupeeInput'
import { todayIso } from '@/lib/format'
import { currentUserName } from '@/lib/auth'

type Tab = 'forecast' | 'history' | 'approval' | 'report'
type Filters = { type: string; from: string; to: string; bank: string; state: string; city: string; atm: string }
type Entry = {
  id: string | null
  atmId: string
  type: '' | AlfRow['type']
  start: string
  reversal: string
  amount: string
  purpose: string
}
type Loc = { state: string; city: string; bank: string }
const EMPTY: Entry = { id: null, atmId: '', type: '', start: '', reversal: '', amount: '', purpose: '' }
const MAX_DAYS: Record<AlfRow['type'], number> = { Weekly: 7, Monthly: 31 }
const days = (a: string, b: string) => Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86400000)
const TABS: Tab[] = ['forecast', 'history', 'approval', 'report']
const KEYS = ['tab', 'type', 'from', 'to', 'bank', 'state', 'city', 'atm', 'q', 'hstatus'] as const
type Url = ReturnType<typeof useUrlFilters<(typeof KEYS)[number]>>

function parseDate(v: string): string {
  const t = v.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t
  const m = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/)
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''
}

function validate(e: Omit<Entry, 'id'>, list: AlfRow[], siteOf: (a: string) => Site | undefined, ignoreId: string | null) {
  const err: Record<string, string> = {}
  const amount = parseRupees(e.amount)
  if (!e.atmId) err.atmId = 'ATM ID is required'
  else if (!siteOf(e.atmId)) err.atmId = `${e.atmId} not found in Site Master`
  if (!e.type) err.type = 'ALF type is required'
  if (!e.start) err.start = 'Funding start date is required'
  if (!e.reversal) err.reversal = 'Funding reversal date is required'
  else if (e.start && e.reversal <= e.start) err.reversal = 'Reversal date must be after the start date'
  else if (e.start && e.type && days(e.start, e.reversal) > MAX_DAYS[e.type])
    err.reversal = `${e.type} ALF can run at most ${MAX_DAYS[e.type]} days`
  if (!Number.isFinite(amount) || amount <= 0) err.amount = 'Enter a valid amount'
  if (!err.atmId && e.start && e.reversal && !err.reversal) {
    const clash = list.find(
      (r) =>
        r.id !== ignoreId &&
        r.atmId.toLowerCase() === e.atmId.toLowerCase() &&
        r.status !== 'Rejected' &&
        r.status !== 'Reversed' &&
        r.start < e.reversal &&
        e.start < r.reversal,
    )
    if (clash) err.atmId = `${e.atmId} already has ALF ${dmy(clash.start)} – ${dmy(clash.reversal)} (${clash.status})`
  }
  return { err, amount }
}

const typeBadge = (t: AlfRow['type']) => <Badge tone={t === 'Monthly' ? 'info' : 'success'}>{t}</Badge>

/** UAT 16.12.2026: shown as the "Approval & report" section of the merged ALF Forecast page (defaultTab approval). */
export default function AlfForecast({ defaultTab = 'forecast' }: { defaultTab?: Tab } = {}) {
  const b = useBusiness()
  const sites = useSites()
  const local = useBmLocal()
  const url = useUrlFilters(KEYS)
  const { values, update } = url
  const tab: Tab = (TABS as string[]).includes(values.tab) ? (values.tab as Tab) : defaultTab
  const siteMap = useMemo(() => new Map(sites.sites.map((s) => [s.atmId.toLowerCase(), s])), [sites.sites])
  const siteOf = (a: string) => siteMap.get(a.trim().toLowerCase())
  const locOf = useMemo(() => {
    const m = new Map<string, Loc>()
    b.alf.forEach((r) => {
      const s = siteMap.get(r.atmId.toLowerCase())
      const bm = b.bmSites.find((x) => x.atmId === r.atmId)
      m.set(r.atmId, { state: bm?.state ?? s?.state ?? '—', city: bm?.city ?? s?.district ?? '—', bank: s?.account?.bank ?? '—' })
    })
    return m
  }, [b.alf, b.bmSites, siteMap])

  const range = useMemo(() => {
    const st = b.alf.map((r) => r.start).sort()
    const rv = b.alf.map((r) => r.reversal).sort()
    return { from: st[0] ?? todayIso(), to: rv[rv.length - 1] ?? todayIso() }
  }, [b.alf])
  const applied: Filters = {
    type: values.type || 'all',
    from: values.from || range.from,
    to: values.to || range.to,
    bank: values.bank || 'all',
    state: values.state || 'all',
    city: values.city || 'all',
    atm: values.atm,
  }
  const appliedKey = JSON.stringify(applied)
  const periodErr = applied.to < applied.from ? 'Period end must be on or after the start' : ''

  const opts = useMemo(() => {
    const ls = [...locOf.values()]
    return {
      banks: [...new Set(ls.map((l) => l.bank))].filter((x) => x !== '—').sort(),
      states: [...new Set(ls.map((l) => l.state))].sort(),
      cities: [...new Set(ls.filter((l) => applied.state === 'all' || l.state === applied.state).map((l) => l.city))].sort(),
    }
  }, [locOf, applied.state])

  const filtered = useMemo(() => {
    const a = applied
    return b.alf.filter((r) => {
      const l = locOf.get(r.atmId)
      return (
        (a.type === 'all' || r.type === a.type) &&
        (!a.from || r.reversal >= a.from) &&
        (!a.to || r.start <= a.to) &&
        (a.bank === 'all' || l?.bank === a.bank) &&
        (a.state === 'all' || l?.state === a.state) &&
        (a.city === 'all' || l?.city === a.city) &&
        (!a.atm.trim() || r.atmId.toLowerCase().includes(a.atm.trim().toLowerCase()))
      )
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b.alf, appliedKey, locOf])

  const kpi = useMemo(() => {
    const live = filtered.filter((r) => r.status !== 'Rejected')
    const monthly = sumP(live.filter((r) => r.type === 'Monthly').map((r) => r.amount))
    const weekly = sumP(live.filter((r) => r.type === 'Weekly').map((r) => r.amount))
    return { sites: new Set(live.map((r) => r.atmId)).size, monthly, weekly, total: monthly + weekly }
  }, [filtered])

  const put = (k: keyof Filters) => (v: string) =>
    update({
      [k]: v === 'all' || (k === 'from' && v === range.from) || (k === 'to' && v === range.to) ? '' : v,
      ...(k === 'state' ? { city: '' } : {}),
    })
  const set = (k: keyof Filters) => onSelect(put(k))
  const reset = () => update({ type: '', from: '', to: '', bank: '', state: '', city: '', atm: '' })
  const metaFor = (id: string) => metaOf(local, 'alfMeta', id)

  return (
    <OpsFrame
      title="ALF Forecast"
      crumb="ALF Forecast"
      actions={
        <>
          <ForecastSwitch value="ALF" />
          <Button variant="secondary" size="sm" icon="refresh" onClick={() => void forecastLoader.reload()}>
            Refresh
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 shrink-0 items-center gap-2">
        <Tabs
          chips
          className="mb-0!"
          value={tab}
          onChange={(v: Tab) => update({ tab: v === defaultTab ? '' : v, q: '', hstatus: '' })}
          tabs={[
            { value: 'forecast', label: 'ALF forecast' },
            { value: 'history', label: 'ALF history' },
            { value: 'approval', label: 'ALF approval', count: b.alf.filter((r) => r.status === 'Submitted').length },
            { value: 'report', label: 'ALF report' },
          ]}
        />
        <span className="flex-1" />
        <FiltersButton
          cols={2}
          count={[values.type, values.from, values.to, values.bank, values.state, values.city, values.atm].filter(Boolean).length}
          onReset={reset}
        >
          <FilterField label="ALF type">
            <Select value={applied.type} onChange={set('type')} aria-label="ALF type">
              <option value="all">All (Monthly and Weekly)</option>
              <option>Monthly</option>
              <option>Weekly</option>
            </Select>
          </FilterField>
          <FilterField label="ATM ID">
            <FilterText value={applied.atm} onCommit={put('atm')} placeholder="ATM ID" aria-label="ATM ID" />
          </FilterField>
          <FilterField label="Period from">
            <Input type="date" value={applied.from} invalid={!!periodErr} onChange={set('from')} aria-label="Period from" />
          </FilterField>
          <FilterField label="Period to">
            <Input type="date" value={applied.to} min={applied.from} invalid={!!periodErr} onChange={set('to')} aria-label="Period to" />
          </FilterField>
          {periodErr ? <p className="text-label text-danger-700 sm:col-span-2">{periodErr}</p> : null}
          <FilterField label="Bank">
            <Select value={applied.bank} onChange={set('bank')} aria-label="Bank">
              <option value="all">All banks</option>
              {opts.banks.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </FilterField>
          <FilterField label="State">
            <Select value={applied.state} onChange={set('state')} aria-label="State">
              <option value="all">All states</option>
              {opts.states.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </FilterField>
          <FilterField label="City">
            <Select value={applied.city} onChange={set('city')} aria-label="City">
              <option value="all">All cities</option>
              {opts.cities.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </FilterField>
        </FiltersButton>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total ATM sites" value={kpi.sites} icon="monitor" />
        <StatCard label="Monthly ALF" value={rs(kpi.monthly)} icon="calendar" />
        <StatCard label="Weekly ALF" value={rs(kpi.weekly)} icon="calendar" />
        <StatCard label="Total ALF amount" value={rs(kpi.total)} icon="wallet" tone="success" />
      </div>

      {tab === 'forecast' ? (
        <ForecastTab
          url={url}
          rows={filtered.filter((r) => r.status === 'Draft' || r.status === 'Submitted' || r.status === 'Rejected')}
          all={b.alf}
          siteOf={siteOf}
          locOf={locOf}
        />
      ) : null}
      {tab === 'approval' ? (
        <ApprovalTab url={url} rows={filtered.filter((r) => r.status === 'Submitted')} makerOf={(id) => metaFor(id).maker} />
      ) : null}
      {tab === 'history' ? (
        <HistoryTab url={url} rows={filtered.filter((r) => r.status !== 'Draft')} locOf={locOf} metaFor={metaFor} />
      ) : null}
      {tab === 'report' ? <ReportTab rows={filtered} locOf={locOf} /> : null}
    </OpsFrame>
  )
}

/** Search box + page for one tab's table (search in `?q=`). */
function useTabList<T>(url: Url, rows: T[], match: (r: T, q: string) => boolean) {
  const [limit, setLimit] = usePageSize(10)
  const search = useDebouncedSearch(url.values.q, (q) => url.update({ q }, { replace: true }))
  const q = url.values.q.trim().toLowerCase()
  const list = useMemo(() => rows.filter((r) => !q || match(r, q)), [rows, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const page = url.page
  const visible = list.slice((page - 1) * limit, page * limit)
  const pager = list.length ? (
    <Pagination page={page} limit={limit} total={list.length} onPage={(p: number) => url.update({ page: p })} onLimit={setLimit} />
  ) : null
  return { search, list, visible, pager, numberFrom: (page - 1) * limit }
}

function ForecastTab({
  url,
  rows,
  all,
  siteOf,
  locOf,
}: {
  url: Url
  rows: AlfRow[]
  all: AlfRow[]
  siteOf: (a: string) => Site | undefined
  locOf: Map<string, Loc>
}) {
  const toast = useToast()
  const [entry, setEntry] = useState<Entry>(EMPTY)
  const [err, setErr] = useState<Record<string, string>>({})
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [uploadErrors, setUploadErrors] = useState<string[]>([])
  const [busy, setBusy] = useState('')
  const [deleting, setDeleting] = useState<AlfRow | null>(null)
  const atmList = useMemo(() => [...new Set(all.map((r) => r.atmId))], [all])
  const { search, list, visible, pager, numberFrom } = useTabList(url, rows, (r, s) =>
    `${r.atmId} ${r.purpose} ${locOf.get(r.atmId)?.city ?? ''} ${locOf.get(r.atmId)?.bank ?? ''}`.toLowerCase().includes(s),
  )
  const total = useMemo(() => sumP(list.map((r) => r.amount)), [list])

  const save = async () => {
    const { err: e, amount } = validate(entry, all, siteOf, entry.id)
    setErr(e)
    if (Object.keys(e).length || !entry.type) return
    const atmId = siteOf(entry.atmId)?.atmId ?? entry.atmId
    const body = {
      atmId,
      type: entry.type as AlfRow['type'],
      start: entry.start,
      reversal: entry.reversal,
      amount,
      purpose: entry.purpose.trim(),
    }
    setBusy('save')
    let ok = true
    if (entry.id) {
      const id = entry.id
      if (apiEnabled) ok = await apiSaveAlf(id, body)
      else {
        businessStore.set((s) => ({ ...s, alf: s.alf.map((r) => (r.id === id ? { ...r, ...body, status: 'Draft' } : r)) }))
        touchMeta('alfMeta', id, 'Edited', rs(amount))
      }
      if (ok) toast.success(`ALF for ${atmId} updated`)
    } else {
      if (apiEnabled) ok = await apiSaveAlf(null, body)
      else {
        const id = pid('ALF')
        businessStore.set((s) => ({ ...s, alf: [{ id, ...body, status: 'Draft' }, ...s.alf] }))
        touchMeta('alfMeta', id, 'Created', rs(amount))
      }
      if (ok) toast.success(`ALF for ${atmId} added to list (Draft)`)
    }
    setBusy('')
    if (ok) setEntry(EMPTY)
  }

  const edit = (r: AlfRow) => {
    if (r.status === 'Submitted') {
      toast.error('Submitted ALF cannot be edited: ask the approver to reject it first')
      return
    }
    setEntry({
      id: r.id,
      atmId: r.atmId,
      type: r.type,
      start: r.start,
      reversal: r.reversal,
      amount: rupeesInput(r.amount),
      purpose: r.purpose,
    })
    setErr({})
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const remove = async (r: AlfRow) => {
    setBusy('delete')
    let ok = true
    if (apiEnabled) ok = await apiDeleteAlf(r.id)
    else {
      businessStore.set((s) => ({ ...s, alf: s.alf.filter((x) => x.id !== r.id) }))
      logPayout({ by: currentUserName(), area: 'ALF Forecast', ref: r.atmId, action: 'Draft deleted', before: rs(r.amount) })
    }
    setBusy('')
    setDeleting(null)
    if (!ok) return
    if (entry.id === r.id) setEntry(EMPTY)
    toast.success(`ALF ${r.atmId} deleted`)
  }

  const submitSelected = async () => {
    const ids = new Set(list.filter((r) => sel.has(r.id) && (r.status === 'Draft' || r.status === 'Rejected')).map((r) => r.id))
    if (!ids.size) {
      toast.error('Select Draft / Rejected ALF rows to submit')
      return
    }
    setBusy('submit')
    let ok = true
    if (apiEnabled) ok = await apiAlfStatus([...ids], 'Submitted')
    else {
      businessStore.set((s) => ({ ...s, alf: s.alf.map((r) => (ids.has(r.id) ? { ...r, status: 'Submitted' } : r)) }))
      ids.forEach((id) => touchMeta('alfMeta', id, 'Submitted for approval'))
      logPayout({ by: currentUserName(), area: 'ALF Forecast', ref: `${ids.size} rows`, action: 'Submitted for approval' })
    }
    setBusy('')
    if (!ok) return
    setSel(new Set())
    toast.success(`${ids.size} ALF row(s) submitted for approval`)
  }

  const upload = async (file: File | undefined) => {
    if (!file) return
    if (!/\.csv$/i.test(file.name)) {
      toast.error('Upload a .csv file (use the template)')
      return
    }
    const text = await file.text()
    const lines = text
      .replace(/^﻿/, '')
      .split(/\r?\n/)
      .filter((l) => l.trim())
    const errors: string[] = []
    const added: AlfRow[] = []
    const working = [...all]
    lines.slice(1).forEach((line, i) => {
      const c = line.split(',').map((x) => x.trim().replace(/^"|"$/g, ''))
      const type = c[1] === 'Monthly' || c[1] === 'Weekly' ? c[1] : ''
      const input = {
        atmId: c[0] ?? '',
        type: type as Entry['type'],
        start: parseDate(c[2] ?? ''),
        reversal: parseDate(c[3] ?? ''),
        amount: c[4] ?? '',
        purpose: c[5] ?? '',
      }
      const { err: e, amount } = validate(input, working, siteOf, null)
      if (!type) e.type = 'ALF type must be Monthly or Weekly'
      if (Object.keys(e).length) {
        errors.push(`Row ${i + 2}: ${Object.values(e).join('; ')}`)
        return
      }
      const row: AlfRow = {
        id: pid('ALF'),
        atmId: siteOf(input.atmId)?.atmId ?? input.atmId,
        type: type as AlfRow['type'],
        start: input.start,
        reversal: input.reversal,
        amount,
        purpose: input.purpose,
        status: 'Draft',
      }
      added.push(row)
      working.push(row)
    })
    let saved = added.length
    if (added.length) {
      if (apiEnabled) {
        // one call per row (as the current page); rows the server refused are reported with the rejected rows
        setBusy('upload')
        saved = 0
        for (const r of added) {
          if (await apiSaveAlf(null, r)) saved++
          else errors.push(`${r.atmId}: not saved by the server`)
        }
        setBusy('')
      } else {
        businessStore.set((s) => ({ ...s, alf: [...added, ...s.alf] }))
        added.forEach((r) => touchMeta('alfMeta', r.id, 'Created (bulk upload)', file.name))
        logPayout({
          by: currentUserName(),
          area: 'ALF Forecast',
          ref: file.name,
          action: `Bulk upload: ${added.length} added, ${errors.length} rejected`,
        })
      }
    }
    setUploadErrors(errors)
    const msg = `${saved} row(s) added${errors.length ? `, ${errors.length} rejected` : ''}`
    if (errors.length && !saved) toast.error(msg)
    else toast.success(msg)
  }

  const exportCsv = () =>
    downloadCsv(
      'alf_forecast_list',
      [
        'ATM ID',
        'ALF Type',
        'Funding Start Date',
        'Funding Reversal Date',
        'Amount (₹)',
        'Remarks / Purpose',
        'State',
        'City',
        'Bank',
        'Status',
      ],
      list.map((r) => {
        const l = locOf.get(r.atmId)
        return [
          r.atmId,
          r.type,
          r.start,
          r.reversal,
          String(fromPaise(r.amount)),
          r.purpose,
          l?.state ?? '',
          l?.city ?? '',
          l?.bank ?? '',
          r.status,
        ]
      }),
    )
  const set = (k: keyof Entry) => (v: string) => setEntry((x) => ({ ...x, [k]: v }))

  return (
    <>
      <Card>
        <CardHeader title={entry.id ? 'Edit ALF forecast' : 'Add ALF forecast'} icon={entry.id ? 'edit' : 'plus'} />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1fr_1fr_1.4fr_auto] lg:items-start">
          <Field label="ATM ID" required error={err.atmId}>
            <Input
              list="alf-atms"
              value={entry.atmId}
              invalid={!!err.atmId}
              placeholder="Search ATM ID"
              onChange={onSelect(set('atmId'))}
            />
          </Field>
          <datalist id="alf-atms">
            {atmList.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
          <Field label="ALF type" required error={err.type}>
            <Select value={entry.type} invalid={!!err.type} onChange={onSelect(set('type'))}>
              <option value="">Select ALF type</option>
              <option>Monthly</option>
              <option>Weekly</option>
            </Select>
          </Field>
          <Field label="Funding start date" required error={err.start}>
            <Input type="date" value={entry.start} invalid={!!err.start} onChange={onSelect(set('start'))} />
          </Field>
          <Field label="Funding reversal date" required error={err.reversal}>
            <Input
              type="date"
              value={entry.reversal}
              min={entry.start || undefined}
              invalid={!!err.reversal}
              onChange={onSelect(set('reversal'))}
            />
          </Field>
          <Field label="Amount" required error={err.amount}>
            <RupeeText value={entry.amount} invalid={!!err.amount} placeholder="Enter amount" onChange={set('amount')} />
          </Field>
          <Field label="Remarks / purpose">
            <Input value={entry.purpose} placeholder="Optional" onChange={onSelect(set('purpose'))} />
          </Field>
          <div className="flex gap-2 lg:pt-[22px]">
            <Button icon="plus" loading={busy === 'save'} onClick={() => void save()}>
              {entry.id ? 'Update' : 'Add to list'}
            </Button>
            {entry.id ? (
              <Button
                variant="danger-outline"
                icon="x"
                onClick={() => {
                  setEntry(EMPTY)
                  setErr({})
                }}
              >
                Cancel
              </Button>
            ) : null}
          </div>
        </div>
      </Card>

      {uploadErrors.length > 0 ? (
        <Alert tone="error" title="Bulk upload: rejected rows" onDismiss={() => setUploadErrors([])}>
          <ul className="list-disc space-y-0.5 pl-4">
            {uploadErrors.slice(0, 20).map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      <Card className={`flex flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          title="ALF forecast list"
          search={{ value: search.draft, onChange: search.onChange, placeholder: 'Search by ATM ID, city, bank…', label: 'Search ALF' }}
        >
          <Button size="sm" variant="secondary" icon="send" loading={busy === 'submit'} onClick={() => void submitSelected()}>
            Submit selected ({sel.size})
          </Button>
          <Button
            size="sm"
            variant="secondary"
            icon="file"
            onClick={() =>
              downloadCsv(
                'alf_bulk_upload_template',
                ['ATM ID', 'ALF Type', 'Funding Start Date', 'Funding Reversal Date', 'Amount', 'Remarks'],
                [['MPZ06423', 'Monthly', '2026-12-01', '2026-12-05', '200000', 'Monthly ALF as per request']],
              )
            }
          >
            Template
          </Button>
          <PickFile
            label="Bulk upload"
            accept=".csv"
            busy={busy === 'upload'}
            onProblem={(m) => toast.error(m)}
            onFiles={([f]) => void upload(f)}
          />
          <Button size="sm" variant="secondary" icon="download" onClick={exportCsv}>
            Export CSV
          </Button>
        </ListBar>
        <DataTable
          rows={visible}
          numberFrom={numberFrom}
          rowKey={(r: AlfRow) => r.id}
          minWidth={1150}
          empty={<EmptyState icon="search" title="No records match the filters" />}
          columns={[
            selectColumn(list, sel, setSel, (r) => r.atmId),
            { key: 'atm', header: 'ATM ID', cell: (r: AlfRow) => <span className="font-mono font-medium">{r.atmId}</span> },
            { key: 'type', header: 'ALF type', cell: (r: AlfRow) => typeBadge(r.type) },
            { key: 's', header: 'Funding start date', cell: (r: AlfRow) => dmy(r.start) },
            { key: 'r', header: 'Funding reversal date', cell: (r: AlfRow) => dmy(r.reversal) },
            { key: 'a', header: 'Amount', align: 'right', cell: (r: AlfRow) => tableNum(r.amount) },
            { key: 'p', header: 'Remarks / purpose', cell: (r: AlfRow) => r.purpose || '—' },
            { key: 'st', header: 'Status', cell: (r: AlfRow) => <StatusTag status={r.status} /> },
            {
              key: 'act',
              header: 'Actions',
              ...PIN_ACTIONS,
              cell: (r: AlfRow) => (
                <span className="flex gap-1 whitespace-nowrap">
                  <Button
                    size="sm"
                    icon="edit"
                    aria-label={`Edit ${r.atmId}`}
                    disabled={r.status === 'Submitted'}
                    onClick={() => edit(r)}
                    variant="edit-outline"
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    icon="trash"
                    aria-label={`Delete ${r.atmId}`}
                    disabled={r.status === 'Submitted'}
                    onClick={() => setDeleting(r)}
                    variant="danger-outline"
                  >
                    Delete
                  </Button>
                </span>
              ),
            },
          ]}
        />
        {list.length ? (
          <TotalsBar
            items={[
              ['Total sites', list.length],
              ['Total ALF amount (Monthly + Weekly)', rs(total)],
            ]}
          />
        ) : null}
        {pager}
      </Card>
      <ConfirmDialog
        open={!!deleting}
        title="Delete ALF forecast"
        description={deleting ? `Delete ALF ${deleting.atmId} (${rs(deleting.amount)})?` : ''}
        confirmLabel="Delete"
        busy={busy === 'delete'}
        onConfirm={() => deleting && void remove(deleting)}
        onClose={() => setDeleting(null)}
      />
    </>
  )
}

function ApprovalTab({ url, rows, makerOf }: { url: Url; rows: AlfRow[]; makerOf: (id: string) => string }) {
  const toast = useToast()
  // RBAC phase 6: approve / reject = chain ops.forecasting.alf · Approve (legacy / shadow → shown as today)
  const { canChain } = useAccess()
  const canDecide = canChain('ops.forecasting.alf', 'Approve', true)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState('')
  const { search, list, visible, pager, numberFrom } = useTabList(url, rows, (r, s) => r.atmId.toLowerCase().includes(s))
  const decide = async (ids: string[], to: 'Approved' | 'Rejected', key: string) => {
    const ok = ids.filter((id) => !checkerBlock(makerOf(id)))
    const blocked = ids.length - ok.length
    if (!ok.length) {
      toast.error(checkerBlock(makerOf(ids[0] ?? '')) ?? 'Select rows first')
      return
    }
    const set = new Set(ok)
    const by = currentUserName()
    setBusy(key)
    let done = true
    if (apiEnabled) done = await apiAlfStatus(ok, to)
    else {
      businessStore.set((s) => ({
        ...s,
        alf: s.alf.map((r) => (set.has(r.id) ? { ...r, status: to, approvedBy: to === 'Approved' ? by : r.approvedBy } : r)),
      }))
      ok.forEach((id) => touchMeta('alfMeta', id, to, undefined, { checker: by, checkedAt: nowIso() }))
      logPayout({ by, area: 'ALF Forecast', ref: `${ok.length} rows`, action: to })
    }
    setBusy('')
    if (!done) return
    setSel((s) => new Set([...s].filter((id) => !set.has(id))))
    toast.success(`${ok.length} ALF row(s) ${to.toLowerCase()}${blocked ? ` · ${blocked} skipped (maker-checker)` : ''}`)
  }
  const exportCsv = () =>
    downloadCsv(
      'alf_pending_approval',
      ['ATM ID', 'Type', 'Start', 'Reversal', 'Amount (₹)', 'Purpose', 'Maker'],
      list.map((r) => [r.atmId, r.type, r.start, r.reversal, String(fromPaise(r.amount)), r.purpose, makerOf(r.id)]),
    )
  return (
    <>
      <Alert tone="info">Maker-checker: a submitted ALF must be approved by an authorised user other than the person who created it.</Alert>
      <Card className={`flex flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar search={{ value: search.draft, onChange: search.onChange, placeholder: 'Search ATM ID…', label: 'Search ATM ID' }}>
          {canDecide ? (
            <>
              <Button
                size="sm"
                variant="success-outline"
                icon="check"
                loading={busy === 'bulk-Approved'}
                onClick={() => void decide([...sel], 'Approved', 'bulk-Approved')}
              >
                Approve ({sel.size})
              </Button>
              <Button
                size="sm"
                variant="danger-outline"
                icon="x"
                loading={busy === 'bulk-Rejected'}
                onClick={() => void decide([...sel], 'Rejected', 'bulk-Rejected')}
              >
                Reject
              </Button>
            </>
          ) : null}
          <Button size="sm" variant="secondary" icon="download" onClick={exportCsv}>
            Export CSV
          </Button>
        </ListBar>
        <DataTable
          rows={visible}
          numberFrom={numberFrom}
          rowKey={(r: AlfRow) => r.id}
          empty={<EmptyState icon="checkCircle" title="No ALF awaiting approval" />}
          columns={[
            selectColumn(list, sel, setSel, (r) => r.atmId),
            { key: 'atm', header: 'ATM ID', cell: (r: AlfRow) => <span className="font-mono font-medium">{r.atmId}</span> },
            { key: 'type', header: 'ALF type', cell: (r: AlfRow) => typeBadge(r.type) },
            { key: 'p', header: 'Funding period', cell: (r: AlfRow) => `${dmy(r.start)} – ${dmy(r.reversal)}` },
            { key: 'a', header: 'Amount', align: 'right', cell: (r: AlfRow) => tableNum(r.amount) },
            { key: 'pur', header: 'Purpose', cell: (r: AlfRow) => r.purpose || '—' },
            { key: 'mk', header: 'Maker', cell: (r: AlfRow) => makerOf(r.id) },
            {
              key: 'act',
              header: 'Actions',
              ...PIN_ACTIONS,
              cell: (r: AlfRow) => {
                if (!canDecide) return '—'
                const block = checkerBlock(makerOf(r.id))
                return (
                  <span className="flex gap-1 whitespace-nowrap" title={block ?? undefined}>
                    <Button
                      size="sm"
                      icon="check"
                      aria-label={`Approve ${r.atmId}`}
                      disabled={!!block}
                      loading={busy === `a-${r.id}`}
                      onClick={() => void decide([r.id], 'Approved', `a-${r.id}`)}
                      variant="success-outline"
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      icon="x"
                      aria-label={`Reject ${r.atmId}`}
                      disabled={!!block}
                      loading={busy === `r-${r.id}`}
                      onClick={() => void decide([r.id], 'Rejected', `r-${r.id}`)}
                      variant="danger-outline"
                    >
                      Reject
                    </Button>
                  </span>
                )
              },
            },
          ]}
        />
        {list.length ? (
          <TotalsBar
            items={[
              ['Total', list.length],
              ['Amount', rs(sumP(list.map((r) => r.amount)))],
            ]}
          />
        ) : null}
        {pager}
      </Card>
    </>
  )
}

function HistoryTab({
  url,
  rows,
  locOf,
  metaFor,
}: {
  url: Url
  rows: AlfRow[]
  locOf: Map<string, Loc>
  metaFor: (id: string) => MakerMeta
}) {
  const toast = useToast()
  // RBAC phase 6: reverse = chain ops.forecasting.alf · Approve (legacy / shadow → shown as today)
  const { canChain } = useAccess()
  const canReverse = canChain('ops.forecasting.alf', 'Approve', true)
  const status = url.values.hstatus || 'all'
  const [busy, setBusy] = useState('')
  const byStatus = useMemo(
    () => rows.filter((r) => status === 'all' || r.status === status).sort((a, b) => b.start.localeCompare(a.start)),
    [rows, status],
  )
  const { search, list, visible, pager, numberFrom } = useTabList(url, byStatus, (r, s) => r.atmId.toLowerCase().includes(s))
  const reverse = async (r: AlfRow) => {
    if (r.reversal > todayIso()) {
      toast.error(`Reversal date ${dmy(r.reversal)} has not been reached`)
      return
    }
    setBusy(r.id)
    let ok = true
    if (apiEnabled) ok = await apiAlfStatus([r.id], 'Reversed')
    else {
      businessStore.set((s) => ({ ...s, alf: s.alf.map((x) => (x.id === r.id ? { ...x, status: 'Reversed' } : x)) }))
      touchMeta('alfMeta', r.id, 'Reversed')
      logPayout({ by: currentUserName(), area: 'ALF Forecast', ref: r.atmId, action: 'Funds reversed', after: rs(r.amount) })
    }
    setBusy('')
    if (ok) toast.success(`ALF ${r.atmId} marked Reversed`)
  }
  const exportCsv = () =>
    downloadCsv(
      'alf_history',
      ['ATM ID', 'Type', 'Start', 'Reversal', 'Amount (₹)', 'Status', 'Maker', 'Checker'],
      list.map((r) => {
        const m = metaFor(r.id)
        return [r.atmId, r.type, r.start, r.reversal, String(fromPaise(r.amount)), r.status, m.maker, m.checker ?? '']
      }),
    )
  return (
    <Card className={`flex flex-col overflow-hidden ${CRISP_CARD}`}>
      <ListBar
        view={
          <Select
            className="w-40! shrink-0"
            aria-label="Status"
            value={status}
            onChange={onSelect((v) => url.update({ hstatus: v === 'all' ? '' : v }))}
          >
            <option value="all">All status</option>
            {['Submitted', 'Approved', 'Rejected', 'Reversed'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        }
        search={{ value: search.draft, onChange: search.onChange, placeholder: 'Search ATM ID…', label: 'Search ATM ID' }}
      >
        <Button size="sm" variant="secondary" icon="download" onClick={exportCsv}>
          Export CSV
        </Button>
      </ListBar>
      <DataTable
        rows={visible}
        numberFrom={numberFrom}
        rowKey={(r: AlfRow) => r.id}
        minWidth={1100}
        empty={<EmptyState icon="history" title="No ALF history for these filters" />}
        columns={[
          { key: 'atm', header: 'ATM ID', cell: (r: AlfRow) => <span className="font-mono font-medium">{r.atmId}</span> },
          {
            key: 'loc',
            header: 'City / bank',
            cell: (r: AlfRow) => `${locOf.get(r.atmId)?.city ?? '—'} · ${locOf.get(r.atmId)?.bank ?? '—'}`,
          },
          { key: 'type', header: 'Type', cell: (r: AlfRow) => typeBadge(r.type) },
          { key: 'p', header: 'Funding period', cell: (r: AlfRow) => `${dmy(r.start)} – ${dmy(r.reversal)}` },
          { key: 'a', header: 'Amount', align: 'right', cell: (r: AlfRow) => tableNum(r.amount) },
          { key: 'st', header: 'Status', cell: (r: AlfRow) => <StatusTag status={r.status} /> },
          {
            key: 'mk',
            header: 'Maker / checker',
            cell: (r: AlfRow) => {
              const m = metaFor(r.id)
              return (
                <span className="text-label">
                  {m.maker}
                  {m.checker ? ` / ${m.checker}` : ''}
                </span>
              )
            },
          },
          {
            key: 'last',
            header: 'Last action',
            cell: (r: AlfRow) => {
              const h = metaFor(r.id).history[0]
              return h ? (
                <span className="text-label">
                  {h.action} · {dmyTime(h.at)}
                </span>
              ) : (
                '—'
              )
            },
          },
          {
            key: 'act',
            header: 'Actions',
            ...PIN_ACTIONS,
            cell: (r: AlfRow) =>
              r.status === 'Approved' && canReverse ? (
                <Button size="sm" variant="edit-outline" icon="refresh" loading={busy === r.id} onClick={() => void reverse(r)}>
                  Reverse
                </Button>
              ) : (
                '—'
              ),
          },
        ]}
      />
      {pager}
    </Card>
  )
}

function ReportTab({ rows, locOf }: { rows: AlfRow[]; locOf: Map<string, Loc> }) {
  const report = useMemo(() => {
    const statuses: AlfRow['status'][] = ['Draft', 'Submitted', 'Approved', 'Rejected', 'Reversed']
    const byType = (['Monthly', 'Weekly'] as const).map((t) => ({
      key: t,
      cells: statuses.map((s) => sumP(rows.filter((r) => r.type === t && r.status === s).map((r) => r.amount))),
      total: sumP(rows.filter((r) => r.type === t && r.status !== 'Rejected').map((r) => r.amount)),
      count: rows.filter((r) => r.type === t).length,
    }))
    const group = (f: (r: AlfRow) => string) => {
      const m = new Map<string, AlfRow[]>()
      rows.filter((r) => r.status !== 'Rejected').forEach((r) => m.set(f(r), [...(m.get(f(r)) ?? []), r]))
      return [...m.entries()]
        .map(([key, rs]) => ({
          key,
          sites: new Set(rs.map((r) => r.atmId)).size,
          monthly: sumP(rs.filter((r) => r.type === 'Monthly').map((r) => r.amount)),
          weekly: sumP(rs.filter((r) => r.type === 'Weekly').map((r) => r.amount)),
        }))
        .sort((a, b) => b.monthly + b.weekly - (a.monthly + a.weekly))
    }
    return {
      statuses,
      byType,
      byState: group((r) => locOf.get(r.atmId)?.state ?? '—'),
      byBank: group((r) => locOf.get(r.atmId)?.bank ?? '—'),
    }
  }, [rows, locOf])
  const exportAll = () =>
    downloadCsv(
      'alf_report',
      ['Group', 'Key', 'Sites', 'Monthly (₹)', 'Weekly (₹)', 'Total (₹)'],
      [
        ...report.byState.map((g) => [
          'State',
          g.key,
          String(g.sites),
          String(fromPaise(g.monthly)),
          String(fromPaise(g.weekly)),
          String(fromPaise(g.monthly + g.weekly)),
        ]),
        ...report.byBank.map((g) => [
          'Bank',
          g.key,
          String(g.sites),
          String(fromPaise(g.monthly)),
          String(fromPaise(g.weekly)),
          String(fromPaise(g.monthly + g.weekly)),
        ]),
      ],
    )
  const num = (p: number, bold = false) => (
    <span className={`block text-right tabular-nums ${bold ? 'font-semibold' : ''}`}>{tableNum(p)}</span>
  )
  const grp = (title: string, data: typeof report.byState) => (
    <Card>
      <CardHeader title={title} />
      <MiniTable
        heads={['', 'Sites', 'Monthly', 'Weekly', 'Total']}
        empty="No data"
        rows={data.map((g) => [
          <span key="k" className="font-medium">
            {g.key}
          </span>,
          g.sites,
          num(g.monthly),
          num(g.weekly),
          num(g.monthly + g.weekly, true),
        ])}
      />
    </Card>
  )
  return (
    <div className="space-y-3">
      <Card>
        <CardHeader
          title="ALF by type and status"
          description="Totals exclude Rejected."
          action={
            <Button size="sm" variant="secondary" icon="download" onClick={exportAll}>
              Export report
            </Button>
          }
        />
        <MiniTable
          heads={['Type', 'Rows', ...report.statuses, 'Total']}
          empty="No data"
          rows={[
            ...report.byType.map((t) => [typeBadge(t.key), t.count, ...t.cells.map((c) => num(c)), num(t.total, true)]),
            [
              <b key="t">Total</b>,
              <b key="n">{rows.length}</b>,
              ...report.statuses.map((_, i) => num(sumP(report.byType.map((t) => t.cells[i])), true)),
              num(sumP(report.byType.map((t) => t.total)), true),
            ],
          ]}
        />
      </Card>
      <div className="grid gap-3 lg:grid-cols-2">
        {grp('By state', report.byState)}
        {grp('By bank', report.byBank)}
      </div>
    </div>
  )
}
