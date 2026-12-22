import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { apiEnabled, get, post } from '@/lib/api'
import { COMPANY, TEAM_LEADERS, type ParentKind } from '@/data/network'
import { HANDOVER_KINDS, patchExitMeta, portExtraStore, saveExitDraft, type ExitDraft } from './transfer/model'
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
import { FranchisePicker, Pills, todayIso } from './portability'
import { message, myName, parentText, TIER_LONG, useRights, type ApiFranchise, type ParentRef, type Tier } from './shared'
import { TIERS } from '@/data/franchises'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

// New exit request (/franchise/exits/new). Same fields, rules and endpoint as the current form
//: POST /exits. ?fr=<frId> pre-selects the tier and the exiting party.
// The effective date and remark are now sent to the server too (they were browser-only before) and also kept in the
// current form's side store for its exit detail page. Parties are searched on the server. Drafts share the current
// form's draft store. Without a backend the current form is shown unchanged.

type Child = Pick<ApiFranchise, 'frId' | 'name' | 'tier' | 'status'>
type Errors = Partial<Record<'tier' | 'frId' | 'reason' | 'effectiveDate' | 'targetKind' | 'targetId', string>>
const KIND_TIER: Partial<Record<ParentKind, Tier>> = { SMF: 'Super Master', MF: 'Master' }

export default function ExitNew() {
  if (!apiEnabled) return <NeedsBackend />
  return <ExitForm />
}

function ExitForm() {
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const frParam = params.get('fr') ?? ''
  const canCreate = useRights('Franchise')('Create')
  const [requestDate] = useState(todayIso)
  const draft = portExtraStore.get().exitDraft
  const useDraft = !!draft && (!frParam || draft.frId === frParam)

  const [tier, setTier] = useState<Tier | ''>('')
  const [party, setParty] = useState<ApiFranchise | null>(null)
  const [targetKind, setTargetKind] = useState<ParentKind | ''>(useDraft ? draft!.targetKind : '')
  const [target, setTarget] = useState<ApiFranchise | null>(null)
  const [targetTl, setTargetTl] = useState('')
  const [reason, setReason] = useState(useDraft ? draft!.reason : '')
  const [effectiveDate, setEffectiveDate] = useState(useDraft ? draft!.effectiveDate : '')
  const [remark, setRemark] = useState(useDraft ? draft!.remark : '')
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const clear = (...k: (keyof Errors)[]) => setErrors((e) => ({ ...e, ...Object.fromEntries(k.map((x) => [x, undefined])) }))

  // Pre-fill: ?fr= (or the draft's party / receiving party).
  const initial = useApi(async () => {
    const frId = frParam || (useDraft ? draft!.frId : '')
    const tId = useDraft && (draft!.targetKind === 'SMF' || draft!.targetKind === 'MF') ? draft!.targetId : ''
    const load = (id: string) => (id ? get<ApiFranchise>(`/franchises/${encodeURIComponent(id)}`).catch(() => null) : Promise.resolve(null))
    const [p, t] = await Promise.all([load(frId), load(tId)])
    if (p) {
      setTier(p.tier)
      setParty(p)
      if (frParam && p.status === 'Exited') toast.error('This franchise has already exited')
    } else if (frParam) toast.error('Franchise not found', `${frParam} could not be loaded; pick the party below.`)
    if (t) setTarget(t)
    if (useDraft && draft!.targetKind === 'Team Leader') setTargetTl(draft!.targetId)
    return true
  }, [])

  const kids = useApi(
    () =>
      party && party.tier !== 'Franchise'
        ? get<{ items: Child[] }>(`/franchises/${encodeURIComponent(party.frId)}/children`).then((r) =>
            r.items.filter((c) => c.status !== 'Exited'),
          )
        : Promise.resolve([] as Child[]),
    [party?.frId],
  )
  const children = kids.data ?? []
  const kinds = tier ? HANDOVER_KINDS(tier) : []
  const networkTo: ParentRef | null =
    targetKind === 'Company'
      ? COMPANY
      : targetKind === 'Team Leader'
        ? targetTl
          ? { kind: 'Team Leader', id: targetTl, name: TEAM_LEADERS.find((t) => t.id === targetTl)?.name ?? targetTl }
          : null
        : target && targetKind
          ? { kind: targetKind, id: target.frId, name: target.name }
          : null

  const pickTier = (t: Tier) => {
    setTier(t)
    setParty(null)
    setTargetKind('')
    setTarget(null)
    setTargetTl('')
    clear('tier', 'frId', 'targetKind', 'targetId')
  }

  const validate = async (): Promise<Errors> => {
    const e: Errors = {}
    if (!tier) e.tier = 'Select the tier'
    if (!party) e.frId = 'Select the exiting party'
    else if (party.status === 'Exited') e.frId = 'This party has already exited'
    if (reason.trim().length < 3) e.reason = 'Exit reason is required'
    if (!effectiveDate) e.effectiveDate = 'Effective date is required'
    else if (effectiveDate < requestDate) e.effectiveDate = 'Effective date cannot be before the request date'
    if (children.length > 0) {
      if (!targetKind) e.targetKind = 'Hand-over target is mandatory — this party has an active network'
      else if (!networkTo) e.targetId = 'Select who receives the network'
    }
    if (party && !e.frId) {
      const open = (await get<Page<{ exitId: string; status: string }>>('/exits', { frId: party.frId, limit: 50 })).items.find((x) =>
        ['Requested', 'Under Review', 'Approved'].includes(x.status),
      )
      if (open) e.frId = `An open exit request (${open.exitId}) already exists for this party`
    }
    return e
  }

  const draftValue = (): ExitDraft => ({
    frId: party?.frId ?? '',
    reason,
    effectiveDate,
    targetKind,
    targetId: networkTo?.id ?? '',
    remark,
  })
  const submit = async () => {
    setBusy(true)
    try {
      const e = await validate()
      setErrors(e)
      if (Object.values(e).some(Boolean) || !party) {
        toast.error('Please fix the highlighted fields')
        return
      }
      const handOver = children.length && networkTo ? networkTo : null
      const r = await post<{ exitId: string }>('/exits', {
        frId: party.frId,
        reason: reason.trim(),
        networkTo: handOver ? { kind: handOver.kind, id: handOver.kind === 'Company' ? undefined : handOver.id } : undefined,
        effectiveDate,
        remark: remark.trim() || undefined,
      })
      patchExitMeta(r.exitId, { effectiveDate, requestedBy: myName() || undefined, remark: remark.trim() || undefined })
      saveExitDraft(null)
      toast.success(`Exit request ${r.exitId} submitted`)
      navigate(`/franchise/exits/${encodeURIComponent(r.exitId)}`)
    } catch (err) {
      toast.error('The server rejected the exit request', message(err))
    } finally {
      setBusy(false)
    }
  }

  if (!initial.data && initial.loading) return <Loading label="Loading…" />
  const targetTier = targetKind ? KIND_TIER[targetKind] : undefined

  return (
    <div data-crisp-page className={`max-w-[1100px] pb-12 ${CRISP_SCOPE}`}>
      <PageHeader
        info="Admin raises the exit; Super Admin approves (§25). One flow for SMF, MF and FR."
        title="New exit request"
        breadcrumbs={[
          { label: 'Franchise exits', to: '/franchise/exits' },
          ...(party && frParam === party.frId
            ? [{ label: party.name, to: `/franchise/master-data/${encodeURIComponent(party.frId)}?tab=exits` }]
            : []),
        ]}
      />
      {!canCreate ? (
        <Alert tone="warning" className="mb-3" title="You cannot raise exit requests">
          Raising an exit needs Franchise › Create. You can fill the form and save a draft.
        </Alert>
      ) : null}

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader title="1. Request details" icon="fileText" />
          <DetailList
            items={[
              { label: 'Exit request ID', value: 'Given by the server on submit' },
              { label: 'Request date', value: fmtDate(requestDate) },
              { label: 'Requested by', value: myName() || '—' },
            ]}
          />
        </Card>

        <Card>
          <CardHeader title="2. Exiting party" icon="building" />
          <div className="grid gap-4 p-4 md:grid-cols-2">
            <Pills label="Tier *" value={tier} options={TIERS} onChange={pickTier} error={errors.tier} />
            <Field label="Party" required error={errors.frId}>
              {tier ? (
                <FranchisePicker
                  tier={tier}
                  value={party}
                  error={errors.frId}
                  placeholder={`Search ${TIER_LONG[tier].toLowerCase()} by name, ID, code or city`}
                  onChange={(f) => {
                    setParty(f)
                    setTargetKind('')
                    setTarget(null)
                    setTargetTl('')
                    clear('frId', 'targetKind', 'targetId')
                  }}
                />
              ) : (
                <Input disabled placeholder="Select the tier first" />
              )}
            </Field>
          </div>
          {party ? (
            <DetailList
              items={[
                { label: 'Code', value: party.code },
                { label: 'Status', value: party.status },
                { label: 'Current parent', value: parentText(party.parent) },
                { label: 'Active network', value: kids.loading ? 'Loading…' : children.length ? `${children.length} node(s)` : 'None' },
              ]}
            />
          ) : null}
        </Card>

        {children.length > 0 ? (
          <Card>
            <CardHeader
              title="3. Network hand-over"
              icon="layers"
              description="Mandatory: on exit the whole network goes to another SMF / MF, a Team Leader or the Company (§27 rule 9)"
            />
            <div className="grid gap-4 p-4 md:grid-cols-2">
              <Pills
                label="Hand over to *"
                value={targetKind}
                options={kinds}
                error={errors.targetKind}
                onChange={(k) => {
                  setTargetKind(k)
                  setTarget(null)
                  setTargetTl('')
                  clear('targetKind', 'targetId')
                }}
              />
              <Field label="Receiving party" required error={errors.targetId}>
                {targetTier ? (
                  <FranchisePicker
                    tier={targetTier}
                    value={target}
                    error={errors.targetId}
                    exclude={[party!.frId]}
                    onChange={(f) => (setTarget(f), clear('targetId'))}
                  />
                ) : targetKind === 'Team Leader' ? (
                  <Select
                    value={targetTl}
                    invalid={!!errors.targetId}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (setTargetTl(e.target.value), clear('targetId'))}
                  >
                    <option value="">Select Team Leader</option>
                    {TEAM_LEADERS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.id})
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Input disabled value={targetKind === 'Company' ? COMPANY.name : ''} placeholder="Select who receives the network" />
                )}
              </Field>
            </div>
            <p className="px-4 pb-4 text-label text-muted">
              Moves on exit:{' '}
              {children
                .slice(0, 8)
                .map((k) => k.name)
                .join(', ')}
              {children.length > 8 ? ` and ${children.length - 8} more` : ''}
            </p>
          </Card>
        ) : null}

        <Card>
          <CardHeader title={`${children.length > 0 ? 4 : 3}. Exit details`} icon="logOut" />
          <div className="grid gap-4 p-4 md:grid-cols-2">
            <Field label="Exit reason" required error={errors.reason} className="md:col-span-2">
              <Textarea
                rows={3}
                value={reason}
                maxLength={500}
                invalid={!!errors.reason}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setReason(e.target.value), clear('reason'))}
              />
            </Field>
            <Field label="Effective date" required error={errors.effectiveDate}>
              <Input
                type="date"
                min={requestDate}
                value={effectiveDate}
                invalid={!!errors.effectiveDate}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setEffectiveDate(e.target.value), clear('effectiveDate'))}
              />
            </Field>
            <Field label="Remark">
              <Input value={remark} maxLength={300} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRemark(e.target.value)} />
            </Field>
          </div>
          <p className="px-4 pb-4 text-label text-muted">
            The exit checklist (settlement cleared, documents returned, NOC issued) is completed on the request page before approval.
          </p>
        </Card>

        {/* 20.12.2026 (UI): one action bar: Cancel (red outline, goes where Back went), Save draft (brand outline), Submit */}
        <div className={FORM_BAR}>
          <Button
            variant="danger-outline"
            icon="x"
            onClick={() =>
              navigate(
                party && frParam === party.frId ? `/franchise/master-data/${encodeURIComponent(party.frId)}?tab=exits` : '/franchise/exits',
              )
            }
          >
            Cancel
          </Button>
          <Button
            variant="brand-outline"
            icon="file"
            disabled={busy}
            onClick={() => (saveExitDraft(draftValue()), toast.success('Draft saved', 'It will be restored next time you open this form.'))}
          >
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
