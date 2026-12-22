// Daily CBR, mobile view (`/operations/cbr-overview/mobile`): the franchisee's daily CBR card per ATM (WLA account / Axis indent), as in
// the current page. The current page reads `mobileStore` (seeded demo rows, saved only in this browser) and never
// calls the server, so this screen is marked "Demo only". Same fields, computed values, per-card edit and save.
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { dotDate, grp } from '@/data/cbrSites'
import { MOBILE_FIELDS, mobileComputed, mobileStore, type MobileCbr } from '@/data/cbr'
import { CRISP_SCOPE, Alert, Badge, Button, Card, EmptyState, Input, PageHeader, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { onSelect } from '../shared'

type EditableKey = Exclude<keyof MobileCbr, 'id' | 'date' | 'fundingType' | 'atmId'>

function Value({ v, tone }: { v: number | null; tone?: string }) {
  if (v == null) return <span className="text-muted">—</span>
  return <span className={v < 0 ? 'text-danger-600' : tone}>{grp(v)}</span>
}

function AtmCard({ rec }: { rec: MobileCbr }) {
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<MobileCbr>(rec)
  const cur = editing ? draft : rec
  const calc = mobileComputed(cur)
  const fields = MOBILE_FIELDS[cur.fundingType]

  const save = () => {
    mobileStore.set((all) => all.map((m) => (m.id === rec.id ? draft : m)))
    setEditing(false)
    toast.success(`Daily CBR saved in this browser for ${rec.atmId} (demo, not sent to the server)`)
  }

  return (
    <Card className="overflow-hidden">
      <header className="flex items-start justify-between gap-3 bg-brand-700 px-4 py-3 text-white">
        <div>
          <div className="text-label text-white/80">Date</div>
          <div className="mt-1 text-label text-white/70">{cur.fundingType}</div>
        </div>
        <div className="flex items-center gap-2">
          {!editing ? (
            <Button
              size="sm"
              variant="ghost"
              icon="edit"
              className="text-white! hover:bg-white/10!"
              aria-label={`Edit ${rec.atmId}`}
              title="Edit"
              onClick={() => {
                setDraft(rec)
                setEditing(true)
              }}
            />
          ) : null}
          <div className="text-page font-semibold">{dotDate(cur.date)}</div>
        </div>
      </header>
      <div className="flex justify-between bg-sunken px-4 py-1.5 text-caption text-muted">
        <span>
          S.N. <span className="ml-2">Details</span>
        </span>
        <span>Value</span>
      </div>
      <ol>
        {fields.map((f, i) => {
          const highlight = f.key === 'closingWla' || f.key === 'loadingAmount'
          let value: React.ReactNode
          if (f.key === 'atmId') value = <span className="text-title font-bold text-brand-700">{cur.atmId}</span>
          else if (f.key === 'closingWla') value = <Value v={calc.closingWla} />
          else if (f.key === 'difference') value = <Value v={calc.difference} />
          else if (editing)
            value = (
              <Input
                aria-label={f.label}
                inputMode="numeric"
                className="w-28! text-right"
                value={String(draft[f.key as EditableKey])}
                placeholder="—"
                onChange={onSelect((v) => setDraft((d) => ({ ...d, [f.key]: v.replace(/[^\d]/g, '') })))}
              />
            )
          else {
            const raw = cur[f.key as EditableKey]
            value = <Value v={raw === '' ? null : Number(raw)} tone={f.key === 'loadingAmount' ? 'text-brand-700' : undefined} />
          }
          return (
            <li key={f.key} className={`flex items-start gap-3 border-t border-line px-4 py-3 ${highlight ? 'bg-brand-50/70' : ''}`}>
              <span className="w-5 shrink-0 text-label text-muted">{i + 1}</span>
              <span className={`min-w-0 flex-1 text-body leading-5 ${highlight || f.key === 'atmId' ? 'font-semibold' : ''}`}>
                {f.label}
                {f.computed ? (
                  <span className="block text-caption font-normal text-muted">
                    {f.key === 'closingWla'
                      ? 'Auto · Opening + Fund given − Withdrawal'
                      : cur.fundingType === 'WLA account'
                        ? 'Auto · Fund given by HPY − Loading amount'
                        : `Auto · (1st lot + 2nd lot = ${calc.expected == null ? '—' : grp(calc.expected)}) − Loading amount`}
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 text-right text-title leading-5 font-semibold tabular-nums">{value}</span>
            </li>
          )
        })}
      </ol>
      {editing ? (
        <div className="flex gap-2 border-t border-line px-4 py-3">
          <Button variant="danger-outline" icon="x" className="flex-1" onClick={() => setEditing(false)}>
            Cancel
          </Button>
          <Button icon="check" className="flex-1" onClick={save}>
            Save
          </Button>
        </div>
      ) : null}
    </Card>
  )
}

export default function MobileCbr() {
  const all = mobileStore.use()
  const [params, setParams] = useSearchParams()
  const dates = [...new Set(all.map((m) => m.date))].sort().reverse()
  const asked = params.get('date') ?? ''
  const date = dates.includes(asked) ? asked : (dates[0] ?? '')
  const recs = all.filter((m) => m.date === date)

  return (
    <div data-crisp-page className={`flex flex-col gap-3 pb-8 ${CRISP_SCOPE}`}>
      <PageHeader
        title="Daily CBR (mobile)"
        breadcrumbs={[
          { label: 'Operations', to: '/operations' },
          { label: 'Datewise CBR', to: '/operations/cbr-overview' },
        ]}
        meta={<Badge tone="warning">Demo only</Badge>}
        actions={
          <Select
            className="w-40!"
            value={date}
            aria-label="Date"
            onChange={onSelect((d) =>
              setParams(
                (p) => {
                  const q = new URLSearchParams(p)
                  if (d === dates[0]) q.delete('date')
                  else q.set('date', d)
                  return q
                },
                { replace: true },
              ),
            )}
          >
            {dates.map((d) => (
              <option key={d} value={d}>
                {dotDate(d)}
              </option>
            ))}
          </Select>
        }
      />
      <Alert tone="warning" title="Demo only — not saved to the server">
        This view shows sample daily CBR entries kept in this browser. Changes are saved only on this device and never reach the CBR Master.
      </Alert>
      <div className="mx-auto w-full max-w-[420px] space-y-3">
        <p className="text-label text-muted">
          {recs.length} ATM record{recs.length === 1 ? '' : 's'} on {dotDate(date) || '—'}
        </p>
        {recs.length ? (
          recs.map((r) => <AtmCard key={r.id} rec={r} />)
        ) : (
          <Card className="p-6">
            <EmptyState icon="smartphone" title="No daily CBR entries" />
          </Card>
        )}
        <p className="text-caption leading-relaxed text-muted">
          Blank values are kept as supplied, not zero. Negative differences are shown in red.
        </p>
        <p className="text-caption leading-relaxed text-muted">
          Assumed formulas, needs client confirmation: Closing balance in WLA = Opening + Fund given by HPY − Withdrawal; Loading amount
          difference = expected funding (WLA: Fund given by HPY · Axis: 1st lot + 2nd lot) − Loading amount.
        </p>
      </div>
    </div>
  )
}
