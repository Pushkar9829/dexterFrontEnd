// ALF Forecast — named "SF cash forecast" until client UAT 16.12.2026 renamed it (same screen, same records; on the CRM
// it is the "SF daily forecast" section of Operations › ALF Forecast).
// SF cash forecast (client UAT process sheet 14.12.2026: "SF Cash Forecast — Mobile App + CRM Executive"). The franchise
// enters the day's cash forecast (morning balance, dispensed, required revised indent) for its own Self Funding ATMs and
// follows the status. Same cash_forecasts record the CRM page Operations › SF Cash Forecast shows; Finance / Admin approve.
// API: GET /my/forecast/cash?kind=SF, POST /my/forecast/cash, PATCH /my/forecast/cash/:id (Draft / Rejected only),
// GET /my/forecast/cash/suggest.
import { useMemo, useState } from 'react'
import { Lightbulb, Plus, SearchX, Send, TrendingUp } from 'lucide-react'
import { apiEnabled, get, patch, post } from '@/lib/api'
import { errMsg } from '@/data/opsApi'
import { fmtDate, useMyScope } from '../data/mobileSession'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { useMasterOptions } from '@/lib/masters'
import { useActionAccess, useView } from '../nav'
import {
  MActionBar,
  MBanner,
  MButton,
  MCard,
  MEmpty,
  MField,
  MFacts,
  MHero,
  MInput,
  MList,
  MPill,
  MRow,
  MScreen,
  MSection,
  MSelect,
  MSkeleton,
  MTextarea,
  inr,
  type Tone,
} from '../ui'
import { FranchiseBar } from './ops/parts'
import { todayIso } from '@/lib/format'

const CRA = ['CMS', 'SIS', 'Writer', 'Brinks', 'Other'] as const
type Fc = {
  forecastId: string
  kind: string
  date: string
  atmId: string
  craFeasibility: string
  morningBalancePaise: number
  dispensedPaise: number
  todaysIndentPaise: number
  requiredIndentPaise: number
  reason: string
  status: 'Draft' | 'Submitted' | 'Approved' | 'Rejected'
  checkerName?: string
  checkedAt?: string
}
type Suggest = { samples: number; avgDailyDispensePaise: number; suggestedRequiredIndentPaise: number; rule: string }
const TONE: Record<Fc['status'], Tone> = { Draft: 'slate', Submitted: 'amber', Approved: 'emerald', Rejected: 'rose' }
const toPaise = (v: string) => Math.round((Number(v) || 0) * 100)
const rs = (p: number) => inr(p / 100)
const editable = (r: Fc) => r.status === 'Draft' || r.status === 'Rejected'

export default function SfForecast() {
  const { view, id, open, close } = useView<'list' | 'new' | 'edit' | 'record'>('list')
  const list = useApi(
    () => (apiEnabled ? get<{ items: Fc[] }>('/my/forecast/cash', { kind: 'SF' }) : Promise.resolve({ items: [] as Fc[] })),
    [],
  )
  const done = () => {
    list.reload()
    close()
  }
  // RBAC: entering / correcting a forecast = Forecasting · Create (legacy: every franchise user, as today)
  const canCreate = useActionAccess()('ops.forecasting', 'Create', true)
  if (view === 'new' && canCreate) return <ForecastForm onDone={done} />
  if (view === 'edit' && canCreate) {
    const row = list.data?.items.find((r) => r.forecastId === id)
    if (row && editable(row)) return <ForecastForm row={row} onDone={done} />
  }
  const rec = view === 'record' ? list.data?.items.find((r) => r.forecastId === id) : undefined
  if (rec) return <ForecastRecord r={rec} />
  return (
    <ForecastList
      rows={list.data?.items ?? null}
      loading={list.loading}
      error={list.error}
      onNew={canCreate ? () => open('new') : undefined}
      onEdit={canCreate ? (fid) => open('edit', fid) : undefined}
      onView={(fid) => open('record', fid)}
    />
  )
}

function ForecastList({
  rows,
  loading,
  error,
  onNew,
  onEdit,
  onView,
}: {
  rows: Fc[] | null
  loading: boolean
  error: string | null
  onNew?: () => void
  onEdit?: (id: string) => void
  onView: (id: string) => void
}) {
  const { sites } = useMyScope()
  const sf = sites.filter((s) => s.siteType === 'SF')
  const [atm, setAtm] = useState('')
  const shown = (rows ?? []).filter((r) => !atm || r.atmId === atm)
  const waiting = (rows ?? []).filter((r) => r.status === 'Submitted').length
  const fix = (rows ?? []).filter((r) => r.status === 'Rejected').length
  return (
    <MScreen>
      <FranchiseBar />
      <MHero
        tone="brand"
        icon={TrendingUp}
        eyebrow="Self Funding"
        title="ALF Forecast"
        subtitle={
          fix
            ? `${fix} forecast${fix > 1 ? 's' : ''} returned to you. Tap to correct and resend.`
            : waiting
              ? `${waiting} waiting for Dexter approval.`
              : 'Tell Dexter how much cash your Self Funding ATMs need.'
        }
      >
        {onNew ? (
          <MButton variant="secondary" icon={Plus} className="border-0" onClick={onNew} disabled={!apiEnabled || !sf.length}>
            New forecast
          </MButton>
        ) : null}
      </MHero>
      {!apiEnabled ? (
        <MBanner tone="info" title="Live app only">
          Forecasts are sent to the Dexter server. This demo build has no server connection.
        </MBanner>
      ) : !sf.length ? (
        <MEmpty
          icon={SearchX}
          title="No Self Funding ATMs"
          text="The cash forecast from the app is for ATMs mapped as Self Funding in the Site Master."
        />
      ) : (
        <>
          {sf.length > 1 ? (
            <MField label="ATM" htmlFor="fc-filter">
              <MSelect id="fc-filter" value={atm} onChange={(e) => setAtm(e.target.value)}>
                <option value="">All my SF ATMs ({sf.length})</option>
                {sf.map((s) => (
                  <option key={s.siteId} value={s.atmId}>
                    {s.atmId}
                  </option>
                ))}
              </MSelect>
            </MField>
          ) : null}
          <MSection title="My forecasts">
            {loading && !rows ? (
              <MSkeleton />
            ) : error ? (
              <MBanner tone="error">{error}</MBanner>
            ) : shown.length ? (
              <MList>
                {shown.map((r) => (
                  <MRow
                    key={r.forecastId}
                    icon={TrendingUp}
                    tone={TONE[r.status]}
                    title={`${r.atmId} · ${fmtDate(r.date)}`}
                    subtitle={`${r.forecastId} · required ${rs(r.requiredIndentPaise)} · balance ${rs(r.morningBalancePaise)}${r.status === 'Rejected' ? ' · tap to correct' : ''}`}
                    right={<MPill tone={TONE[r.status]}>{r.status}</MPill>}
                    onClick={() => (editable(r) && onEdit ? onEdit : onView)(r.forecastId)}
                  />
                ))}
              </MList>
            ) : (
              <MEmpty icon={TrendingUp} title="No forecasts yet" text="Tap “New forecast” to send today’s." />
            )}
          </MSection>
        </>
      )}
    </MScreen>
  )
}

/** A sent forecast, read-only (same figures as the CRM list). */
function ForecastRecord({ r }: { r: Fc }) {
  return (
    <MScreen>
      <MCard className="p-3.5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="text-[16px] font-bold text-slate-900">{r.forecastId}</span>
          <MPill tone={TONE[r.status]}>{r.status}</MPill>
        </div>
        <MFacts
          items={[
            { label: 'ATM', value: r.atmId },
            { label: 'Date', value: fmtDate(r.date) },
            { label: 'CRA feasibility', value: r.craFeasibility },
            { label: 'Morning balance', value: rs(r.morningBalancePaise) },
            { label: 'Cash dispensed', value: rs(r.dispensedPaise) },
            { label: 'Today’s indent', value: rs(r.todaysIndentPaise) },
            { label: 'Required revised indent', value: rs(r.requiredIndentPaise) },
            { label: 'Reason for revised indent', value: r.reason },
          ]}
        />
      </MCard>
    </MScreen>
  )
}

function ForecastForm({ row, onDone }: { row?: Fc; onDone: () => void }) {
  const toast = useToast()
  const { sites } = useMyScope()
  const sf = useMemo(() => sites.filter((s) => s.siteType === 'SF'), [sites])
  const rup = (p?: number) => (p == null ? '' : String(p / 100))
  const [f, setF] = useState({
    atmId: row?.atmId ?? sf[0]?.atmId ?? '',
    date: row?.date ?? todayIso(),
    cra: row?.craFeasibility ?? 'CMS',
    morning: rup(row?.morningBalancePaise),
    dispensed: rup(row?.dispensedPaise),
    indent: rup(row?.todaysIndentPaise),
    required: rup(row?.requiredIndentPaise),
    reason: row?.reason ?? '',
  })
  // Masters: 'craAgencies' (stored code, full name as label); CRA = offline fallback
  const craOptions = useMasterOptions('craAgencies', { current: row?.craFeasibility, fallback: CRA }).options
  const [hint, setHint] = useState<Suggest | null>(null)
  const [busy, setBusy] = useState<'save' | 'send' | 'suggest' | null>(null)
  const [shown, setShown] = useState(false)
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }))
  const num = (v: string) => v !== '' && Number(v) >= 0
  const errors: Record<string, string> = {}
  if (!f.atmId) errors.atmId = 'Pick your ATM'
  if (!num(f.morning)) errors.morning = 'Enter the morning balance'
  if (!num(f.dispensed)) errors.dispensed = 'Enter the cash dispensed'
  if (f.indent !== '' && !num(f.indent)) errors.indent = 'Enter a valid amount'
  if (!(Number(f.required) > 0)) errors.required = 'Required revised indent must be above zero'
  const reasonNeeded = toPaise(f.required) !== toPaise(f.indent || '0')
  if (reasonNeeded && !f.reason.trim()) errors.reason = 'Say why the revised indent differs from today’s indent'
  const err = (k: string) => (shown ? errors[k] : undefined)

  const suggest = async () => {
    setBusy('suggest')
    try {
      const s = await get<Suggest>('/my/forecast/cash/suggest', {
        atmId: f.atmId,
        date: f.date,
        ...(num(f.morning) ? { morningBalancePaise: toPaise(f.morning) } : {}),
      })
      setHint(s)
      if (s.suggestedRequiredIndentPaise > 0 && !f.required) set('required')(String(s.suggestedRequiredIndentPaise / 100))
    } catch (e) {
      toast.error('No suggestion', errMsg(e))
    } finally {
      setBusy(null)
    }
  }
  const save = async (submit: boolean) => {
    setShown(true)
    if (Object.keys(errors).length) return
    setBusy(submit ? 'send' : 'save')
    const body = {
      craFeasibility: f.cra,
      morningBalancePaise: toPaise(f.morning),
      dispensedPaise: toPaise(f.dispensed),
      todaysIndentPaise: toPaise(f.indent || '0'),
      requiredIndentPaise: toPaise(f.required),
      reason: f.reason.trim() || undefined,
      submit,
    }
    try {
      const r = row
        ? await patch<Fc>(`/my/forecast/cash/${row.forecastId}`, body)
        : await post<Fc>('/my/forecast/cash', { ...body, atmId: f.atmId, date: f.date })
      toast.success(
        submit ? 'Forecast sent' : 'Forecast saved',
        submit ? `${r.forecastId} is with Dexter for approval.` : `${r.forecastId} saved as a draft. Send it when ready.`,
      )
      onDone()
    } catch (e) {
      toast.error('Could not save the forecast', errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <MScreen>
      {row?.status === 'Rejected' ? (
        <MBanner tone="warning" title="Returned by Dexter">
          {row.checkerName ? `Rejected by ${row.checkerName}. ` : ''}Correct the figures and send it again.
        </MBanner>
      ) : null}
      <MField label="ATM (Self Funding)" required htmlFor="fc-atm" error={err('atmId')}>
        <MSelect id="fc-atm" value={f.atmId} disabled={!!row} onChange={(e) => set('atmId')(e.target.value)}>
          {sf.map((s) => (
            <option key={s.siteId} value={s.atmId}>
              {s.atmId} · {s.location}
            </option>
          ))}
        </MSelect>
      </MField>
      <div className="grid grid-cols-2 gap-3">
        <MField label="Date" required htmlFor="fc-date">
          <MInput
            id="fc-date"
            type="date"
            value={f.date}
            disabled={!!row}
            onChange={(e) => e.target.value && set('date')(e.target.value)}
          />
        </MField>
        <MField label="CRA feasibility" htmlFor="fc-cra">
          <MSelect id="fc-cra" value={f.cra} onChange={(e) => set('cra')(e.target.value)}>
            {craOptions.map((c) => (
              <option key={c.value} value={c.value} disabled={c.inactive && c.value !== f.cra}>
                {c.label}
              </option>
            ))}
          </MSelect>
        </MField>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <MField label="Morning balance ₹" required htmlFor="fc-mb" error={err('morning')}>
          <MInput
            id="fc-mb"
            type="number"
            inputMode="decimal"
            min={0}
            value={f.morning}
            invalid={!!err('morning')}
            onChange={(e) => set('morning')(e.target.value)}
          />
        </MField>
        <MField label="Cash dispensed ₹" required htmlFor="fc-disp" error={err('dispensed')}>
          <MInput
            id="fc-disp"
            type="number"
            inputMode="decimal"
            min={0}
            value={f.dispensed}
            invalid={!!err('dispensed')}
            onChange={(e) => set('dispensed')(e.target.value)}
          />
        </MField>
        <MField label="Today’s indent ₹" htmlFor="fc-ind" error={err('indent')}>
          <MInput
            id="fc-ind"
            type="number"
            inputMode="decimal"
            min={0}
            value={f.indent}
            placeholder="0"
            invalid={!!err('indent')}
            onChange={(e) => set('indent')(e.target.value)}
          />
        </MField>
        <MField label="Required revised indent ₹" required htmlFor="fc-req" error={err('required')}>
          <MInput
            id="fc-req"
            type="number"
            inputMode="decimal"
            min={1}
            value={f.required}
            invalid={!!err('required')}
            onChange={(e) => set('required')(e.target.value)}
          />
        </MField>
      </div>
      <MButton variant="soft" block icon={Lightbulb} loading={busy === 'suggest'} disabled={!f.atmId} onClick={() => void suggest()}>
        Suggest required indent
      </MButton>
      {hint ? (
        <MCard className="p-3.5">
          <MFacts
            items={[
              { label: 'Suggested indent', value: rs(hint.suggestedRequiredIndentPaise) },
              {
                label: 'Avg daily dispense',
                value: `${rs(hint.avgDailyDispensePaise)} (${hint.samples} day${hint.samples === 1 ? '' : 's'})`,
              },
            ]}
          />
          <p className="mt-2 text-[11px] text-slate-500">{hint.rule}</p>
        </MCard>
      ) : null}
      <MField
        label="Reason for revised indent"
        required={reasonNeeded}
        hint={reasonNeeded ? undefined : 'Needed when the revised indent differs from today’s indent.'}
        error={err('reason')}
      >
        <MTextarea rows={2} maxLength={500} value={f.reason} invalid={!!err('reason')} onChange={(e) => set('reason')(e.target.value)} />
      </MField>
      {shown && Object.keys(errors).length ? <MBanner tone="error">Please complete {Object.keys(errors).length} field(s).</MBanner> : null}
      <MActionBar>
        <MButton variant="secondary" loading={busy === 'save'} disabled={!!busy} onClick={() => void save(false)}>
          Save draft
        </MButton>
        <MButton block icon={Send} loading={busy === 'send'} disabled={!!busy} onClick={() => void save(true)}>
          Send forecast
        </MButton>
      </MActionBar>
    </MScreen>
  )
}
