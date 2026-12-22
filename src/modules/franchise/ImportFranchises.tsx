// Franchise import (current app: "Import .xlsx" on the franchise lists, FranchiseGrid useAddFranchise).
// CSV only: the `xlsx` (SheetJS) package is not a dependency of the frontend, so an .xlsx file gets a clear
// "save it as CSV" message, as the current app did. Rows are validated and previewed first; then
// API mode: one POST /franchises per valid row (server checks Franchise › Create, parent mapping, state); results per row.
// Mock mode (no backend): the current app's data-layer addFranchise, exactly as before.
import { useRef, useState } from 'react'
import { apiEnabled, post } from '@/lib/api'
import { LOCATIONS, STATES } from '@/data/applications'
import { addFranchise, TIERS } from '@/data/franchises'
import { downloadCsv } from '@/lib/export'
import { Alert, Badge, Button, DataTable, Modal } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { message, type ApiFranchise, type ParentRef, type Tier } from './shared'
import { ENTITY_TYPES, TIER_CODE } from '@/data/network'

const ALLOWED_PARENT: Record<Tier, ParentRef['kind'][]> = {
  'Super Master': ['Company'],
  Master: ['SMF', 'Company'],
  Franchise: ['MF', 'Team Leader', 'Company', 'SMF'],
}
const HEADERS = ['Name', 'Tier', 'State', 'City', 'ATMs', 'Parent kind', 'Parent ID', 'Entity', 'Contact email', 'Contact mobile']

/** RFC 4180-ish CSV parser (quoted fields, doubled quotes, commas and line breaks inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const src = text.replace(/^﻿/, '')
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"'
          i++
        } else quoted = false
      } else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean))
}

type Row = {
  line: number
  name: string
  tier: Tier | ''
  state: string
  city: string
  atms: number
  parentKind: ParentRef['kind']
  parentId: string
  entity: string
  email: string
  mobile: string
  errors: string[]
  result?: { ok: boolean; text: string }
}

const tierOf = (v: string, fallback?: Tier): Tier | '' => {
  const s = v.trim().toLowerCase()
  if (!s) return fallback ?? 'Franchise'
  const hit = TIERS.find((t) => t.toLowerCase() === s || TIER_CODE[t].toLowerCase() === s || `${t.toLowerCase()} franchise` === s)
  return hit ?? ''
}

function toRows(grid: string[][], defaultTier?: Tier): Row[] {
  const head = grid[0].map((h) => h.toLowerCase())
  const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h.includes(n)))
  const ix = {
    name: col('name'),
    tier: col('tier'),
    state: col('state'),
    city: col('city', 'district'),
    atms: col('atm'),
    pkind: col('parent kind', 'parent type'),
    pid: col('parent id', 'parent'),
    entity: col('entity'),
    email: col('email'),
    mobile: col('mobile', 'phone'),
  }
  // "parent" alone would also match "parent kind": prefer an exact "parent id" column.
  if (ix.pid === ix.pkind) ix.pid = head.findIndex((h, i) => i !== ix.pkind && h.includes('parent'))
  const at = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  return grid.slice(1).map((r, n) => {
    const tier = tierOf(at(r, ix.tier), defaultTier)
    const rawState = at(r, ix.state)
    const state = STATES.find((s) => s.toLowerCase() === rawState.toLowerCase()) ?? rawState
    const kindRaw = at(r, ix.pkind)
    const parentKind =
      (['SMF', 'MF', 'Company', 'Team Leader'] as const).find((k) => k.toLowerCase() === kindRaw.toLowerCase()) ??
      (kindRaw ? (kindRaw as ParentRef['kind']) : 'Company')
    const atmsRaw = at(r, ix.atms)
    const row: Row = {
      line: n + 2,
      name: at(r, ix.name),
      tier,
      state,
      city: at(r, ix.city) || (LOCATIONS[state]?.cities[0] ?? ''),
      atms: atmsRaw === '' ? 0 : Number(atmsRaw),
      parentKind,
      parentId: at(r, ix.pid),
      entity: at(r, ix.entity),
      email: at(r, ix.email),
      mobile: at(r, ix.mobile)
        .replace(/\D/g, '')
        .replace(/^91(?=\d{10}$)/, ''),
      errors: [],
    }
    const e = row.errors
    if (row.name.length < 2) e.push('Name is missing')
    if (!row.tier) e.push(`Tier "${at(r, ix.tier)}" is not Super Master, Master or Franchise`)
    if (!STATES.includes(row.state)) e.push(row.state ? `State "${row.state}" is not in the state list` : 'State is missing')
    if (row.city.length < 2) e.push('City is missing')
    if (!Number.isInteger(row.atms) || row.atms < 0 || row.atms > 10000) e.push('ATMs must be a whole number from 0 to 10,000')
    if (apiEnabled) {
      if (!['SMF', 'MF', 'Company', 'Team Leader'].includes(row.parentKind))
        e.push(`Parent kind "${kindRaw}" is not SMF, MF, Company or Team Leader`)
      else if (row.tier && !ALLOWED_PARENT[row.tier].includes(row.parentKind))
        e.push(`A ${row.tier} cannot be mapped under ${row.parentKind}`)
      else if (row.parentKind !== 'Company' && !row.parentId) e.push('Parent ID is required unless the parent is Company')
      if (row.entity && !(ENTITY_TYPES as readonly string[]).includes(row.entity))
        e.push(`Entity must be one of ${ENTITY_TYPES.join(', ')}`)
      if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) e.push('Contact email is not valid')
      if (row.mobile && !/^[6-9]\d{9}$/.test(row.mobile)) e.push('Contact mobile must be 10 digits starting with 6–9')
    }
    return row
  })
}

/** Hidden file input + preview modal. Call `pick()` from the page's Import button. */
export function useFranchiseImport({ defaultTier, onDone }: { defaultTier?: Tier; onDone: () => void }) {
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [fileName, setFileName] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const read = async (file?: File) => {
    if (fileRef.current) fileRef.current.value = ''
    if (!file) return
    const lower = file.name.toLowerCase()
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      toast.info(
        'Save the sheet as CSV to import it',
        'Excel files cannot be read in the browser here. In Excel use File › Save as › CSV (comma delimited), then import the .csv file.',
      )
      return
    }
    if (!lower.endsWith('.csv')) return void toast.error('Choose a .csv file')
    const grid = parseCsv(await file.text())
    if (grid.length < 2) return void toast.info('No rows found', 'The file needs a header row and at least one franchise row.')
    setFileName(file.name)
    setDone(false)
    setRows(toRows(grid, defaultTier))
  }

  const valid = rows?.filter((r) => !r.errors.length) ?? []
  const run = async () => {
    if (!rows || !valid.length) return
    setBusy(true)
    let ok = 0
    let failed = 0
    const out = [...rows]
    for (const r of valid) {
      const i = out.indexOf(r)
      try {
        if (apiEnabled) {
          const f = await post<ApiFranchise>('/franchises', {
            name: r.name,
            tier: r.tier,
            state: r.state,
            city: r.city,
            atms: r.atms,
            parent: r.parentKind === 'Company' ? { kind: 'Company' } : { kind: r.parentKind, id: r.parentId },
            entity: r.entity || undefined,
            contactEmail: r.email || undefined,
            contactMobile: r.mobile || undefined,
          })
          out[i] = { ...r, result: { ok: true, text: `Created ${f.frId} (Pending approval)` } }
        } else {
          const f = addFranchise({ name: r.name, tier: r.tier as Tier, state: r.state, city: r.city, atms: r.atms })
          out[i] = { ...r, result: { ok: true, text: `Added ${f.id} (this browser only)` } }
        }
        ok++
      } catch (e) {
        out[i] = { ...r, result: { ok: false, text: message(e) } }
        failed++
      }
      setRows([...out])
    }
    setBusy(false)
    setDone(true)
    if (ok) onDone()
    if (failed) toast.error(`${ok} created, ${failed} failed`, 'See the reason on each row.')
    else toast.success(`${ok} ${ok === 1 ? 'franchise' : 'franchises'} imported`)
  }
  const close = () => !busy && setRows(null)
  const template = () =>
    downloadCsv('franchise-import-template', HEADERS, [
      ['Shree Ganesh Enterprises', 'Franchise', STATES[0], LOCATIONS[STATES[0]].cities[0], '2', 'Company', '', 'Individual', '', ''],
    ])

  const ui = (
    <>
      <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => read(e.target.files?.[0])} />
      {rows ? (
        <Modal
          title="Import franchises"
          description={`${fileName} · ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}, ${valid.length} ready`}
          size="2xl"
          onClose={busy ? undefined : close}
          footer={
            <>
              <Button variant="ghost" icon="download" onClick={template} disabled={busy}>
                CSV template
              </Button>
              <Button variant="secondary" onClick={close} disabled={busy}>
                {done ? 'Close' : 'Cancel'}
              </Button>
              {!done ? (
                <Button icon="check" loading={busy} disabled={!valid.length} onClick={run}>
                  Create {valid.length} {valid.length === 1 ? 'franchise' : 'franchises'}
                </Button>
              ) : null}
            </>
          }
        >
          <div className="flex flex-col gap-3">
            {apiEnabled ? (
              <Alert tone="info">
                Each row is created on the server with status Pending approval and KYC Pending (one request per row). Columns:{' '}
                {HEADERS.join(', ')}. Parent kind defaults to Company.
              </Alert>
            ) : (
              <Alert tone="warning">
                No backend is connected: rows are added to this browser's franchise list only, as the current app does.
              </Alert>
            )}
            <div className="flex max-h-[50vh] min-h-32 flex-col overflow-hidden rounded-lg border border-line">
              <DataTable
                rows={rows}
                rowKey={(r: Row) => String(r.line)}
                minWidth={900}
                columns={[
                  { key: 'line', header: 'Row', cell: (r: Row) => <span className="tabular-nums text-muted">{r.line}</span> },
                  {
                    key: 'name',
                    header: 'Name',
                    cell: (r: Row) => (
                      <span className="block max-w-[14rem] truncate" title={r.name}>
                        {r.name || '—'}
                      </span>
                    ),
                  },
                  { key: 'tier', header: 'Tier', cell: (r: Row) => (r.tier ? <Badge tone="indigo">{TIER_CODE[r.tier]}</Badge> : '—') },
                  { key: 'loc', header: 'Location', cell: (r: Row) => [r.city, r.state].filter(Boolean).join(', ') || '—' },
                  {
                    key: 'atms',
                    header: 'ATMs',
                    align: 'right',
                    cell: (r: Row) => <span className="tabular-nums">{Number.isFinite(r.atms) ? r.atms : '—'}</span>,
                  },
                  {
                    key: 'parent',
                    header: 'Parent',
                    cell: (r: Row) => (r.parentKind === 'Company' ? 'Company' : `${r.parentKind} ${r.parentId}`),
                  },
                  {
                    key: 'check',
                    header: 'Check',
                    cell: (r: Row) =>
                      r.result ? (
                        <span
                          className={`block max-w-[18rem] whitespace-normal text-label ${r.result.ok ? 'text-success-700' : 'text-danger-700'}`}
                        >
                          {r.result.text}
                        </span>
                      ) : r.errors.length ? (
                        <span className="block max-w-[18rem] whitespace-normal text-label text-danger-700">{r.errors.join('; ')}</span>
                      ) : (
                        <Badge tone="success" dot>
                          Ready
                        </Badge>
                      ),
                  },
                ]}
              />
            </div>
            {rows.length > valid.length ? (
              <p className="text-xs text-muted">Rows with problems are skipped. Fix them in the file and import it again.</p>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </>
  )
  return { pick: () => fileRef.current?.click(), ui }
}
