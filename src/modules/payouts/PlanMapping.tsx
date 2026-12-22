// /finance/plan-mapping — site-wise plan mapping with maker-checker.
// Same as the current screen: Individual / Bulk / Rule-based modes (vertical → site category → Active plan version,
// ATM / Site search with suggestions and auto-fetched entity card, beneficiary MF / Super MF / Franchisee — Franchisee
// blocked for Business Model —, effective period, overlap check; bulk site picker with search / state / type /
// operational filters, select all, per-site result with "Download skipped"; rule builder with live match count), and the
// mapping register (search, status, vertical / source filters, CSV, reset, select pending, approve / reject — reason ≥ 5
// characters — single or selected, with a report of the ones that could not be decided).
// API mode: a new mapping is confirmed only after the server accepted it.
import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from '@/lib/toast'
import { downloadCsv } from '@/lib/export'
import { apiCreateMappings, apiEnabled } from '@/data/payoutApi'
import {
  logPayout,
  planMappingStore,
  planStore,
  useBusiness,
  usePlans,
  VERTICALS,
  type PlanMapping as PlanMappingRec,
  type Vertical,
} from '@/data/payout'
import { useSites, type Site } from '@/data/network'
import {
  BENEFICIARY_KINDS,
  BM_FRANCHISEE_MSG,
  EMPTY_MAP,
  activeVersionOf,
  beneficiaryName,
  buildMapping,
  categoriesFor,
  entityOf,
  findSite,
  fmtDate,
  latestByCode,
  logPlanMapping,
  mappingApprovalBlock,
  mappingStatus,
  validateMapBasics,
  type BeneficiaryKind,
  type Entity,
  type Errors,
  type MapDraft,
  type MappingX,
} from './plans/model'
import {
  ConfirmDialog,
  CRISP_CARD,
  CRISP_SCOPE,
  FORM_BAR,
  PIN_ACTIONS,
  Alert,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  Field,
  Input,
  LinkButton,
  Modal,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { Tabs } from '@/ds/kit'
import { ListBar } from '@/ds/ListBar'
import { AreaTabs, PayoutDataNotice, Status, type SelectEvent } from './shared'
import { FIn, FSel } from './table'
import { decideMappings } from './actions'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { todayIso, todayIso as today } from '@/lib/format'
import { Table } from '@/ds/Table'
import { currentUserName } from '@/lib/auth'

type Mode = 'Individual' | 'Bulk' | 'Rule-based'
const STATUSES = ['Pending Approval', 'Active', 'Rejected', 'Expired']
const SOURCES = ['Individual', 'Bulk', 'Rule-based']

/** Same as the current addMappings, but in API mode it waits for the server (one call per identical definition). */
async function saveMappings(ms: MappingX[]): Promise<boolean> {
  if (!ms.length) return true
  planMappingStore.set((l) => [...ms, ...l])
  if (!apiEnabled) return true
  const groups = new Map<string, MappingX[]>()
  ms.forEach((m) => {
    const k = [
      m.vertical,
      m.siteCategory,
      m.planCode,
      m.beneficiaryType,
      m.effectiveFrom,
      m.effectiveTo ?? '',
      m.source ?? '',
      m.rule ?? '',
    ].join('|')
    groups.set(k, [...(groups.get(k) ?? []), m])
  })
  let ok = true
  for (const g of groups.values()) {
    const m = g[0]
    const r = await apiCreateMappings({
      vertical: m.vertical,
      siteCategory: m.siteCategory,
      planCode: m.planCode,
      beneficiaryType: m.beneficiaryType,
      effectiveFrom: m.effectiveFrom,
      effectiveTo: m.effectiveTo,
      atmIds: g.map((x) => x.atmId),
      source: m.source ?? 'Individual',
      rule: m.rule,
      remarks: m.remarks,
    })
    if (!r) ok = false
  }
  return ok
}

/** Same as the current runMappings: every site checked on its own, clashes skipped and reported. */
async function runMappings(d: MapDraft, sites: Site[], source: 'Bulk' | 'Rule-based', rule?: string) {
  const plans = planStore.get()
  const existing: PlanMappingRec[] = [...planMappingStore.get()]
  const created: MappingX[] = []
  const skipped: { atmId: string; reason: string }[] = []
  sites.forEach((s) => {
    const r = buildMapping(d, s, plans, existing, source, rule)
    if ('ok' in r) {
      created.push(r.ok)
      existing.push(r.ok)
    } else skipped.push({ atmId: s.atmId, reason: r.error })
  })
  logPayout({
    by: currentUserName(),
    area: 'Plan Mapping',
    ref: d.planCode,
    action: `${source} mapping: ${created.length} created, ${skipped.length} skipped`,
    after: rule,
  })
  const ok = await saveMappings(created)
  return { ok, created: created.map((m) => ({ atmId: m.atmId, id: m.id })), skipped }
}

// 19.12.2026 (client): the page is the Mapping list; '+ Add mapping' opens the Individual / Bulk / Rule-based forms on
// their own page (/finance/plan-mapping/new) and returns to the list when done or cancelled.
export default function PlanMapping({ mode: page }: { mode?: 'new' } = {}) {
  const [mode, setMode] = useState<Mode>('Individual')
  const navigate = useNavigate()
  const back = () => navigate('/finance/plan-mapping')
  if (page === 'new') {
    return (
      <div data-crisp-page className={`flex flex-col ${CRISP_SCOPE}`}>
        <AreaTabs current="/finance/payouts/plans" />
        <PayoutDataNotice />
        <PageHeader
          title="New plan mapping"
          info="Map approved plan versions to ATM sites and beneficiaries, one site at a time, in bulk or by a rule. Every mapping goes to a checker."
          breadcrumbs={[
            { label: 'Payout plans', to: '/finance/payouts/plans' },
            { label: 'Plan Mapping', to: '/finance/plan-mapping' },
          ]}
        />
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader title="1. Mapping type" icon="mapPin" />
            <div className="px-4 py-3">
              <Tabs
                chips
                className="!mb-0"
                value={mode}
                onChange={(v: Mode) => setMode(v)}
                tabs={[
                  { value: 'Individual', label: 'Individual mapping' },
                  { value: 'Bulk', label: 'Bulk mapping' },
                  { value: 'Rule-based', label: 'Rule-based mapping' },
                ]}
              />
              <p className="mt-2 text-label text-muted">
                Only Active (approved) plan versions can be mapped; one plan per site, beneficiary and period; every mapping needs a
                checker. Franchise Model and Business Model sites are never mixed; Franchisees cannot be mapped to BM sites.
              </p>
            </div>
          </Card>
          {mode === 'Individual' ? (
            <IndividualMapping onDone={back} />
          ) : mode === 'Bulk' ? (
            <BulkMapping onDone={back} />
          ) : (
            <RuleMapping onDone={back} />
          )}
        </div>
      </div>
    )
  }
  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <AreaTabs current="/finance/payouts/plans" />
      <PayoutDataNotice />
      <PageHeader
        title="Site-wise plan mapping"
        info="Map approved plan versions to ATM sites and beneficiaries. One plan per site, beneficiary and period; every mapping needs a checker. Only Active (approved) plan versions can be mapped and the version is stored on the mapping for historical calculations. Franchise Model and Business Model sites are never mixed; Franchisees cannot be mapped to BM sites."
        breadcrumbs={[{ label: 'Payout plans', to: '/finance/payouts/plans' }]}
        actions={
          <>
            <LinkButton to="/finance/payouts/plans" variant="brand-outline" size="sm" icon="list">
              Plan list
            </LinkButton>
            <LinkButton to="/finance/payouts/plans/new" variant="secondary" size="sm" icon="plus">
              Create plan
            </LinkButton>
            <LinkButton to="/finance/plan-mapping/new" size="sm" icon="plus">
              Add mapping
            </LinkButton>
          </>
        }
      />
      <MappingList />
    </div>
  )
}

// ── shared pieces ─────────────────────────────────────────────────────────
// 19.12.2026 (design system): same label as every other form (Field): 12px, medium, ink-soft, red * when required.
// `n` keeps the step order in the code only; the numbered circles are gone.
function StepLabel({ children, required }: { n?: number; children: ReactNode; required?: boolean }) {
  return (
    <div className="mb-1 block text-xs font-medium text-ink-soft">
      {children}
      {required ? <span className="ml-0.5 text-danger-600">*</span> : null}
    </div>
  )
}

function IssueList({ items, title = 'Fix these before continuing' }: { items: string[]; title?: string }) {
  if (!items.length) return null
  return (
    <Alert tone="error">
      <b>{title}</b>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {items.map((m, i) => (
          <li key={`${i}-${m}`}>{m}</li>
        ))}
      </ul>
    </Alert>
  )
}

const useDraft = () => {
  const start = (): MapDraft => ({ ...EMPTY_MAP, effectiveFrom: today() })
  const [d, setD] = useState<MapDraft>(start)
  const set = (p: Partial<MapDraft>) => setD((x) => ({ ...x, ...p }))
  return { d, set, reset: () => setD(start()) }
}

/** Steps 1–3: vertical → that vertical's site category → an approved (Active) plan. */
function PlanPicker({ d, set, errors }: { d: MapDraft; set: (p: Partial<MapDraft>) => void; errors: Errors }) {
  const business = useBusiness()
  const plans = usePlans()
  const options = latestByCode(plans)
    .map((p) => activeVersionOf(plans, p.code))
    .filter((p): p is NonNullable<typeof p> => !!p && p.vertical === d.vertical && p.siteCategory === d.siteCategory)
  const chosen = d.planCode ? activeVersionOf(plans, d.planCode) : undefined
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <div>
        <StepLabel n={1} required>
          Business vertical
        </StepLabel>
        <FSel
          label="Business vertical"
          className="[&>label]:sr-only"
          value={d.vertical}
          all="Select"
          options={VERTICALS}
          error={errors.vertical}
          onChange={(v) => set({ vertical: v as Vertical, siteCategory: '', planCode: '', beneficiaryType: '' })}
        />
      </div>
      <div>
        <StepLabel n={2} required>
          Site category
        </StepLabel>
        <FSel
          label="Site category"
          className="[&>label]:sr-only"
          value={d.siteCategory}
          all={d.vertical ? 'Select category' : 'Select vertical first'}
          options={categoriesFor(d.vertical, business)}
          error={errors.siteCategory}
          onChange={(v) => set({ siteCategory: v, planCode: '' })}
        />
      </div>
      <div>
        <StepLabel n={3} required>
          Approved plan
        </StepLabel>
        <FSel
          label="Approved plan"
          className="[&>label]:sr-only"
          value={d.planCode}
          disabled={!d.siteCategory}
          all={!d.siteCategory ? 'Select category first' : options.length ? 'Select plan' : 'No active plan for this category'}
          options={options.map((p) => ({ value: p.code, label: `${p.code} · ${p.name} (v${p.version})` }))}
          error={errors.planCode}
          hint={
            chosen
              ? `v${chosen.version} · ${chosen.applicableFor} · valid ${fmtDate(chosen.effectiveFrom)} – ${chosen.effectiveTo ? fmtDate(chosen.effectiveTo) : 'open'}`
              : undefined
          }
          onChange={(v) => set({ planCode: v })}
        />
      </div>
    </div>
  )
}

/** Beneficiary and effective period. */
function BeneficiaryAndDates({
  d,
  set,
  errors,
  names,
  n0 = 6,
}: {
  d: MapDraft
  set: (p: Partial<MapDraft>) => void
  errors: Errors
  names?: Partial<Record<BeneficiaryKind, string | null>>
  n0?: number
}) {
  return (
    <div className="grid gap-4 md:grid-cols-[1.4fr_1fr]">
      <div>
        <StepLabel n={n0} required>
          Applicable beneficiary
        </StepLabel>
        <div className={`grid grid-cols-3 gap-2 ${names ? '' : 'md:mt-5'}`} role="radiogroup" aria-label="Beneficiary">
          {BENEFICIARY_KINDS.map((k) => {
            const blocked = d.vertical === 'Business Model' && k === 'Franchisee'
            const on = d.beneficiaryType === k
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => set({ beneficiaryType: k })}
                className={`flex ${names ? 'h-[52px]' : 'h-8'} flex-col items-start justify-center rounded-lg border px-3 text-left text-body transition-colors ${on ? (blocked ? 'border-danger-500 bg-danger-50' : 'border-brand-600 bg-brand-50 text-brand-800') : 'border-line bg-paper hover:border-brand-300'} ${blocked ? 'text-muted' : on ? '' : 'text-ink'}`}
              >
                <span className="font-semibold">{k}</span>
                {names ? (
                  <span className="w-full truncate text-caption text-muted">
                    {blocked ? 'Not allowed for BM' : (names[k] ?? 'Not in hierarchy')}
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
        {errors.beneficiaryType ? (
          <p className="mt-1.5 text-label text-danger-700" role="alert">
            {errors.beneficiaryType}
          </p>
        ) : d.vertical === 'Business Model' ? (
          <p className="mt-1.5 text-caption text-muted">{BM_FRANCHISEE_MSG}</p>
        ) : null}
      </div>
      <div>
        <StepLabel n={n0 + 1} required>
          Effective period
        </StepLabel>
        <div className="grid grid-cols-2 gap-2">
          <FIn label="From" type="date" value={d.effectiveFrom} onChange={(v) => set({ effectiveFrom: v })} error={errors.effectiveFrom} />
          <FIn
            label="To"
            type="date"
            value={d.effectiveTo}
            min={d.effectiveFrom}
            onChange={(v) => set({ effectiveTo: v })}
            error={errors.effectiveTo}
            hint="Empty = open-ended"
          />
        </div>
      </div>
    </div>
  )
}

type RunResult = { title: string; created: { atmId: string; id: string }[]; skipped: { atmId: string; reason: string }[] }

function RunResultModal({ result, onClose }: { result: RunResult; onClose: () => void }) {
  const exportSkipped = () =>
    downloadCsv(
      `mapping-skipped-${todayIso()}`,
      ['ATM ID', 'Reason'],
      result.skipped.map((s) => [s.atmId, s.reason]),
    )
  return (
    <Modal
      open
      size="lg"
      title={result.title}
      description={`${result.created.length} mapping(s) sent for approval · ${result.skipped.length} skipped`}
      onClose={onClose}
      footer={
        <>
          {result.skipped.length ? (
            <Button variant="secondary" icon="download" onClick={exportSkipped}>
              Download skipped
            </Button>
          ) : null}
          <Button icon="check" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {result.created.length ? (
          <Alert tone="success">{result.created.length} site(s) mapped and waiting for checker approval.</Alert>
        ) : null}
        {result.skipped.length ? (
          <div className="max-h-[340px] overflow-y-auto rounded-lg border border-line">
            <Table dense>
              <thead className="sticky top-0">
                <tr>
                  <th>ATM ID</th>
                  <th>Skipped because</th>
                </tr>
              </thead>
              <tbody>
                {result.skipped.map((s) => (
                  <tr key={s.atmId}>
                    <td className="whitespace-nowrap font-medium">{s.atmId}</td>
                    <td className="text-ink-soft">{s.reason}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        ) : (
          <p className="text-body text-muted">No sites were skipped.</p>
        )}
      </div>
    </Modal>
  )
}

function EntityCard({ en }: { en: Entity }) {
  const s = en.site
  const kv: [string, string][] = [
    ['ATM ID', s.atmId],
    ['Site ID', s.siteId],
    ['Vertical', en.vertical],
    ['Site category', en.category ?? 'Not in BM site master'],
    ['Site type', s.siteType],
    ['Machine', s.machineType],
    ['Location', `${s.district}, ${s.state}`],
    ['Operational', s.operational ? 'Yes' : 'No'],
    [
      'Franchisee',
      en.vertical === 'Business Model' ? 'n/a (BM site)' : en.franchisee ? `${en.franchisee.name} (${en.franchisee.id})` : '—',
    ],
    ['MF', en.mf ?? '—'],
    ['Super MF', en.superMf ?? '—'],
    ['Project', s.projectId],
  ]
  return (
    <div className="grid gap-x-6 gap-y-2 rounded-lg border border-line bg-sunken p-3 sm:grid-cols-2 lg:grid-cols-4">
      {kv.map(([k, v]) => (
        <div key={k}>
          <div className="text-caption font-medium text-muted">{k}</div>
          <div className="text-body text-ink">{v}</div>
        </div>
      ))}
    </div>
  )
}

// ── Individual mapping ───────────────────────────────────────────────────
function IndividualMapping({ onDone }: { onDone: () => void }) {
  const plans = usePlans()
  const { sites } = useSites()
  const { d, set, reset } = useDraft()
  const [q, setQ] = useState('')
  const [site, setSite] = useState<Site | null>(null)
  const [searchErr, setSearchErr] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)

  const en = site ? entityOf(site) : null
  const errors = validateMapBasics(d, plans)
  const shownErrors = show ? errors : {}
  const atmOptions = useMemo(
    () => sites.filter((s) => !d.vertical || (d.vertical === 'Business Model' ? s.siteType === 'BM' : s.siteType !== 'BM')).slice(0, 300),
    [sites, d.vertical],
  )
  const preview = en && Object.keys(errors).length === 0 ? buildMapping(d, en.site, plans, planMappingStore.get(), 'Individual') : null
  const siteIssue =
    en && d.vertical && en.vertical !== d.vertical
      ? `${en.site.atmId} is a ${en.vertical} site — choose that vertical or another site.`
      : en && d.siteCategory && en.category !== d.siteCategory
        ? `This site's category is "${en.category ?? 'not registered'}", not "${d.siteCategory}".`
        : null

  const fetchSite = () => {
    const s = findSite(q)
    if (!q.trim()) return setSearchErr('Enter an ATM ID or Site ID.')
    if (!s) {
      setSite(null)
      return setSearchErr(`No site found for “${q.trim()}”.`)
    }
    setSearchErr('')
    setSite(s)
  }
  const submit = async () => {
    setShow(true)
    if (!site) return setSearchErr('Search and select the ATM / Site first.')
    if (Object.keys(errors).length) return toast('Complete the highlighted fields', 'error')
    const r = buildMapping(d, site, plans, planMappingStore.get(), 'Individual')
    if ('error' in r) return toast(r.error, 'error')
    logPlanMapping(r.ok, 'Mapping submitted for approval')
    setBusy(true)
    const ok = await saveMappings([r.ok])
    setBusy(false)
    if (!ok) return
    toast(`${site.atmId} mapped to ${r.ok.planCode} v${r.ok.planVersion} — sent for approval`)
    setSite(null)
    setQ('')
    setShow(false)
    onDone()
  }

  return (
    <>
      <Card>
        <CardHeader
          title="2. Plan"
          description="Map one ATM / site to an approved plan version. Each mapping goes to a checker."
          icon="fileText"
        />
        <div className="p-4">
          <PlanPicker d={d} set={set} errors={shownErrors} />
        </div>
      </Card>
      <Card>
        <CardHeader title="3. Site" icon="atm" />
        <div className="space-y-4 p-4">
          <div>
            <StepLabel n={4} required>
              Search ATM ID / Site ID
            </StepLabel>
            <div className="flex flex-wrap items-start gap-2">
              <Field className="min-w-[260px] flex-1 sm:max-w-[420px]" error={searchErr || undefined}>
                <Input
                  list="atm-options"
                  value={q}
                  invalid={Boolean(searchErr)}
                  placeholder="e.g. DXMH70007 or SITE-MH-0001"
                  aria-label="ATM or Site ID"
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                    setQ(e.target.value)
                    setSearchErr('')
                  }}
                  onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && fetchSite()}
                />
              </Field>
              <datalist id="atm-options">
                {atmOptions.map((s, i) => (
                  <option key={s.atmId || i} value={s.atmId}>
                    {s.siteId} · {s.district}
                  </option>
                ))}
              </datalist>
              <Button variant="secondary" icon="search" onClick={fetchSite}>
                Fetch details
              </Button>
            </div>
          </div>
          {en ? (
            <div>
              <StepLabel n={5}>Entity details (auto-fetched)</StepLabel>
              <EntityCard en={en} />
              {siteIssue ? <p className="mt-1.5 text-label text-danger-700">{siteIssue}</p> : null}
            </div>
          ) : null}
        </div>
      </Card>
      <Card>
        <CardHeader title="4. Beneficiary and period" icon="users" />
        <div className="space-y-4 p-4">
          <BeneficiaryAndDates
            d={d}
            set={set}
            errors={shownErrors}
            names={
              en
                ? {
                    Franchisee: beneficiaryName(en, 'Franchisee'),
                    MF: beneficiaryName(en, 'MF'),
                    'Super MF': beneficiaryName(en, 'Super MF'),
                  }
                : undefined
            }
          />
          {preview && 'error' in preview ? <IssueList items={[preview.error]} title="This mapping cannot be submitted" /> : null}
        </div>
      </Card>
      <div className={FORM_BAR}>
        <Button variant="danger-outline" icon="x" disabled={busy} onClick={onDone}>
          Cancel
        </Button>
        <Button
          variant="edit-outline"
          icon="refresh"
          disabled={busy}
          onClick={() => {
            reset()
            setSite(null)
            setQ('')
            setShow(false)
            setSearchErr('')
          }}
        >
          Reset
        </Button>
        <Button icon="send" loading={busy} onClick={submit}>
          Submit for approval
        </Button>
      </div>
    </>
  )
}

// ── Bulk mapping ─────────────────────────────────────────────────────────
function BulkMapping({ onDone }: { onDone: () => void }) {
  const plans = usePlans()
  const { sites } = useSites()
  const { d, set } = useDraft()
  const [f, setF] = useState({ q: '', state: '', type: '', operational: false })
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(10)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<RunResult | null>(null)

  const errors = validateMapBasics(d, plans)
  const pool = useMemo(
    () =>
      !d.vertical || !d.siteCategory ? [] : sites.map(entityOf).filter((e) => e.vertical === d.vertical && e.category === d.siteCategory),
    [sites, d.vertical, d.siteCategory],
  )
  const states = useMemo(() => [...new Set(pool.map((e) => e.state))].sort(), [pool])
  const types = useMemo(() => [...new Set(pool.map((e) => e.site.siteType))].sort(), [pool])
  const rows = useMemo(() => {
    const k = f.q.trim().toLowerCase()
    return pool.filter(
      (e) =>
        (!f.state || e.state === f.state) &&
        (!f.type || e.site.siteType === f.type) &&
        (!f.operational || e.site.operational) &&
        (!k || `${e.site.atmId} ${e.site.siteId} ${e.city} ${e.franchisee?.name ?? ''} ${e.mf ?? ''}`.toLowerCase().includes(k)),
    )
  }, [pool, f])
  const pageRows = rows.slice((page - 1) * size, page * size)
  const allOn = rows.length > 0 && rows.every((e) => picked.has(e.site.atmId))
  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const toggleAll = () =>
    setPicked((s) => {
      const n = new Set(s)
      rows.forEach((e) => (allOn ? n.delete(e.site.atmId) : n.add(e.site.atmId)))
      return n
    })
  const setFilter = (p: Partial<typeof f>) => {
    setF((x) => ({ ...x, ...p }))
    setPage(1)
  }

  const mapAll = async () => {
    setShow(true)
    if (Object.keys(errors).length) return toast('Complete the plan, beneficiary and period first', 'error')
    const chosen = sites.filter((s) => picked.has(s.atmId))
    if (!chosen.length) return toast('Select at least one site', 'error')
    setBusy(true)
    const r = await runMappings(d, chosen, 'Bulk')
    setBusy(false)
    if (!r.ok) return
    setResult({ title: 'Bulk mapping result', created: r.created, skipped: r.skipped })
    setPicked(new Set())
  }

  return (
    <>
      <Card>
        <CardHeader
          title="2. Plan"
          description="Filter sites, select many and map them in one go. Each site is checked separately; clashes are skipped and reported."
          icon="fileText"
        />
        <div className="p-4">
          <PlanPicker
            d={d}
            set={(p) => {
              set(p)
              setPicked(new Set())
              setPage(1)
            }}
            errors={show ? errors : {}}
          />
        </div>
      </Card>
      <Card>
        <CardHeader title="3. Beneficiary and period" icon="users" />
        <div className="p-4">
          <BeneficiaryAndDates d={d} set={set} errors={show ? errors : {}} n0={4} />
        </div>
      </Card>
      <Card className="flex flex-col overflow-hidden [&_.scrollbar-thin]:no-hscrollbar">
        <CardHeader title="4. Sites" description={`${picked.size} selected · ${rows.length} matching`} icon="atm" />
        <ListBar
          className="border-t"
          count={rows.length}
          noun={['site', 'sites']}
          view={
            <label className="shrink-0 flex items-center gap-1.5 text-body whitespace-nowrap text-ink">
              <input
                type="checkbox"
                className="accent-brand-600"
                checked={f.operational}
                onChange={(e) => setFilter({ operational: e.target.checked })}
              />
              Operational only
            </label>
          }
          search={{
            value: f.q,
            onChange: (v: string) => setFilter({ q: v }),
            placeholder: 'Search ATM, site, city, MF',
            label: 'Search sites',
          }}
        >
          <FiltersButton count={[f.state, f.type].filter(Boolean).length} onReset={() => setFilter({ state: '', type: '' })}>
            <FilterField label="State">
              <Select value={f.state} onChange={(e: SelectEvent) => setFilter({ state: e.target.value })} aria-label="State">
                <option value="">All states</option>
                {states.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Site type">
              <Select value={f.type} onChange={(e: SelectEvent) => setFilter({ type: e.target.value })} aria-label="Site type">
                <option value="">All site types</option>
                {types.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
        </ListBar>
        <DataTable
          numberFrom={(page - 1) * size}
          rows={pageRows}
          rowKey={(e: Entity) => e.site.atmId}
          minWidth={1000}
          empty={
            <EmptyState
              icon="mapPin"
              title={d.siteCategory ? 'No sites match the filters.' : 'Choose the vertical and site category to list sites.'}
            />
          }
          columns={[
            {
              key: 'sel',
              header: (
                <input
                  type="checkbox"
                  className="accent-brand-600"
                  checked={allOn}
                  onChange={toggleAll}
                  aria-label="Select all matching sites"
                />
              ),
              cell: (e: Entity) => (
                <input
                  type="checkbox"
                  className="accent-brand-600"
                  checked={picked.has(e.site.atmId)}
                  onChange={() => toggle(e.site.atmId)}
                  aria-label={`Select ${e.site.atmId}`}
                />
              ),
            },
            { key: 'atm', header: 'ATM ID', cell: (e: Entity) => <span className="font-medium">{e.site.atmId}</span> },
            { key: 'site', header: 'Site ID', cell: (e: Entity) => e.site.siteId },
            { key: 'type', header: 'Site type', cell: (e: Entity) => e.site.siteType },
            { key: 'state', header: 'State', cell: (e: Entity) => e.state },
            { key: 'city', header: 'District', cell: (e: Entity) => e.city },
            { key: 'fr', header: 'Franchisee', cell: (e: Entity) => e.franchisee?.name ?? '—' },
            { key: 'mf', header: 'MF', cell: (e: Entity) => e.mf ?? '—' },
            { key: 'smf', header: 'Super MF', cell: (e: Entity) => e.superMf ?? '—' },
            { key: 'op', header: 'Operational', cell: (e: Entity) => (e.site.operational ? 'Yes' : 'No') },
          ]}
        />
        {rows.length ? (
          <Pagination
            page={page}
            limit={size}
            total={rows.length}
            onPage={setPage}
            onLimit={(n: number) => {
              setSize(n)
              setPage(1)
            }}
            limits={[10, 25, 50, 100]}
          />
        ) : null}
      </Card>
      <div className={FORM_BAR}>
        <Button variant="danger-outline" icon="x" disabled={busy} onClick={onDone}>
          Cancel
        </Button>
        <Button icon="send" loading={busy} onClick={mapAll}>
          Map selected ({picked.size})
        </Button>
      </div>
      {result ? (
        <RunResultModal
          result={result}
          onClose={() => {
            setResult(null)
            if (result.created.length) onDone()
          }}
        />
      ) : null}
    </>
  )
}

// ── Rule-based mapping ───────────────────────────────────────────────────
function RuleMapping({ onDone }: { onDone: () => void }) {
  const plans = usePlans()
  const { sites } = useSites()
  const { d, set } = useDraft()
  const [rule, setRule] = useState({ type: '', state: '', district: '', operational: true })
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<RunResult | null>(null)
  const errors = validateMapBasics(d, plans)

  const pool = useMemo(
    () =>
      d.vertical && d.siteCategory ? sites.map(entityOf).filter((e) => e.vertical === d.vertical && e.category === d.siteCategory) : [],
    [sites, d.vertical, d.siteCategory],
  )
  const states = useMemo(() => [...new Set(pool.map((e) => e.state))].sort(), [pool])
  const types = useMemo(() => [...new Set(pool.map((e) => e.site.siteType))].sort(), [pool])
  const districts = useMemo(
    () => [...new Set(pool.filter((e) => !rule.state || e.state === rule.state).map((e) => e.city))].sort(),
    [pool, rule.state],
  )
  const matched = pool.filter(
    (e) =>
      (!rule.type || e.site.siteType === rule.type) &&
      (!rule.state || e.state === rule.state) &&
      (!rule.district || e.city === rule.district) &&
      (!rule.operational || e.site.operational),
  )
  const ruleText = [
    `Vertical = ${d.vertical || '?'}`,
    `Category = ${d.siteCategory || '?'}`,
    rule.type && `Site type = ${rule.type}`,
    rule.state && `State = ${rule.state}`,
    rule.district && `District = ${rule.district}`,
    rule.operational && 'Operational only',
  ]
    .filter(Boolean)
    .join('; ')

  const apply = async () => {
    setShow(true)
    if (Object.keys(errors).length) return toast('Complete the plan, beneficiary and period first', 'error')
    if (!matched.length) return toast('No sites match this rule', 'error')
    setBusy(true)
    const r = await runMappings(
      d,
      matched.map((e) => e.site),
      'Rule-based',
      ruleText,
    )
    setBusy(false)
    if (!r.ok) return
    setResult({ title: 'Rule-based mapping result', created: r.created, skipped: r.skipped })
  }

  return (
    <>
      <Card>
        <CardHeader
          title="2. Plan"
          description="Map every site that matches a rule (e.g. all FFM sites in a state) to a plan. Each resulting mapping still goes through maker-checker."
          icon="fileText"
        />
        <div className="p-4">
          <PlanPicker d={d} set={set} errors={show ? errors : {}} />
        </div>
      </Card>
      <Card>
        <CardHeader title="3. Rule" icon="sparkles" />
        <div className="p-4">
          <div>
            <StepLabel n={4} required>
              Rule
            </StepLabel>
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-sunken px-3 py-2.5">
              <Select
                className="w-44"
                value={rule.type}
                onChange={(e: SelectEvent) => setRule((r) => ({ ...r, type: e.target.value }))}
                aria-label="Site type"
              >
                <option value="">Any site type</option>
                {types.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
              <Select
                className="w-48"
                value={rule.state}
                onChange={(e: SelectEvent) => setRule((r) => ({ ...r, state: e.target.value, district: '' }))}
                aria-label="State"
              >
                <option value="">Any state</option>
                {states.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
              <Select
                className="w-48"
                value={rule.district}
                onChange={(e: SelectEvent) => setRule((r) => ({ ...r, district: e.target.value }))}
                aria-label="District"
              >
                <option value="">Any district</option>
                {districts.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
              <label className="flex items-center gap-1.5 text-body text-ink">
                <input
                  type="checkbox"
                  className="accent-brand-600"
                  checked={rule.operational}
                  onChange={(e) => setRule((r) => ({ ...r, operational: e.target.checked }))}
                />
                Operational sites only
              </label>
            </div>
            <p className="mt-1.5 text-body text-ink-soft">
              <b>{matched.length}</b> site(s) match: <span className="text-muted">{ruleText}</span>
            </p>
            {matched.length ? (
              <p className="mt-0.5 text-caption text-muted">
                {matched
                  .slice(0, 12)
                  .map((e) => e.site.atmId)
                  .join(', ')}
                {matched.length > 12 ? ` … +${matched.length - 12} more` : ''}
              </p>
            ) : null}
          </div>
        </div>
      </Card>
      <Card>
        <CardHeader title="4. Beneficiary and period" icon="users" />
        <div className="p-4">
          <BeneficiaryAndDates d={d} set={set} errors={show ? errors : {}} n0={5} />
        </div>
      </Card>
      <div className={FORM_BAR}>
        <Button variant="danger-outline" icon="x" disabled={busy} onClick={onDone}>
          Cancel
        </Button>
        <Button icon="send" loading={busy} onClick={apply}>
          Apply rule ({matched.length})
        </Button>
      </div>
      {result ? (
        <RunResultModal
          result={result}
          onClose={() => {
            setResult(null)
            if (result.created.length) onDone()
          }}
        />
      ) : null}
    </>
  )
}

// ── Mapping register ─────────────────────────────────────────────────────
function MappingList() {
  const all = planMappingStore.use() as MappingX[]
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [vertical, setVertical] = useState('')
  const [source, setSource] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(10)
  const [rejecting, setRejecting] = useState<MappingX[] | null>(null)
  const [approving, setApproving] = useState<MappingX[] | null>(null)
  const [report, setReport] = useState<{ title: string; lines: string[] } | null>(null)
  const [deciding, setDeciding] = useState(false)

  const rows = useMemo(() => {
    const k = q.trim().toLowerCase()
    return all.filter(
      (m) =>
        (!status || mappingStatus(m) === status) &&
        (!vertical || m.vertical === vertical) &&
        (!source || (m.source ?? 'Individual') === source) &&
        (!k || `${m.id} ${m.atmId} ${m.siteId} ${m.planCode} ${m.beneficiaryName} ${m.maker}`.toLowerCase().includes(k)),
    )
  }, [all, q, status, vertical, source])
  const pageRows = rows.slice((page - 1) * size, page * size)
  const pendingRows = rows.filter((m) => m.status === 'Pending Approval')
  const allOn = pendingRows.length > 0 && pendingRows.every((m) => picked.has(m.id))
  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const toggleAll = () =>
    setPicked((s) => {
      const n = new Set(s)
      pendingRows.forEach((m) => (allOn ? n.delete(m.id) : n.add(m.id)))
      return n
    })
  const selected = all.filter((m) => picked.has(m.id) && m.status === 'Pending Approval')
  const filtered = Boolean(q || status || vertical || source)

  const idsOf = (list: MappingX[] | null) =>
    (list ?? [])
      .slice(0, 6)
      .map((m) => m.atmId)
      .join(', ') + ((list?.length ?? 0) > 6 ? ' …' : '')
  const approve = async (list: MappingX[]) => {
    if (deciding) return
    setDeciding(true)
    const r = await decideMappings(list, true)
    setDeciding(false)
    setApproving(null)
    const failed = r.failed.map((f) => `${f.m.atmId}: ${f.error}`)
    const ok = r.done
    setPicked(new Set())
    if (failed.length) setReport({ title: `${ok} approved · ${failed.length} not approved`, lines: failed })
    else toast(`${ok} mapping(s) approved`)
  }
  const confirmReject = async (reason: string) => {
    if (!rejecting) return
    setDeciding(true)
    const r = await decideMappings(rejecting, false, reason)
    setDeciding(false)
    const failed = r.failed.map((f) => `${f.m.atmId}: ${f.error}`)
    const n = r.done
    setRejecting(null)
    setPicked(new Set())
    if (failed.length) setReport({ title: `${n} rejected · ${failed.length} not rejected`, lines: failed })
    else toast(`${n} mapping(s) rejected`, 'info')
  }
  const exportCsv = () => {
    if (!rows.length) return toast('No mappings to export', 'info')
    downloadCsv(
      `plan-mappings-${todayIso()}`,
      [
        'Mapping ID',
        'ATM ID',
        'Site ID',
        'Vertical',
        'Site Category',
        'Plan Code',
        'Plan Version',
        'Beneficiary Type',
        'Beneficiary',
        'Effective From',
        'Effective To',
        'Source',
        'Rule',
        'Maker',
        'Checker',
        'Status',
        'Remarks',
      ],
      rows.map((m) => [
        m.id,
        m.atmId,
        m.siteId,
        m.vertical,
        m.siteCategory,
        m.planCode,
        `v${m.planVersion}`,
        m.beneficiaryType,
        m.beneficiaryName,
        m.effectiveFrom,
        m.effectiveTo ?? 'Open',
        m.source ?? 'Individual',
        m.rule ?? '',
        m.maker,
        m.checker ?? '',
        mappingStatus(m),
        m.remarks ?? '',
      ]),
    )
    toast(`${rows.length} mapping(s) exported`)
  }
  const reset = () => {
    setQ('')
    setStatus('')
    setVertical('')
    setSource('')
    setPage(1)
  }

  return (
    <Card className={`flex min-h-0 flex-1 flex-col overflow-hidden ${CRISP_CARD} [&_.scrollbar-thin]:no-hscrollbar`}>
      <CardHeader
        title="Mapping list"
        description={`${all.filter((m) => m.status === 'Pending Approval').length} waiting for approval`}
        icon="list"
      />
      <ListBar
        className="border-t"
        count={rows.length}
        of={all.length}
        noun={['mapping', 'mappings']}
        view={
          <Select
            className="w-40 shrink-0"
            value={status}
            onChange={(e: SelectEvent) => {
              setStatus(e.target.value)
              setPage(1)
            }}
            aria-label="Status"
          >
            <option value="">All status</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        }
        search={{
          value: q,
          onChange: (v: string) => {
            setQ(v)
            setPage(1)
          },
          placeholder: 'Search ATM, site, plan, beneficiary',
          label: 'Search mappings',
        }}
      >
        <FiltersButton
          count={[vertical, source].filter(Boolean).length}
          onReset={() => {
            setVertical('')
            setSource('')
            setPage(1)
          }}
        >
          <FilterField label="Business vertical">
            <Select
              value={vertical}
              onChange={(e: SelectEvent) => {
                setVertical(e.target.value)
                setPage(1)
              }}
              aria-label="Vertical"
            >
              <option value="">All business verticals</option>
              {VERTICALS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          </FilterField>
          <FilterField label="Source">
            <Select
              value={source}
              onChange={(e: SelectEvent) => {
                setSource(e.target.value)
                setPage(1)
              }}
              aria-label="Source"
            >
              <option value="">All sources</option>
              {SOURCES.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          </FilterField>
        </FiltersButton>
        {filtered ? (
          <Button className="shrink-0" variant="edit-outline" size="sm" icon="refresh" onClick={reset}>
            Reset
          </Button>
        ) : null}
        <Button className="shrink-0" variant="secondary" size="sm" icon="download" onClick={exportCsv}>
          Export CSV
        </Button>
      </ListBar>
      {selected.length ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-brand-50 px-3 py-2 text-body">
          <b>{selected.length}</b> pending mapping(s) selected
          <span className="flex-1" />
          <Button variant="danger-outline" size="sm" icon="x" disabled={deciding} onClick={() => setRejecting(selected)}>
            Reject selected
          </Button>
          <Button variant="success-outline" size="sm" icon="check" loading={deciding} onClick={() => setApproving(selected)}>
            Approve selected
          </Button>
        </div>
      ) : null}
      <DataTable
        numberFrom={(page - 1) * size}
        rows={pageRows}
        rowKey={(m: MappingX) => m.id}
        minWidth={1400}
        empty={
          <EmptyState
            icon={filtered ? 'search' : 'mapPin'}
            title={all.length ? 'No mappings match the filters.' : 'No site mappings yet. Use + Add mapping to map a site.'}
          />
        }
        columns={[
          {
            key: 'sel',
            header: (
              <input
                type="checkbox"
                className="accent-brand-600"
                checked={allOn}
                onChange={toggleAll}
                disabled={!pendingRows.length}
                aria-label="Select all pending"
              />
            ),
            cell: (m: MappingX) =>
              m.status === 'Pending Approval' ? (
                <input
                  type="checkbox"
                  className="accent-brand-600"
                  checked={picked.has(m.id)}
                  onChange={() => toggle(m.id)}
                  aria-label={`Select ${m.atmId}`}
                />
              ) : null,
          },
          {
            key: 'sn',
            header: 'S.N.',
            cell: (m: MappingX) => <span className="text-muted tabular-nums">{(page - 1) * size + pageRows.indexOf(m) + 1}</span>,
          },
          { key: 'atm', header: 'ATM ID', cell: (m: MappingX) => <span className="font-medium whitespace-nowrap">{m.atmId}</span> },
          { key: 'site', header: 'Site ID', cell: (m: MappingX) => <span className="whitespace-nowrap">{m.siteId}</span> },
          { key: 'v', header: 'Vertical', cell: (m: MappingX) => <span className="whitespace-nowrap">{m.vertical}</span> },
          { key: 'cat', header: 'Site category', cell: (m: MappingX) => m.siteCategory },
          {
            key: 'plan',
            header: 'Plan',
            cell: (m: MappingX) => (
              <Link to={`/finance/payouts/plans/${m.planCode}?v=${m.planVersion}`} className="font-medium text-brand-700 hover:underline">
                {m.planCode}
              </Link>
            ),
          },
          { key: 'ver', header: 'Version', cell: (m: MappingX) => `v${m.planVersion}` },
          {
            key: 'ben',
            header: 'Beneficiary',
            cell: (m: MappingX) => (
              <span className="block max-w-56 truncate" title={`${m.beneficiaryType} · ${m.beneficiaryName}`}>
                <b className="font-semibold">{m.beneficiaryType}</b> · {m.beneficiaryName}
              </span>
            ),
          },
          {
            key: 'from',
            header: 'Effective from',
            cell: (m: MappingX) => <span className="whitespace-nowrap">{fmtDate(m.effectiveFrom)}</span>,
          },
          {
            key: 'to',
            header: 'Effective to',
            cell: (m: MappingX) => <span className="whitespace-nowrap">{m.effectiveTo ? fmtDate(m.effectiveTo) : 'Open'}</span>,
          },
          { key: 'src', header: 'Source', cell: (m: MappingX) => <span title={m.rule}>{m.source ?? 'Individual'}</span> },
          { key: 'maker', header: 'Maker', cell: (m: MappingX) => <span className="whitespace-nowrap">{m.maker}</span> },
          { key: 'checker', header: 'Checker', cell: (m: MappingX) => <span title={m.remarks}>{m.checker ?? '—'}</span> },
          { key: 'st', header: 'Status', cell: (m: MappingX) => <Status value={mappingStatus(m)} /> },
          {
            key: 'act',
            header: 'Actions',
            ...PIN_ACTIONS,
            cell: (m: MappingX) => {
              if (m.status !== 'Pending Approval') return <span className="text-caption text-muted">—</span>
              const block = mappingApprovalBlock(m)
              return (
                <span className="flex gap-1">
                  <Button
                    variant="success-outline"
                    size="sm"
                    icon="check"
                    disabled={!!block || deciding}
                    title={block ?? 'Approve'}
                    aria-label={`Approve ${m.atmId}`}
                    onClick={() => setApproving([m])}
                  >
                    Approve
                  </Button>
                  <Button
                    variant="danger-outline"
                    size="sm"
                    icon="x"
                    title="Reject"
                    aria-label={`Reject ${m.atmId}`}
                    disabled={deciding}
                    onClick={() => setRejecting([m])}
                  >
                    Reject
                  </Button>
                </span>
              )
            },
          },
        ]}
      />
      {rows.length ? (
        <Pagination
          page={page}
          limit={size}
          total={rows.length}
          onPage={setPage}
          onLimit={(n: number) => {
            setSize(n)
            setPage(1)
          }}
          limits={[10, 25, 50, 100]}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(approving)}
        tone="primary"
        title={`Approve ${approving?.length ?? 0} mapping(s)?`}
        description={idsOf(approving)}
        confirmLabel="Approve"
        busy={deciding}
        onClose={() => setApproving(null)}
        onConfirm={() => approving && void approve(approving)}
      />
      <ReasonDialog
        open={Boolean(rejecting)}
        title={`Reject ${rejecting?.length ?? 0} mapping(s)?`}
        description={idsOf(rejecting)}
        confirmLabel="Reject"
        tone="danger"
        minLength={5}
        maxLength={300}
        busy={deciding}
        onClose={() => setRejecting(null)}
        onConfirm={confirmReject}
      />
      <Modal
        open={Boolean(report)}
        size="lg"
        title={report?.title ?? ''}
        onClose={() => setReport(null)}
        footer={
          <Button icon="check" onClick={() => setReport(null)}>
            OK
          </Button>
        }
      >
        <ul className="list-disc space-y-1 pl-5 text-body text-ink-soft">
          {report?.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </Modal>
    </Card>
  )
}
