import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { apiEnabled, get, post } from '@/lib/api'
import { COMPANY, TEAM_LEADERS, TRANSFER_TYPES, type TransferScope, type TransferType, TIER_CODE } from '@/data/network'
import { patchTransferMeta, portExtraStore, saveTransferDraft, scopeHelp, TYPE_RULES, type TransferDraft } from './transfer/model'
import {
  FORM_BAR,
  CRISP_SCOPE,
  Alert,
  Button,
  Card,
  CardHeader,
  DetailList,
  Field,
  Input,
  Loading,
  PageHeader,
  Select,
  Textarea,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDate } from '@/lib/dates'
import { FileField, FranchisePicker, Pills, todayIso, type StoredFile } from './portability'
import { message, myName, parentText, useRights, type ApiFranchise, type ParentRef, type Tier } from './shared'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

// New transfer request (/franchise/transfers/new). Same fields, rules and endpoints as the current form
//: POST /transfers, then POST /transfers/:id/noc when the NOC is attached.
// Differences: ?fr=<frId> pre-selects the franchise (and a fitting transfer type); parties are searched on the server
// instead of from the browser's copy of the whole network; SMF scope "MF" sends the chosen MFs (memberIds) and
// "Selected Sites" sends the receiving franchise (targetFrId) so the server moves exactly what was picked.
// Drafts use the current form's draft store, so a draft saved in either form opens in the other.
// Without a backend the current form is shown unchanged.

type Kind = 'SMF' | 'MF' | 'FR' | 'Team Leader'
const TIER_OF: Record<'SMF' | 'MF' | 'FR', Tier> = { SMF: 'Super Master', MF: 'Master', FR: 'Franchise' }
/** Transfer type offered first for a franchise opened with ?fr= (the user can pick another of the same tier). */
const DEFAULT_TYPE: Record<Tier, TransferType> = { 'Super Master': 'SMF to SMF', Master: 'MF to MF', Franchise: 'FR to FR/MF' }
const tlRef = (id: string): ParentRef => ({ kind: 'Team Leader', id, name: TEAM_LEADERS.find((t) => t.id === id)?.name ?? id })
const refOf = (f: ApiFranchise): ParentRef => ({ kind: f.tier === 'Super Master' ? 'SMF' : 'MF', id: f.frId, name: f.name })
type Child = Pick<ApiFranchise, 'frId' | 'name' | 'tier' | 'code' | 'status'>
type Site = { siteId: string; atmId?: string; location?: string }
type Errors = Partial<
  Record<
    'type' | 'subject' | 'target' | 'scope' | 'reason' | 'letter' | 'emailRef' | 'effectiveDate' | 'siteIds' | 'memberIds' | 'mapping',
    string
  >
>

export default function TransferNew() {
  if (!apiEnabled) return <NeedsBackend />
  return <TransferForm />
}

function TransferForm() {
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const frParam = params.get('fr') ?? ''
  const allow = useRights('Franchise')
  const canCreate = allow('Create')
  const [requestDate] = useState(todayIso)
  const draft = portExtraStore.get().transferDraft
  const useDraft = !!draft && (!frParam || draft.subjectId === frParam)

  const [type, setType] = useState<TransferType | ''>(useDraft ? draft!.type : '')
  const [scope, setScope] = useState<TransferScope | ''>(useDraft ? draft!.scope : '')
  const [subject, setSubject] = useState<ApiFranchise | null>(null)
  const [tlId, setTlId] = useState('')
  const [target, setTarget] = useState<ApiFranchise | null>(null)
  const [targetTl, setTargetTl] = useState('')
  const [memberIds, setMemberIds] = useState<string[]>(useDraft ? draft!.memberIds : [])
  const [siteIds, setSiteIds] = useState<string[]>(useDraft ? draft!.siteIds : [])
  const [reason, setReason] = useState(useDraft ? draft!.reason : '')
  const [noc, setNoc] = useState<StoredFile>(useDraft ? (draft!.noc as StoredFile) : null)
  const [letter, setLetter] = useState<StoredFile>(useDraft ? (draft!.letter as StoredFile) : null)
  const [supporting, setSupporting] = useState<StoredFile>(useDraft ? (draft!.supporting as StoredFile) : null)
  const [emailRef, setEmailRef] = useState(useDraft ? draft!.emailRef : '')
  const [correspondence, setCorrespondence] = useState(useDraft ? draft!.correspondence : '')
  const [effectiveDate, setEffectiveDate] = useState(useDraft ? draft!.effectiveDate : '')
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const clear = (...k: (keyof Errors)[]) =>
    setErrors((e) => ({ ...e, ...Object.fromEntries(k.map((x) => [x, undefined])), mapping: undefined }))

  // Pre-fill: ?fr= (or the draft's subject / target) → load those franchises once.
  const initial = useApi(async () => {
    const subjectId = frParam || (useDraft ? draft!.subjectId : '')
    const targetId = useDraft ? draft!.targetId : ''
    const isTl = (id: string) => TEAM_LEADERS.some((t) => t.id === id)
    const load = (id: string) =>
      id && !isTl(id) && id !== COMPANY.id
        ? get<ApiFranchise>(`/franchises/${encodeURIComponent(id)}`).catch(() => null)
        : Promise.resolve(null)
    const [s, t] = await Promise.all([load(subjectId), load(targetId)])
    if (isTl(subjectId)) setTlId(subjectId)
    if (s) {
      setSubject(s)
      if (frParam && !useDraft) {
        const pick = DEFAULT_TYPE[s.tier]
        setType(pick)
        setScope(TYPE_RULES[pick].scopes[0]!)
      }
      if (frParam && s.status === 'Exited') toast.error('This franchise has exited', 'An exited franchise cannot be transferred.')
    } else if (frParam) toast.error('Franchise not found', `${frParam} could not be loaded; pick the franchise below.`)
    if (t) setTarget(t)
    if (isTl(targetId)) setTargetTl(targetId)
    return true
  }, [])

  const rules = type ? TYPE_RULES[type] : null
  const subjectKind = rules?.subject as Kind | undefined
  const subjectId = subjectKind === 'Team Leader' ? tlId : (subject?.frId ?? '')
  const selectedSites = scope === 'Selected Sites'
  // Current parent of what moves (as the current form): SMF / TL → itself; MF + whole network → itself; else the subject's parent.
  const current: ParentRef | null = !subjectId
    ? null
    : subjectKind === 'Team Leader'
      ? tlRef(tlId)
      : subject && (subjectKind === 'SMF' || (subjectKind === 'MF' && scope === 'Entire Network'))
        ? refOf(subject)
        : (subject?.parent ?? null)
  const targetKind = rules?.target
  const next: ParentRef | null = selectedSites
    ? target
      ? { kind: 'Company', id: target.frId, name: target.name }
      : null
    : targetKind === 'Company'
      ? COMPANY
      : targetKind === 'Team Leader'
        ? targetTl
          ? tlRef(targetTl)
          : null
        : target
          ? refOf(target)
          : null

  const children = useApi(
    () =>
      subject && (subjectKind === 'SMF' || subjectKind === 'MF')
        ? get<{ items: Child[] }>(`/franchises/${encodeURIComponent(subject.frId)}/children`).then((r) =>
            r.items.filter((c) => c.status !== 'Exited'),
          )
        : Promise.resolve([] as Child[]),
    [subject?.frId, subjectKind],
  )
  const sites = useApi(
    () =>
      selectedSites && subject && subjectKind === 'FR'
        ? get<Page<Site>>('/sites', { frId: subject.frId, limit: 200 }).then((r) => r.items)
        : Promise.resolve([] as Site[]),
    [selectedSites, subject?.frId, subjectKind],
  )
  // SMF above the current / new parent (mapping view of the current form).
  const smfOf = (p: ParentRef | null) => (p?.kind === 'SMF' ? p.id : '')
  const curMf = current?.kind === 'MF' ? current : null
  const curMfRec = useApi(
    () => (curMf ? get<ApiFranchise>(`/franchises/${encodeURIComponent(curMf.id)}`).catch(() => null) : Promise.resolve(null)),
    [curMf?.id],
  )
  const newMfRec = next?.kind === 'MF' ? target : null

  const pickType = (t: TransferType) => {
    const r = TYPE_RULES[t]
    setType(t)
    setScope(r.scopes[0]!)
    // keep the franchise when the new type moves the same tier
    if (r.subject === 'Team Leader' || !subject || TIER_CODE[subject.tier] !== r.subject) setSubject(null)
    if (r.subject !== 'Team Leader') setTlId('')
    setTarget(null)
    setTargetTl('')
    setMemberIds([])
    setSiteIds([])
    setErrors({})
  }
  const pickScope = (s: TransferScope) => {
    setScope(s)
    setMemberIds([])
    setSiteIds([])
    if (s === 'Selected Sites' || scope === 'Selected Sites') setTarget(null)
    clear('scope', 'siteIds', 'memberIds')
  }
  const toggle = (list: string[], set: (v: string[]) => void, v: string) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

  const validate = async (): Promise<Errors> => {
    const e: Errors = {}
    if (!type) e.type = 'Select the transfer type'
    if (!subjectId) e.subject = 'Select who is being transferred'
    else if (subject?.status === 'Exited') e.subject = 'This franchise has exited and cannot be transferred'
    if (!next) e.target = selectedSites ? 'Select the franchise that receives the sites' : 'Select the new parent'
    if (!scope) e.scope = 'Select the transfer scope'
    if (reason.trim().length < 3) e.reason = 'Transfer reason is required'
    if (!letter) e.letter = 'Request letter is required'
    if (!emailRef.trim()) e.emailRef = 'Email reference is required'
    if (!effectiveDate) e.effectiveDate = 'Effective date is required'
    else if (effectiveDate < requestDate) e.effectiveDate = 'Effective date cannot be before the request date'
    if (current && next && !selectedSites && current.id === next.id)
      e.mapping = 'Current parent and new parent are the same — choose a different new parent.'
    if (selectedSites && subject && target && subject.frId === target.frId)
      e.mapping = 'The sites already belong to this franchise — choose a different receiving franchise.'
    if (selectedSites && siteIds.length === 0) e.siteIds = 'Select at least one site'
    if (subjectKind === 'SMF' && scope === 'MF' && memberIds.length === 0) e.memberIds = 'Select at least one MF'
    const movesNetwork = subjectKind === 'SMF' ? scope !== 'MF' : subjectKind === 'MF' && scope === 'Entire Network'
    if (!e.mapping && movesNetwork && children.data && children.data.length === 0)
      e.mapping = 'Nothing would move — this party has no active network for the selected scope.'
    if (subjectId && !e.subject) {
      const open = (await get<Page<{ transferId: string; status: string }>>('/transfers', { subjectId, limit: 50 })).items.find((t) =>
        ['Pending', 'Under Review', 'Approved'].includes(t.status),
      )
      if (open) e.subject = `An open transfer (${open.transferId}) already exists for this party`
    }
    return e
  }

  const draftValue = (): TransferDraft => ({
    type,
    subjectId,
    targetId:
      selectedSites || targetKind === 'SMF' || targetKind === 'MF'
        ? (target?.frId ?? '')
        : targetKind === 'Team Leader'
          ? targetTl
          : targetKind === 'Company'
            ? COMPANY.id
            : '',
    scope,
    memberIds,
    siteIds,
    reason,
    noc,
    letter,
    supporting,
    emailRef,
    correspondence,
    effectiveDate,
  })
  const saveDraft = () => {
    saveTransferDraft(draftValue())
    toast.success('Draft saved', 'It will be restored next time you open this form.')
  }

  const submit = async () => {
    setBusy(true)
    try {
      const e = await validate()
      setErrors(e)
      if (Object.values(e).some(Boolean) || !type || !scope || !next || !current) {
        toast.error('Please fix the highlighted fields')
        return
      }
      const body = {
        type,
        subjectIds: [subjectId],
        scope,
        next: selectedSites ? { kind: 'Company' as const } : { kind: next.kind, id: next.kind === 'Company' ? undefined : next.id },
        siteIds: selectedSites ? siteIds : undefined,
        memberIds: subjectKind === 'SMF' && scope === 'MF' ? memberIds : undefined,
        targetFrId: selectedSites ? target?.frId : undefined,
        reason: reason.trim(),
        effectiveDate,
        documents: { requestLetter: letter?.name, supporting: supporting ? [supporting.name] : [] },
        emailRef: emailRef.trim() || undefined,
        correspondence: correspondence.trim() || undefined,
      }
      const created = await post<{ transferId: string }>('/transfers', body)
      const id = created.transferId
      if (noc) {
        try {
          await post(`/transfers/${encodeURIComponent(id)}/noc`, { noc: noc.name })
        } catch (err) {
          toast.error(`Transfer ${id} raised, but the NOC was not attached`, `${message(err)} Attach it at the NOC stage.`)
        }
      }
      // Same side data the current form keeps for its detail page (subject kind, chosen MFs, mapping snapshot).
      patchTransferMeta(id, {
        subjectKind,
        memberIds: body.memberIds,
        snapshot: {
          curSmf: smfOf(current)
            ? { id: current.id, name: current.name ?? current.id }
            : curMfRec.data?.parent?.kind === 'SMF'
              ? { id: curMfRec.data.parent.id, name: curMfRec.data.parent.name ?? curMfRec.data.parent.id }
              : null,
          curMf: current.kind === 'MF' ? { id: current.id, name: current.name ?? current.id } : null,
          newSmf:
            next.kind === 'SMF'
              ? { id: next.id, name: next.name ?? next.id }
              : newMfRec?.parent?.kind === 'SMF'
                ? { id: newMfRec.parent.id, name: newMfRec.parent.name ?? newMfRec.parent.id }
                : null,
          newMf: next.kind === 'MF' ? { id: next.id, name: next.name ?? next.id } : null,
        },
      })
      saveTransferDraft(null)
      toast.success(`Transfer request ${id} submitted`)
      navigate(`/franchise/mapping/${encodeURIComponent(id)}`)
    } catch (err) {
      toast.error('The server rejected the transfer request', message(err))
    } finally {
      setBusy(false)
    }
  }

  if (!initial.data && initial.loading) return <Loading label="Loading…" />
  const subjectTier = subjectKind && subjectKind !== 'Team Leader' ? TIER_OF[subjectKind] : null
  const targetTier: Tier | null = selectedSites
    ? 'Franchise'
    : targetKind === 'SMF'
      ? 'Super Master'
      : targetKind === 'MF'
        ? 'Master'
        : null

  return (
    <div data-crisp-page className={`max-w-[1200px] pb-12 ${CRISP_SCOPE}`}>
      <PageHeader
        info="NOC-based transfer (§6.2). The request goes through NOC, new parent acceptance, CRM verification and Super Admin approval."
        title="New transfer request"
        breadcrumbs={[
          { label: 'Franchise mapping', to: '/franchise/mapping' },
          ...(subject && frParam === subject.frId
            ? [{ label: subject.name, to: `/franchise/master-data/${encodeURIComponent(subject.frId)}?tab=transfers` }]
            : []),
        ]}
      />
      {!canCreate ? (
        <Alert tone="warning" className="mb-3" title="You cannot raise transfers">
          Raising a transfer needs Franchise › Create. You can fill the form and save a draft.
        </Alert>
      ) : null}

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader title="1. Request details" icon="fileText" />
          <DetailList
            items={[
              { label: 'Transfer request ID', value: 'Given by the server on submit' },
              { label: 'Request date', value: fmtDate(requestDate) },
              { label: 'Requested by', value: myName() || '—' },
            ]}
          />
        </Card>

        <Card>
          <CardHeader title="2. Transfer type" icon="arrowLeftRight" description="One of the seven transfer types (§6.1)" />
          <div role="radiogroup" aria-label="Transfer type" className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-4">
            {TRANSFER_TYPES.map((t) => (
              <button
                key={t.type}
                type="button"
                role="radio"
                aria-checked={type === t.type}
                onClick={() => pickType(t.type)}
                className={`rounded-lg border px-3 py-2.5 text-left transition-colors ${type === t.type ? 'border-brand-500 bg-brand-50' : 'border-line bg-white hover:border-brand-500'}`}
              >
                <div className={`text-body font-medium ${type === t.type ? 'text-brand-700' : 'text-ink'}`}>{t.type}</div>
                <div className="mt-0.5 text-caption text-muted">{t.desc}</div>
              </button>
            ))}
          </div>
          {errors.type ? <p className="px-4 pb-3 text-caption text-danger-600">{errors.type}</p> : null}
        </Card>

        {type && rules ? (
          <>
            <Card>
              <CardHeader
                title="3. Subject and scope"
                icon="users"
                description={`Who is being transferred (${rules.subject}) and how much of the network moves`}
              />
              <div className="grid gap-4 p-4 md:grid-cols-2">
                <Field
                  label={rules.subject === 'Team Leader' ? 'Team Leader' : `${rules.subject} to transfer`}
                  required
                  error={errors.subject}
                  hint={
                    subject && subjectKind !== 'Team Leader'
                      ? `Status: ${subject.status} · Current parent: ${parentText(subject.parent)}`
                      : undefined
                  }
                >
                  {subjectKind === 'Team Leader' ? (
                    <Select
                      value={tlId}
                      invalid={!!errors.subject}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (setTlId(e.target.value), setTargetTl(''), clear('subject'))}
                    >
                      <option value="">Select Team Leader</option>
                      {TEAM_LEADERS.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.id})
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <FranchisePicker
                      tier={subjectTier!}
                      value={subject}
                      error={errors.subject}
                      onChange={(f) => {
                        setSubject(f)
                        setTarget(null)
                        setMemberIds([])
                        setSiteIds([])
                        clear('subject', 'target')
                      }}
                    />
                  )}
                </Field>
                <div>
                  <Pills label="Transfer scope *" value={scope} options={rules.scopes} onChange={pickScope} error={errors.scope} />
                  {scope ? <p className="mt-2 text-label text-muted">{scopeHelp(type, scope)}</p> : null}
                </div>
              </div>

              {subjectKind === 'SMF' && scope === 'MF' && subject ? (
                <div className="border-t border-line p-4">
                  <div className="mb-1.5 text-label font-medium text-ink">MFs to move *</div>
                  <div className="grid max-h-56 gap-1 overflow-y-auto rounded-lg border border-line p-2 sm:grid-cols-2">
                    {(children.data ?? [])
                      .filter((c) => c.tier === 'Master')
                      .map((m) => (
                        <label
                          key={m.frId}
                          className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-body hover:bg-surface"
                        >
                          <input
                            type="checkbox"
                            checked={memberIds.includes(m.frId)}
                            onChange={() => (toggle(memberIds, setMemberIds, m.frId), clear('memberIds'))}
                          />
                          {m.name} <span className="text-muted">({m.code})</span>
                        </label>
                      ))}
                    {children.loading ? (
                      <span className="px-2 py-1.5 text-label text-muted">Loading…</span>
                    ) : !(children.data ?? []).some((c) => c.tier === 'Master') ? (
                      <span className="px-2 py-1.5 text-label text-muted">This SMF has no active MFs.</span>
                    ) : null}
                  </div>
                  {errors.memberIds ? <p className="mt-1 text-caption text-danger-600">{errors.memberIds}</p> : null}
                </div>
              ) : null}

              {selectedSites && subjectId ? (
                <div className="border-t border-line p-4">
                  <div className="mb-1.5 text-label font-medium text-ink">
                    Sites to transfer * <span className="font-normal text-muted">({siteIds.length} selected)</span>
                  </div>
                  {subjectKind === 'FR' ? (
                    <div className="grid max-h-64 gap-1 overflow-y-auto rounded-lg border border-line p-2 sm:grid-cols-2">
                      {(sites.data ?? []).map((s) => (
                        <label
                          key={s.siteId}
                          className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-body hover:bg-surface"
                        >
                          <input
                            type="checkbox"
                            checked={siteIds.includes(s.siteId)}
                            onChange={() => (toggle(siteIds, setSiteIds, s.siteId), clear('siteIds'))}
                          />
                          <span className="font-medium tabular-nums">{s.siteId}</span>{' '}
                          <span className="text-muted">
                            ATM {s.atmId ?? '—'} · {s.location ?? ''}
                          </span>
                        </label>
                      ))}
                      {sites.loading ? (
                        <span className="px-2 py-1.5 text-label text-muted">Loading…</span>
                      ) : !(sites.data ?? []).length ? (
                        <span className="px-2 py-1.5 text-label text-muted">No sites found for this party in Site master.</span>
                      ) : null}
                    </div>
                  ) : (
                    <Alert tone="warning">
                      The server moves selected sites only between franchises (the sites must belong to the franchise being transferred).
                      For a Team Leader, use “Entire Network”.
                    </Alert>
                  )}
                  {errors.siteIds ? <p className="mt-1 text-caption text-danger-600">{errors.siteIds}</p> : null}
                </div>
              ) : null}
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader title="4. Existing mapping" icon="layers" description="From the current parent of what moves" />
                <DetailList
                  items={[
                    {
                      label: 'Current SMF',
                      value:
                        current?.kind === 'SMF'
                          ? `${current.name} (${current.id})`
                          : curMfRec.data?.parent?.kind === 'SMF'
                            ? parentText(curMfRec.data.parent)
                            : '—',
                    },
                    { label: 'Current MF', value: current?.kind === 'MF' ? `${current.name} (${current.id})` : '—' },
                    { label: 'Current parent', value: current ? parentText(current) : '—' },
                  ]}
                />
              </Card>
              <Card>
                <CardHeader
                  title="5. New mapping"
                  icon="layers"
                  description={selectedSites ? 'The selected sites move to another franchise' : `New parent must be a ${rules.target}`}
                />
                <div className="p-4">
                  <Field label={selectedSites ? 'Receiving franchise (FR)' : `New parent (${rules.target})`} required error={errors.target}>
                    {targetTier ? (
                      <FranchisePicker
                        tier={targetTier}
                        value={target}
                        error={errors.target}
                        disabled={!subjectId}
                        exclude={[subjectId, current?.id ?? '']}
                        placeholder={subjectId ? undefined : 'Select the subject first'}
                        onChange={(f) => (setTarget(f), clear('target'))}
                      />
                    ) : targetKind === 'Team Leader' ? (
                      <Select
                        value={targetTl}
                        disabled={!subjectId}
                        invalid={!!errors.target}
                        onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (setTargetTl(e.target.value), clear('target'))}
                      >
                        <option value="">{subjectId ? 'Select new parent' : 'Select the subject first'}</option>
                        {TEAM_LEADERS.filter((t) => t.id !== current?.id).map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.id})
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Input value={COMPANY.name} disabled />
                    )}
                  </Field>
                </div>
                <DetailList
                  items={[
                    {
                      label: 'New SMF',
                      value:
                        next?.kind === 'SMF'
                          ? `${next.name} (${next.id})`
                          : newMfRec?.parent?.kind === 'SMF'
                            ? parentText(newMfRec.parent)
                            : '—',
                    },
                    { label: 'New MF', value: next?.kind === 'MF' ? `${next.name} (${next.id})` : '—' },
                    {
                      label: selectedSites ? 'Receiving franchise' : 'New parent',
                      value: selectedSites ? (target ? `${target.name} (${target.frId})` : '—') : next ? parentText(next) : '—',
                    },
                  ]}
                />
              </Card>
            </div>
            {errors.mapping ? <Alert tone="danger">{errors.mapping}</Alert> : null}

            <Card>
              <CardHeader title="6. Reason, documents and communication" icon="fileText" />
              <div className="grid gap-4 p-4 md:grid-cols-2">
                <Field label="Transfer reason" required error={errors.reason} className="md:col-span-2">
                  <Textarea
                    rows={3}
                    value={reason}
                    maxLength={500}
                    invalid={!!errors.reason}
                    onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setReason(e.target.value), clear('reason'))}
                  />
                </Field>
                <Field label="NOC (from current parent)" hint="Can also be uploaded at the NOC stage">
                  <FileField value={noc} onChange={setNoc} entity="Transfer" purpose="noc" accept=".pdf,image/*" />
                </Field>
                <Field label="Request letter" required>
                  <FileField
                    value={letter}
                    onChange={(v) => (setLetter(v), clear('letter'))}
                    entity="Transfer"
                    purpose="transfer-letter"
                    accept=".pdf,image/*"
                    error={errors.letter}
                  />
                </Field>
                <Field label="Supporting document">
                  <FileField value={supporting} onChange={setSupporting} entity="Transfer" purpose="transfer-supporting" />
                </Field>
                <Field label="Email reference" required error={errors.emailRef}>
                  <Input
                    value={emailRef}
                    maxLength={100}
                    placeholder="e.g. CRM/2026/512"
                    invalid={!!errors.emailRef}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setEmailRef(e.target.value), clear('emailRef'))}
                  />
                </Field>
                <Field label="Correspondence" className="md:col-span-2">
                  <Textarea
                    rows={2}
                    value={correspondence}
                    maxLength={1000}
                    placeholder="Summary of the email thread / letters with both parents"
                    onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setCorrespondence(e.target.value)}
                  />
                </Field>
                <Field label="Transfer effective date" required error={errors.effectiveDate}>
                  <Input
                    type="date"
                    min={requestDate}
                    value={effectiveDate}
                    invalid={!!errors.effectiveDate}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setEffectiveDate(e.target.value), clear('effectiveDate'))}
                  />
                </Field>
              </div>
            </Card>
          </>
        ) : null}

        {/* 20.12.2026 (UI): same action bar as the exit form: Cancel (red outline, goes where Back went), Save draft, Submit */}
        <div className={FORM_BAR}>
          <Button
            variant="danger-outline"
            icon="x"
            onClick={() =>
              navigate(
                subject && frParam === subject.frId
                  ? `/franchise/master-data/${encodeURIComponent(subject.frId)}?tab=transfers`
                  : '/franchise/mapping',
              )
            }
          >
            Cancel
          </Button>
          <Button variant="brand-outline" icon="file" onClick={saveDraft} disabled={busy}>
            Save draft
          </Button>
          <Button icon="send" loading={busy} disabled={!canCreate} onClick={submit}>
            Submit
          </Button>
        </div>
      </div>
    </div>
  )
}
