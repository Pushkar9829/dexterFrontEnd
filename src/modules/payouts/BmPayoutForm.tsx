// /finance/business-model/payouts/new and /:id: capture or edit a BM site payout. Same rules as the current form:
// FY / month (month must fall in the FY), approved BM site live in that month, one payout per site-month, gross > 0,
// rent / other ≥ 0 and not above gross, reference, payout date not before the month, source document (uploaded
// right away in API mode), received = gross − rent − other, drafts, audit entry. The form waits for the record
// (API mode) and is keyed on the URL id so switching records never shows the previous one.
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from '@/lib/toast'
import type { FileValue } from '@/components/ui/Form'
import { apiEnabled, apiRecordBmPayout, fileBlock } from '@/data/payoutApi'
import { FY_OPTIONS, businessStore, inrP, logPayout, pid, useBusiness, type BmPayout } from '@/data/payout'
import { clearDraft, fyOf, getDraft, liveInMonth, parseRupees, rupeesInput, saveDraft, touchMeta } from './business/bmStore'
import { FORM_BAR, Badge, Button, Card, CardHeader, EmptyState, Field, LinkButton, Loading } from '@/ds/ui'
import { BmFrame } from './bm'
import { useFirstLoad } from './shared'
import { FIn, FSel, FileField } from './table'
import { Fact } from '@/ds/Facts'
import { currentUserName } from '@/lib/auth'

type Form = {
  fy: string
  month: string
  atmId: string
  gross: string
  rent: string
  other: string
  reference: string
  date: string
  document: FileValue
}
const EMPTY: Form = { fy: '2026-27', month: '', atmId: '', gross: '', rent: '0', other: '0', reference: '', date: '', document: null }
const LIST = '/finance/business-model/payouts'

export default function BmPayoutFormRoute() {
  const { id } = useParams()
  const b = useBusiness()
  const loading = useFirstLoad()
  const existing = id ? b.bmPayouts.find((p) => p.id === id) : undefined
  if (id && !existing)
    return (
      <BmFrame title={loading ? 'Loading payout…' : 'Payout not found'} breadcrumbs={[{ label: 'Site-wise payout', to: LIST }]}>
        {loading ? (
          <Loading />
        ) : (
          <Card>
            <EmptyState
              icon="search"
              title={`No BM payout with id ${id}`}
              action={
                <LinkButton icon="list" to={LIST} variant="brand-outline" size="sm">
                  Back to site-wise payout
                </LinkButton>
              }
            />
          </Card>
        )}
      </BmFrame>
    )
  return <BmPayoutForm key={id ?? 'new'} id={id} existing={existing} />
}

function BmPayoutForm({ id, existing }: { id?: string; existing?: BmPayout }) {
  const navigate = useNavigate()
  const b = useBusiness()
  const draftKey = id ? `payout-${id}` : 'payout-new'
  const [f, setF] = useState<Form>(() => {
    const d = getDraft<Form>(draftKey)
    if (d) return d
    if (!existing) return EMPTY
    return {
      fy: existing.fy,
      month: existing.month,
      atmId: existing.atmId,
      gross: rupeesInput(existing.gross),
      rent: rupeesInput(existing.rentDeductedAtSource),
      other: rupeesInput(existing.otherSourceDeductions),
      reference: existing.reference,
      date: existing.date,
      document: existing.document ? { name: existing.document, size: 184320 } : null,
    }
  })
  const [e, setE] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }))

  const site = b.bmSites.find((s) => s.atmId === f.atmId)
  const cat = b.bmCategories.find((c) => c.code === site?.category)
  const siteOptions = useMemo(
    () => b.bmSites.filter((s) => s.approval === 'Approved').map((s) => ({ value: s.atmId, label: `${s.atmId} · ${s.siteId} · ${s.mf}` })),
    [b.bmSites],
  )
  const gross = parseRupees(f.gross)
  const rent = parseRupees(f.rent || '0')
  const other = parseRupees(f.other || '0')
  const received = [gross, rent, other].every(Number.isFinite) ? gross - rent - other : NaN

  const submit = async () => {
    const err: Record<string, string> = {}
    if (!f.fy) err.fy = 'Financial year is required'
    if (!f.month) err.month = 'Payout month is required'
    else if (f.fy && fyOf(f.month) !== f.fy) err.month = `Month falls in FY ${fyOf(f.month)}, not ${f.fy}`
    if (!f.atmId) err.atmId = 'Select a BM site'
    else if (site && f.month && !liveInMonth(site, f.month)) err.atmId = `BM mapping ${site.code} is not approved / active for ${f.month}`
    if (f.atmId && f.month && b.bmPayouts.some((p) => p.id !== id && p.atmId === f.atmId && p.month === f.month))
      err.atmId = `A payout for ${f.atmId} in ${f.month} is already captured — edit that entry instead`
    if (!Number.isFinite(gross) || gross <= 0) err.gross = 'Enter a valid gross payout (max 2 decimals)'
    if (!Number.isFinite(rent) || rent < 0) err.rent = 'Enter a valid amount (0 if none)'
    if (!Number.isFinite(other) || other < 0) err.other = 'Enter a valid amount (0 if none)'
    if (Number.isFinite(received) && received < 0) err.other = 'Source deductions cannot exceed the gross payout'
    if (!f.reference.trim()) err.reference = 'Payout reference is required'
    if (!f.date) err.date = 'Payout date is required'
    else if (f.month && f.date < `${f.month}-01`) err.date = 'Payout date cannot be before the payout month'
    if (!f.document) err.document = 'Upload the source document (payout statement)'
    const docBlock = fileBlock(f.document)
    if (!err.document && docBlock) err.document = docBlock
    setE(err)
    if (Object.keys(err).length) return
    const rec: BmPayout = {
      id: existing?.id ?? pid('BMP'),
      fy: f.fy,
      month: f.month,
      atmId: f.atmId,
      gross,
      rentDeductedAtSource: rent,
      otherSourceDeductions: other,
      received,
      reference: f.reference.trim(),
      date: f.date,
      document: f.document?.name,
    }
    businessStore.set((s) => ({ ...s, bmPayouts: existing ? s.bmPayouts.map((p) => (p.id === rec.id ? rec : p)) : [rec, ...s.bmPayouts] }))
    touchMeta('payoutMeta', rec.id, existing ? 'Updated' : 'Captured', `${inrP(rec.gross)} gross / ${inrP(rec.received)} received`)
    logPayout({
      by: currentUserName(),
      area: 'BM Payout',
      ref: `${rec.atmId} ${rec.month}`,
      action: existing ? 'Payout updated' : 'Payout captured',
      before: existing ? inrP(existing.received) : undefined,
      after: inrP(rec.received),
    })
    clearDraft(draftKey)
    if (apiEnabled) {
      setBusy(true)
      const ok = await apiRecordBmPayout(rec, f.document?.fileId)
      setBusy(false)
      if (!ok) return
    }
    toast(`Payout for ${rec.atmId} (${rec.month}) saved`)
    navigate(LIST)
  }

  return (
    <BmFrame
      title={existing ? `Edit payout · ${existing.atmId}` : 'Capture BM payout'}
      breadcrumbs={[{ label: 'Site-wise payout', to: LIST }]}
      sub="Business Model payout capture. Amounts are stored in paise — no floating point."
    >
      <Card className="overflow-hidden">
        <CardHeader title="1. Period and site" />
        <div className="grid gap-3 p-4 md:grid-cols-3">
          <FSel
            label="Financial year"
            required
            value={f.fy}
            error={e.fy}
            onChange={(v) => set('fy', v)}
            options={FY_OPTIONS}
            all="Select"
          />
          <FIn label="Payout month" required type="month" value={f.month} error={e.month} onChange={(v) => set('month', v)} />
          <FSel
            label="ATM ID (approved BM sites)"
            required
            value={f.atmId}
            error={e.atmId}
            onChange={(v) => set('atmId', v)}
            options={siteOptions}
            all="Select"
          />
        </div>
        <div className="mx-4 mb-4 grid gap-3 rounded-lg border border-line bg-sunken/60 p-3 sm:grid-cols-2 lg:grid-cols-5">
          <Fact label="Site ID" value={site?.siteId ?? '—'} />
          <Fact label="Super MF" value={site?.superMf ?? '—'} />
          <Fact label="Master franchise" value={site?.mf ?? '—'} />
          <Fact label="BM site category" value={cat ? `${cat.code} · ${cat.name}` : '—'} />
          <Fact label="Vertical" value={<Badge tone="brand">Business Model</Badge>} />
        </div>
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="2. Amounts" />
        <div className="grid gap-3 p-4 md:grid-cols-4">
          <FIn label="Gross business payout (₹)" required value={f.gross} error={e.gross} onChange={(v) => set('gross', v)} />
          <FIn
            label="Rent deducted at source (₹)"
            value={f.rent}
            error={e.rent}
            onChange={(v) => set('rent', v)}
            hint="If > 0, P&L will not deduct rent again"
          />
          <FIn label="Other source deductions (₹)" value={f.other} error={e.other} onChange={(v) => set('other', v)} />
          <Field label="Actual payout received (auto)">
            <div className="flex h-8 items-center rounded-lg border border-line bg-sunken px-2.5 text-body font-semibold tabular-nums">
              {Number.isFinite(received) ? inrP(received) : '—'}
            </div>
            {Number.isFinite(rent) && rent > 0 ? (
              <Badge tone="warning" className="mt-1.5">
                Rent deducted at source
              </Badge>
            ) : null}
          </Field>
        </div>
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="3. Reference and source document" />
        <div className="grid gap-3 p-4 md:grid-cols-3">
          <FIn
            label="Payout reference"
            required
            value={f.reference}
            error={e.reference}
            onChange={(v) => set('reference', v)}
            placeholder="WLA/2026-09/ATM…"
          />
          <FIn label="Payout date" required type="date" value={f.date} error={e.date} onChange={(v) => set('date', v)} />
          <FileField
            label="Source document"
            required
            value={f.document}
            onChange={(v) => set('document', v)}
            error={e.document}
            entity="PayoutRecord"
            purpose="payout-file"
            accept=".pdf,.xlsx,.xls,.csv,.jpg,.png"
            maxMb={10}
          />
        </div>
      </Card>
      <div className={FORM_BAR}>
        <Button variant="secondary" icon="arrowLeft" onClick={() => navigate(LIST)} disabled={busy}>
          Back
        </Button>
        <Button
          variant="brand-outline"
          icon="file"
          disabled={busy}
          onClick={() => {
            saveDraft(draftKey, f)
            toast('Draft saved')
          }}
        >
          Save draft
        </Button>
        <Button icon="send" onClick={submit} loading={busy}>
          Submit
        </Button>
      </div>
    </BmFrame>
  )
}
