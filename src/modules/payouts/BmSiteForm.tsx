// /finance/business-model/sites/new and /:code: map a BM site / view and decide a mapping. Same as the current
// form: ATM search in Site Master (BM sites only, suggestions of unmapped BM ATMs), auto site ID / city, active BM
// categories only, business model, status, map to MF (Super MF from the hierarchy) or direct Super MF; franchisee
// mapping is refused; effective dates with overlap check; agreement upload; drafts; maker-checker approve / reject
// (not the maker, Approve right); mapping history. API mode: new mappings go to the server, an existing mapping can
// only change Active / Inactive there (same as the current app). Success is shown only after the server accepted.
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from '@/lib/toast'
import type { FileValue } from '@/components/ui/Form'
import { apiBmSiteStatus, apiCreateBmSite, apiDecideBmSite, apiEnabled, fileBlock } from '@/data/payoutApi'
import { useFranchises } from '@/data/franchises'
import { siteByAtm, useNetwork, useSites } from '@/data/network'
import { businessStore, logPayout, nowIso, useBusiness, type BmSite } from '@/data/payout'
import {
  FRANCHISEE_BM_REJECTION,
  checkerBlock,
  clearDraft,
  eligibleEntities,
  getDraft,
  metaOf,
  saveDraft,
  touchMeta,
  useBmLocal,
} from './business/bmStore'
import { Timeline } from '@/ds/Timeline'
import { FORM_BAR, Alert, Badge, Button, Card, CardHeader, EmptyState, Field, Input, LinkButton, Loading } from '@/ds/ui'
import { BmFrame } from './bm'
import { Status, dateTime, useFirstLoad } from './shared'
import { FIn, FSel, FileField } from './table'
import { useMasterOptions } from '@/lib/masters'
import { Fact } from '@/ds/Facts'
import { currentUserName } from '@/lib/auth'

type Level = 'MF' | 'SMF' | 'Franchisee'
type Form = {
  atmId: string
  siteId: string
  city: string
  state: string
  category: string
  level: Level
  mfId: string
  smfId: string
  franchiseeId: string
  businessModel: string
  effectiveFrom: string
  effectiveTo: string
  agreement: FileValue
  status: 'Active' | 'Inactive'
}
const EMPTY: Form = {
  atmId: '',
  siteId: '',
  city: '',
  state: '',
  category: '',
  level: 'MF',
  mfId: '',
  smfId: '',
  franchiseeId: '',
  businessModel: '',
  effectiveFrom: '',
  effectiveTo: '',
  agreement: null,
  status: 'Active',
}
const LIST = '/finance/business-model/sites'

export default function BmSiteFormRoute() {
  const { code } = useParams()
  const b = useBusiness()
  const loading = useFirstLoad()
  const existing = code ? b.bmSites.find((s) => s.code === code) : undefined
  if (code && !existing)
    return (
      <BmFrame title={loading ? 'Loading BM site…' : 'BM site not found'} breadcrumbs={[{ label: 'BM sites', to: LIST }]}>
        {loading ? (
          <Loading />
        ) : (
          <Card>
            <EmptyState
              icon="search"
              title={`No BM site with code ${code}`}
              action={
                <LinkButton icon="list" to={LIST} variant="brand-outline" size="sm">
                  Back to BM sites
                </LinkButton>
              }
            />
          </Card>
        )}
      </BmFrame>
    )
  return <BmSiteForm key={code ?? 'new'} code={code} existing={existing} />
}

function BmSiteForm({ code, existing }: { code?: string; existing?: BmSite }) {
  const isNew = !code
  const navigate = useNavigate()
  const b = useBusiness()
  const net = useNetwork()
  const frs = useFranchises()
  const local = useBmLocal()
  const ents = useMemo(() => eligibleEntities(net, frs), [net, frs])
  const draftKey = isNew ? 'site-new' : `site-${code}`

  const [f, setF] = useState<Form>(() => {
    const d = getDraft<Form>(draftKey)
    if (d) return d
    if (!existing) return EMPTY
    const mf = ents.mfs.find((m) => m.name === existing.mf)
    const smf = ents.smfs.find((m) => m.name === existing.superMf)
    return {
      atmId: existing.atmId,
      siteId: existing.siteId,
      city: existing.city,
      state: existing.state,
      category: existing.category,
      level: mf ? 'MF' : 'SMF',
      mfId: mf?.id ?? '',
      smfId: smf?.id ?? '',
      franchiseeId: '',
      businessModel: existing.businessModel,
      effectiveFrom: existing.effectiveFrom,
      effectiveTo: existing.effectiveTo ?? '',
      agreement: existing.agreement ? { name: existing.agreement, size: 245760 } : null,
      status: existing.status,
    }
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [atmQuery, setAtmQuery] = useState(f.atmId)
  const [busy, setBusy] = useState('')
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }))

  const mfSel = ents.mfs.find((m) => m.id === f.mfId)
  const derivedSmf = f.level === 'MF' ? (mfSel?.parentSmf ?? '') : (ents.smfs.find((s) => s.id === f.smfId)?.name ?? '')
  const activeCats = b.bmCategories.filter((c) => c.status === 'Active' || c.code === f.category)
  // Masters: 'bmBusinessModels' (admin-editable) plus the models the BM categories use
  const masterModels = useMasterOptions('bmBusinessModels', {
    current: existing?.businessModel,
    fallback: ['Owned & Operated', 'Partner Operated'],
  }).options
  const models = useMemo(
    () => [...new Set([...masterModels.map((m) => m.value), ...b.bmCategories.map((c) => c.businessModel)])],
    [masterModels, b.bmCategories],
  )
  const siteState = useSites()
  const suggestions = useMemo(() => {
    const mapped = new Set(b.bmSites.filter((s) => s.approval !== 'Rejected').map((s) => s.atmId))
    return siteState.sites
      .filter((s) => s.siteType === 'BM' && !mapped.has(s.atmId))
      .slice(0, 50)
      .map((s) => s.atmId)
  }, [b.bmSites, siteState.sites])

  const searchAtm = () => {
    const atm = atmQuery.trim()
    if (!atm) return setErrors((e) => ({ ...e, atmId: 'Enter an ATM ID to search' }))
    const s = siteByAtm(atm)
    if (!s) {
      setErrors((e) => ({ ...e, atmId: `ATM ID ${atm} was not found in Site Master` }))
      setF((x) => ({ ...x, atmId: '', siteId: '', city: '', state: '' }))
      return
    }
    if (s.siteType !== 'BM') {
      setErrors((e) => ({
        ...e,
        atmId: `ATM ${s.atmId} is a ${s.siteType} site in Site Master — only Business Model (BM) sites can be mapped in this vertical.`,
      }))
      setF((x) => ({ ...x, atmId: '', siteId: '', city: '', state: '' }))
      return
    }
    setErrors((e) => ({ ...e, atmId: '' }))
    setF((x) => ({ ...x, atmId: s.atmId, siteId: s.siteId, city: s.district, state: s.state }))
  }

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {}
    if (!f.atmId) e.atmId = 'Search and select an ATM ID from Site Master'
    if (!f.category) e.category = 'Select a BM site category'
    else if (!b.bmCategories.some((c) => c.code === f.category && c.status === 'Active')) e.category = 'Category is inactive'
    if (f.level === 'Franchisee') e.level = FRANCHISEE_BM_REJECTION
    if (f.level === 'MF' && !f.mfId) e.mfId = 'Select an eligible Master Franchise'
    if (f.level === 'SMF' && !f.smfId) e.smfId = 'Select an eligible Super Master Franchise'
    if (!f.businessModel) e.businessModel = 'Select the business model'
    if (!f.effectiveFrom) e.effectiveFrom = 'Effective from date is required'
    if (f.effectiveTo && f.effectiveFrom && f.effectiveTo < f.effectiveFrom)
      e.effectiveTo = 'Effective to must be on or after effective from'
    if (!f.agreement) e.agreement = 'Upload the supporting agreement'
    if (f.atmId && f.effectiveFrom) {
      const end = (d: string | null | undefined) => d || '9999-12-31'
      const clash = b.bmSites.find(
        (s) =>
          s.code !== code &&
          s.atmId === f.atmId &&
          s.approval !== 'Rejected' &&
          s.status === 'Active' &&
          s.effectiveFrom <= end(f.effectiveTo) &&
          f.effectiveFrom <= end(s.effectiveTo),
      )
      if (clash) e.atmId = `ATM ${f.atmId} already has an active BM mapping (${clash.code}) for an overlapping period`
    }
    if (isNew && !e.agreement) {
      const block = fileBlock(f.agreement)
      if (block) e.agreement = block
    }
    return Object.fromEntries(Object.entries(e).filter(([, v]) => v))
  }

  const onSubmit = async () => {
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length) {
      toast(e.level ?? 'Please fix the highlighted fields', 'error')
      return
    }
    const mfName = f.level === 'MF' ? (mfSel?.name ?? '') : '—'
    const next: Omit<BmSite, 'code'> = {
      atmId: f.atmId,
      siteId: f.siteId,
      category: f.category,
      superMf: derivedSmf || '—',
      mf: mfName,
      businessModel: f.businessModel,
      effectiveFrom: f.effectiveFrom,
      effectiveTo: f.effectiveTo || null,
      agreement: f.agreement?.name,
      approval: 'Pending',
      status: f.status,
      city: f.city,
      state: f.state,
    }
    if (isNew) {
      const max = b.bmSites.reduce((m, s) => Math.max(m, Number(s.code.replace(/\D/g, '')) || 0), 200)
      const newCode = `BMS-${max + 1}`
      businessStore.set((s) => ({ ...s, bmSites: [{ code: newCode, ...next }, ...s.bmSites] }))
      touchMeta('siteMeta', newCode, 'Mapping created', `${f.atmId} → ${mfName !== '—' ? `MF ${mfName}` : `Super MF ${derivedSmf}`}`)
      logPayout({
        by: currentUserName(),
        area: 'BM Site Master',
        ref: newCode,
        action: 'Mapping created (pending approval)',
        after: `${f.atmId} / ${mfName} / ${derivedSmf}`,
      })
      clearDraft(draftKey)
      if (apiEnabled) {
        setBusy('submit')
        const ok = await apiCreateBmSite({
          atmId: f.atmId,
          category: f.category,
          mfId: f.level === 'MF' ? f.mfId || undefined : undefined,
          superMfId: f.level === 'SMF' ? f.smfId || undefined : undefined,
          effectiveFrom: f.effectiveFrom,
          effectiveTo: f.effectiveTo || null,
          agreementFileId: f.agreement?.fileId,
        })
        setBusy('')
        if (!ok) return
        toast('BM site submitted for approval')
        navigate(LIST)
        return
      }
      toast(`BM site ${newCode} submitted for approval`)
      navigate(`${LIST}/${newCode}`)
      return
    }
    if (!existing) return
    if (apiEnabled) {
      // the backend only supports the Active / Inactive status change on an existing BM site mapping
      if (f.status === existing.status) {
        toast('Editing an existing BM site mapping is not supported by the server — reject it and create a new mapping.', 'error')
        return
      }
      setBusy('submit')
      const ok = await apiBmSiteStatus(existing.code, f.status, 'Status changed from the BM site form')
      setBusy('')
      if (ok) toast(`${existing.code} is now ${f.status}`)
      return
    }
    const changed = (Object.keys(next) as (keyof typeof next)[]).filter(
      (k) => k !== 'approval' && String(next[k] ?? '') !== String(existing[k] ?? ''),
    )
    if (!changed.length) {
      toast('No changes to submit', 'info')
      return
    }
    const detail = changed.map((k) => `${k}: ${existing[k] ?? '—'} → ${next[k] ?? '—'}`).join('; ')
    businessStore.set((s) => ({ ...s, bmSites: s.bmSites.map((x) => (x.code === existing.code ? { ...x, ...next } : x)) }))
    touchMeta('siteMeta', existing.code, 'Mapping changed — re-submitted for approval', detail, {
      checker: undefined,
      checkedAt: undefined,
    })
    logPayout({
      by: currentUserName(),
      area: 'BM Site Master',
      ref: existing.code,
      action: 'Mapping changed',
      before: changed.map((k) => `${k}=${existing[k] ?? ''}`).join(', '),
      after: changed.map((k) => `${k}=${next[k] ?? ''}`).join(', '),
    })
    clearDraft(draftKey)
    toast(`${existing.code} updated and sent for approval`)
  }

  const meta = existing ? metaOf(local, 'siteMeta', existing.code) : undefined
  const block = meta ? checkerBlock(meta.maker) : null
  const decide = async (decision: 'Approved' | 'Rejected') => {
    if (!existing || !meta) return
    if (block) return toast(block, 'error')
    businessStore.set((s) => ({ ...s, bmSites: s.bmSites.map((x) => (x.code === existing.code ? { ...x, approval: decision } : x)) }))
    touchMeta('siteMeta', existing.code, decision, undefined, { checker: currentUserName(), checkedAt: nowIso() })
    logPayout({ by: currentUserName(), area: 'BM Site Master', ref: existing.code, action: `Mapping ${decision.toLowerCase()}` })
    if (apiEnabled) {
      setBusy(decision)
      const ok = await apiDecideBmSite(existing.code, decision === 'Approved', decision === 'Rejected' ? 'Rejected by checker' : '')
      setBusy('')
      if (!ok) return
    }
    toast(`${existing.code} ${decision.toLowerCase()}`, decision === 'Approved' ? 'success' : 'info')
  }

  return (
    <BmFrame
      title={isNew ? 'Map BM site' : `BM site ${existing?.code}`}
      breadcrumbs={[{ label: 'BM sites', to: LIST }]}
      meta={existing ? <Status value={existing.approval} /> : null}
      sub="BM site mapping — business vertical: Business Model."
    >
      <datalist id="bm-unmapped-atms">
        {suggestions.map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
      <Card className="overflow-hidden">
        <CardHeader title="1. Site details" description="ATM ID is searched from Site Master; Site ID is fetched automatically." />
        <div className="grid gap-3 p-4 md:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
          <Field label="ATM ID" required error={errors.atmId}>
            <div className="flex gap-2">
              <Input
                value={atmQuery}
                invalid={Boolean(errors.atmId)}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAtmQuery(e.target.value)}
                onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && searchAtm()}
                placeholder="Search ATM ID"
                list="bm-unmapped-atms"
                aria-label="ATM ID"
              />
              <Button variant="secondary" icon="search" onClick={searchAtm}>
                Search
              </Button>
            </div>
          </Field>
          <Fact label="Site ID (auto)" value={f.siteId || '—'} />
          <Fact label="City / State" value={f.city ? `${f.city}, ${f.state}` : '—'} />
          <Fact label="Business vertical" value={<Badge tone="brand">Business Model</Badge>} />
          <Fact label="BM site code" value={existing?.code ?? 'Auto-generated on submit'} />
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="2. Mapping" description="BM Category Master and eligible MF / Super MF entities only." />
        <div className="space-y-4 p-4">
          <div className="grid gap-3 md:grid-cols-3">
            <FSel
              label="BM site category"
              required
              value={f.category}
              error={errors.category}
              onChange={(v) => {
                const c = b.bmCategories.find((x) => x.code === v)
                setF((x) => ({ ...x, category: v, businessModel: x.businessModel || c?.businessModel || '' }))
              }}
              options={activeCats.map((c) => ({ value: c.code, label: `${c.code} · ${c.name}` }))}
              all="Select"
              hint="BM Category Master only — Franchise categories are not offered."
            />
            <FSel
              label="Business model"
              required
              value={f.businessModel}
              error={errors.businessModel}
              onChange={(v) => set('businessModel', v)}
              options={models}
              all="Select"
            />
            <FSel
              label="Site status"
              required
              value={f.status}
              onChange={(v) => set('status', (v || 'Active') as Form['status'])}
              options={['Active', 'Inactive']}
              all={null}
            />
          </div>
          <Field label="Map to" required>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Map to">
              {(
                [
                  ['MF', 'Master franchise'],
                  ['SMF', 'Super master franchise (direct)'],
                  ['Franchisee', 'Franchisee'],
                ] as [Level, string][]
              ).map(([k, l]) => (
                <Button
                  key={k}
                  role="radio"
                  aria-checked={f.level === k}
                  variant={f.level === k ? 'primary' : 'secondary'}
                  onClick={() => {
                    setF((x) => ({ ...x, level: k, franchiseeId: '' }))
                    setErrors((e) => ({ ...e, level: k === 'Franchisee' ? FRANCHISEE_BM_REJECTION : '' }))
                  }}
                >
                  {l}
                </Button>
              ))}
            </div>
          </Field>
          {errors.level ? <Alert tone="error">{errors.level}</Alert> : null}
          <div className="grid gap-3 md:grid-cols-3">
            {f.level === 'MF' ? (
              <>
                <FSel
                  label="Master franchise"
                  required
                  value={f.mfId}
                  error={errors.mfId}
                  onChange={(v) => set('mfId', v)}
                  options={ents.mfs.map((m) => ({ value: m.id, label: `${m.name} (${m.code})` }))}
                  all="Select"
                  hint="Active MFs from the franchise network."
                />
                <Fact label="Super MF (from hierarchy)" value={derivedSmf || 'None — MF reports directly to Dexter India'} />
              </>
            ) : null}
            {f.level === 'SMF' ? (
              <FSel
                label="Super master franchise"
                required
                value={f.smfId}
                error={errors.smfId}
                onChange={(v) => set('smfId', v)}
                options={ents.smfs.map((m) => ({ value: m.id, label: `${m.name} (${m.code})` }))}
                all="Select"
              />
            ) : null}
            {f.level === 'Franchisee' ? (
              <FSel
                label="Franchisee"
                value={f.franchiseeId}
                onChange={(v) => {
                  set('franchiseeId', v)
                  if (v) setErrors((e) => ({ ...e, level: FRANCHISEE_BM_REJECTION }))
                }}
                options={ents.franchisees.map((m) => ({ value: m.id, label: `${m.name} (${m.code})` }))}
                all="Select"
                error={FRANCHISEE_BM_REJECTION}
              />
            ) : null}
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="3. Validity and agreement" />
        <div className="grid gap-3 p-4 md:grid-cols-3">
          <FIn
            label="Effective from"
            required
            type="date"
            value={f.effectiveFrom}
            error={errors.effectiveFrom}
            onChange={(v) => set('effectiveFrom', v)}
          />
          <FIn
            label="Effective to"
            type="date"
            value={f.effectiveTo}
            error={errors.effectiveTo}
            min={f.effectiveFrom || undefined}
            onChange={(v) => set('effectiveTo', v)}
            hint="Leave blank for an open-ended mapping."
          />
          <FileField
            label="Supporting agreement"
            required
            value={f.agreement}
            onChange={(v) => set('agreement', v)}
            error={errors.agreement}
            entity="PayoutRecord"
            purpose="bm-site-agreement"
            accept=".pdf,.jpg,.jpeg,.png"
            maxMb={10}
          />
        </div>
      </Card>
      <div className={FORM_BAR}>
        <Button variant="secondary" icon="arrowLeft" onClick={() => navigate(LIST)} disabled={Boolean(busy)}>
          Back
        </Button>
        <Button
          variant="brand-outline"
          icon="file"
          disabled={Boolean(busy)}
          onClick={() => {
            saveDraft(draftKey, f)
            toast('Draft saved')
          }}
        >
          Save draft
        </Button>
        <Button icon="send" onClick={onSubmit} loading={busy === 'submit'} disabled={Boolean(busy) && busy !== 'submit'}>
          {isNew ? 'Submit for approval' : 'Submit changes'}
        </Button>
      </div>

      {existing && meta ? (
        <div className="grid gap-3 lg:grid-cols-[1fr_1.4fr]">
          <Card className="overflow-hidden">
            <CardHeader
              title="Approval (maker-checker)"
              description={`Maker: ${meta.maker}${meta.checker ? ` · Checker: ${meta.checker} (${dateTime(meta.checkedAt)})` : ''}`}
            />
            <div className="space-y-3 p-4">
              <div className="flex items-center gap-2 text-body">
                Current status: <Status value={existing.approval} />
              </div>
              {existing.approval === 'Pending' ? (
                <>
                  {block ? <Alert tone="warning">{block}</Alert> : null}
                  <div className="flex gap-2">
                    <Button
                      variant="success-outline"
                      icon="check"
                      disabled={Boolean(block) || Boolean(busy)}
                      loading={busy === 'Approved'}
                      onClick={() => decide('Approved')}
                    >
                      Approve
                    </Button>
                    <Button
                      variant="danger-outline"
                      icon="x"
                      disabled={Boolean(block) || Boolean(busy)}
                      loading={busy === 'Rejected'}
                      onClick={() => decide('Rejected')}
                    >
                      Reject
                    </Button>
                  </div>
                </>
              ) : (
                <p className="text-label text-muted">Any change to this mapping sends it back to Pending.</p>
              )}
            </div>
          </Card>
          <Card className="overflow-hidden">
            <CardHeader title="Mapping history" description="Previous mappings are preserved." icon="history" />
            <div className="p-4">
              {meta.history.length === 0 ? (
                <p className="text-label text-muted">Original mapping effective {existing.effectiveFrom} — no changes recorded.</p>
              ) : (
                <Timeline items={meta.history.map((h) => ({ at: h.at, by: h.by, text: h.action, detail: h.detail }))} />
              )}
            </div>
          </Card>
        </div>
      ) : null}
    </BmFrame>
  )
}
