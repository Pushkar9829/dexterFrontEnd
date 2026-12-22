import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { get, patch, post, uploadFile } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { FileRow, PickFile } from '@/ds/FileDrop'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  Choice,
  CRISP_SCOPE,
  Field,
  FORM_BAR,
  Input,
  Loading,
  PageHeader,
  Select,
  Switch,
  Textarea,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { fmtDateTime } from '@/lib/dates'
import { MasterSelect } from '@/lib/MasterSelect'
import { useMasterOptions } from '@/lib/masters'
import { errMsg, localInputToIso, toLocalInput, type InputEv, type SelectEv, type TextEv } from '../lib'
import { isOwnBroadcast } from './BroadcastList'
import {
  APPROVAL_LEVELS,
  B_DEPARTMENTS,
  B_PRIORITIES,
  B_PRIORITY_TONE,
  B_TYPES,
  CHANNELS,
  EDITABLE,
  LANGUAGES,
  STAFF_ROLES,
  STATES,
  describeAudience,
  emptyAudience,
  type Audience,
  type BPriority,
  type Broadcast,
  type Channel,
} from './broadcastTypes'

// New / edit announcement (current Broadcast › Create and AI assistant): POST /broadcasts or PATCH /broadcasts/:id
// with a real audience (all staff, all franchisees, roles, departments, states, franchise IDs), channels, schedule,
// acknowledgement and attachment. "Save draft" keeps it as Draft; "Submit for approval" sends it to an approver.

type Form = {
  title: string
  subject: string
  type: string
  priority: BPriority
  language: string
  message: string
  audience: Audience
  audienceLabel: string
  channels: Channel[]
  publishType: 'Instant' | 'Scheduled'
  scheduledFor: string
  ackRequired: boolean
  approvalLevel: string
  attachment?: { fileId?: string; name: string; sizeKb: number }
}
const blank = (): Form => ({
  title: '',
  subject: '',
  type: 'Announcement',
  priority: 'Normal',
  language: 'English',
  message: '',
  audience: { ...emptyAudience(), allStaff: true },
  audienceLabel: '',
  channels: ['In-App'],
  publishType: 'Instant',
  scheduledFor: toLocalInput(Date.now() + 24 * 3600_000),
  ackRequired: false,
  approvalLevel: 'HOD',
})
const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

export default function BroadcastCompose() {
  const { id } = useParams()
  // keyed on the id: editing another announcement starts from its own data, never the previous form or error
  return <ComposeForm key={id ?? 'new'} id={id} />
}

function ComposeForm({ id }: { id?: string }) {
  const navigate = useNavigate()
  const toast = useToast()
  const allow = useCanIn('Broadcast')
  const [f, setF] = useState<Form>(blank)
  const [loaded, setLoaded] = useState(!id)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<'draft' | 'submit' | 'upload' | null>(null)
  const [frText, setFrText] = useState('')
  // the record as loaded: its stored values stay selectable when the admin has since deactivated them
  const [orig, setOrig] = useState<Broadcast | null>(null)
  // admin-editable lists (System Configuration › Masters); the old constants are only the offline fallback
  const deptOpts = useMasterOptions('departments', { current: orig?.audience?.departments, fallback: B_DEPARTMENTS }).options
  const stateOpts = useMasterOptions('states', { current: orig?.audience?.states, fallback: STATES }).options
  const levelOpts = useMasterOptions('broadcastApprovalLevels', { current: orig?.approvalLevel, fallback: APPROVAL_LEVELS }).options
  // default approval level 'HOD': fall back to the first active level when the admin retired it
  useEffect(() => {
    if (!id && levelOpts.length && !levelOpts.some((o) => o.value === f.approvalLevel))
      setF((x) => ({ ...x, approvalLevel: levelOpts[0]!.value }))
  }, [id, levelOpts, f.approvalLevel])

  useEffect(() => {
    if (!id) return
    get<Broadcast>(`/broadcasts/${encodeURIComponent(id)}`)
      .then((b) => {
        if (!isOwnBroadcast(b) || !EDITABLE.includes(b.status))
          setLoadError(
            `Only the author can edit, and only while it is a draft, has changes requested or was rejected (this one is ${b.status}).`,
          )
        setF({
          title: b.title,
          subject: b.subject ?? '',
          type: b.type || 'Announcement',
          priority: b.priority,
          language: b.language || 'English',
          message: b.message ?? '',
          audience: { ...emptyAudience(), ...b.audience },
          audienceLabel: b.audienceLabel ?? '',
          channels: b.channels?.length ? b.channels : ['In-App'],
          publishType: b.publishType,
          scheduledFor: b.scheduledFor ? toLocalInput(Date.parse(b.scheduledFor)) : toLocalInput(Date.now() + 24 * 3600_000),
          ackRequired: b.ackRequired,
          approvalLevel: b.approvalLevel || 'HOD',
          attachment: b.attachment,
        })
        setFrText((b.audience?.franchiseIds ?? []).join(', '))
        setOrig(b)
        setLoaded(true)
      })
      .catch((e) => setLoadError(errMsg(e)))
  }, [id])

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setF((x) => ({ ...x, [k]: v }))
    if (errors[k]) setErrors(({ [k]: _drop, ...rest }) => rest)
  }
  const setAud = (patchA: Partial<Audience>) => {
    setF((x) => ({ ...x, audience: { ...x.audience, ...patchA } }))
    if (errors.audience) setErrors(({ audience: _drop, ...rest }) => rest)
  }
  const audienceText = describeAudience(f.audience)

  const validate = () => {
    const e: Record<string, string> = {}
    if (f.title.trim().length < 3) e.title = 'Enter at least 3 characters.'
    if (f.message.trim().length < 3) e.message = 'Write the message (at least 3 characters).'
    const a = f.audience
    if (!a.allStaff && !a.allFranchisees && !a.roles.length && !a.departments.length && !a.states.length && !a.franchiseIds.length)
      e.audience = 'Choose at least one audience.'
    if (!f.channels.length) e.channels = 'Choose at least one channel.'
    if (f.publishType === 'Scheduled') {
      const t = Date.parse(localInputToIso(f.scheduledFor))
      if (!f.scheduledFor || Number.isNaN(t)) e.scheduledFor = 'Enter a valid date and time.'
      else if (t <= Date.now()) e.scheduledFor = 'The schedule time must be in the future.'
    }
    setErrors(e)
    return !Object.keys(e).length
  }

  const save = async (submit: boolean) => {
    if (!validate()) return toast.error('Check the highlighted fields')
    setBusy(submit ? 'submit' : 'draft')
    const body = {
      title: f.title.trim(),
      subject: f.subject.trim(),
      type: f.type,
      priority: f.priority,
      language: f.language,
      message: f.message.trim(),
      audience: f.audience,
      audienceLabel: (f.audienceLabel.trim() || audienceText).slice(0, 120),
      channels: f.channels,
      publishType: f.publishType,
      ...(f.publishType === 'Scheduled' ? { scheduledFor: localInputToIso(f.scheduledFor) } : {}),
      ackRequired: f.ackRequired,
      approvalLevel: f.approvalLevel,
      ...(f.attachment ? { attachment: f.attachment } : {}),
      submit,
    }
    try {
      const b = id ? await patch<Broadcast>(`/broadcasts/${encodeURIComponent(id)}`, body) : await post<Broadcast>('/broadcasts', body)
      toast.success(
        submit ? `${b.broadcastId} sent for approval` : `${b.broadcastId} saved as draft`,
        `${b.recipientsCount.toLocaleString('en-IN')} recipients`,
      )
      navigate(`/communication-hub/announcements/b/${encodeURIComponent(b.broadcastId)}`)
    } catch (e) {
      toast.error(submit ? 'Could not submit' : 'Could not save', errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  const attach = async (file: File) => {
    setBusy('upload')
    try {
      const up = await uploadFile(file, { entity: 'broadcast', purpose: 'broadcast', ref: id })
      set('attachment', { fileId: up.fileId, name: file.name, sizeKb: Math.max(1, Math.round(file.size / 1024)) })
    } catch (er) {
      toast.error('Could not upload the attachment', errMsg(er))
    } finally {
      setBusy(null)
    }
  }

  const crumbs = [{ label: 'Announcements', to: '/communication-hub/announcements' }]
  if (!allow(id ? 'Edit' : 'Create'))
    return (
      <div>
        <PageHeader title={id ? 'Edit announcement' : 'New announcement'} breadcrumbs={crumbs} />
        <Alert tone="warning">Your role cannot {id ? 'edit' : 'create'} announcements.</Alert>
      </div>
    )
  if (loadError)
    return (
      <div>
        <PageHeader title={id ? `Edit ${id}` : 'New announcement'} breadcrumbs={crumbs} />
        <Alert tone="error">{loadError}</Alert>
      </div>
    )
  if (!loaded) return <Loading />

  const check = (label: string, checked: boolean, onChange: () => void) => (
    <Choice key={label} checked={checked} onChange={onChange}>
      {label}
    </Choice>
  )

  return (
    <div data-crisp-page className={`flex flex-col gap-4 [&>header]:mb-0! ${CRISP_SCOPE}`}>
      <PageHeader title={id ? `Edit ${id}` : 'New announcement'} breadcrumbs={crumbs} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader title="1. Message" icon="megaphone" />
            <div className="grid gap-3 p-4">
              <Field label="Title" required htmlFor="bc-title" error={errors.title}>
                <Input id="bc-title" value={f.title} maxLength={200} onChange={(e: InputEv) => set('title', e.target.value)} />
              </Field>
              <Field label="Subject" htmlFor="bc-subject" hint="Used for email and push">
                <Input id="bc-subject" value={f.subject} maxLength={250} onChange={(e: InputEv) => set('subject', e.target.value)} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Type" htmlFor="bc-type">
                  <MasterSelect
                    id="bc-type"
                    masterKey="broadcastTypes"
                    value={f.type}
                    onChange={(v) => set('type', v)}
                    current={orig?.type}
                    fallback={B_TYPES}
                  />
                </Field>
                <Field label="Priority" htmlFor="bc-pri">
                  {/* fixed codes (the service branches on Critical); only the labels come from the master */}
                  <MasterSelect
                    id="bc-pri"
                    masterKey="broadcastPriorities"
                    value={f.priority}
                    onChange={(v) => set('priority', v as BPriority)}
                    fallback={B_PRIORITIES}
                  />
                </Field>
                <Field label="Language" htmlFor="bc-lang">
                  <MasterSelect
                    id="bc-lang"
                    masterKey="broadcastLanguages"
                    value={f.language}
                    onChange={(v) => set('language', v)}
                    current={orig?.language}
                    fallback={LANGUAGES}
                  />
                </Field>
              </div>
              <Field label="Message" required htmlFor="bc-msg" error={errors.message}>
                <Textarea
                  id="bc-msg"
                  rows={8}
                  value={f.message}
                  maxLength={10000}
                  onChange={(e: TextEv) => set('message', e.target.value)}
                />
              </Field>
              <div className="flex flex-wrap items-center gap-2">
                {f.attachment ? (
                  <FileRow
                    compact
                    name={f.attachment.name}
                    size={f.attachment.sizeKb * 1024}
                    onRemove={() => set('attachment', undefined)}
                  />
                ) : (
                  <PickFile label="Attach a file" busy={busy === 'upload'} onFiles={([file]) => void attach(file)} />
                )}
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="2. Audience" description="Recipients are everyone matching any of these" icon="users" />
            <div className="grid gap-4 p-4">
              {errors.audience ? <Alert tone="error">{errors.audience}</Alert> : null}
              <div className="flex flex-wrap gap-6">
                <label className="flex items-center gap-2 text-body text-ink">
                  <Switch checked={f.audience.allStaff} onChange={(v: boolean) => setAud({ allStaff: v })} label="All staff" />
                  All staff
                </label>
                <label className="flex items-center gap-2 text-body text-ink">
                  <Switch
                    checked={f.audience.allFranchisees}
                    onChange={(v: boolean) => setAud({ allFranchisees: v })}
                    label="All franchisees"
                  />
                  All franchisees
                </label>
              </div>
              {!f.audience.allStaff ? (
                <>
                  <fieldset>
                    <legend className="mb-1.5 text-xs font-medium text-ink-soft">Staff roles</legend>
                    <div className="grid gap-1.5 sm:grid-cols-3">
                      {STAFF_ROLES.map((r) => check(r, f.audience.roles.includes(r), () => setAud({ roles: toggle(f.audience.roles, r) })))}
                    </div>
                  </fieldset>
                  <fieldset>
                    <legend className="mb-1.5 text-xs font-medium text-ink-soft">Departments</legend>
                    <div className="grid gap-1.5 sm:grid-cols-4">
                      {deptOpts.map((o) =>
                        check(o.label, f.audience.departments.includes(o.value), () =>
                          setAud({ departments: toggle(f.audience.departments, o.value) }),
                        ),
                      )}
                    </div>
                  </fieldset>
                </>
              ) : null}
              {!f.audience.allFranchisees ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    label="Franchisees in states"
                    htmlFor="bc-state"
                    hint={f.audience.states.length ? f.audience.states.join(', ') : 'None'}
                  >
                    <Select
                      id="bc-state"
                      value=""
                      onChange={(e: SelectEv) => e.target.value && setAud({ states: toggle(f.audience.states, e.target.value) })}
                    >
                      <option value="">Add or remove a state…</option>
                      {stateOpts.map((s) => (
                        <option key={s.value} value={s.value}>
                          {f.audience.states.includes(s.value) ? `✓ ${s.label}` : s.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Specific franchise IDs" htmlFor="bc-fr" hint="Comma or line separated, for example FR-MH-00124">
                    <Textarea
                      id="bc-fr"
                      rows={2}
                      value={frText}
                      onChange={(e: TextEv) => {
                        setFrText(e.target.value)
                        setAud({
                          franchiseIds: [
                            ...new Set(
                              e.target.value
                                .split(/[\s,]+/)
                                .map((x) => x.trim().toUpperCase())
                                .filter(Boolean),
                            ),
                          ].slice(0, 2000),
                        })
                      }}
                    />
                  </Field>
                </div>
              ) : null}
              <Field label="Audience name (optional)" htmlFor="bc-al" hint={`Shown in lists. Default: ${audienceText || '—'}`}>
                <Input id="bc-al" value={f.audienceLabel} maxLength={120} onChange={(e: InputEv) => set('audienceLabel', e.target.value)} />
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader title="3. Delivery" icon="send" />
            <div className="grid gap-4 p-4">
              <Field label="Channels" error={errors.channels}>
                <div className="flex flex-wrap gap-4">
                  {CHANNELS.map((c) => check(c, f.channels.includes(c), () => set('channels', toggle(f.channels, c))))}
                </div>
              </Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Publish" htmlFor="bc-pub">
                  <Select
                    id="bc-pub"
                    value={f.publishType}
                    onChange={(e: SelectEv) => set('publishType', e.target.value as Form['publishType'])}
                  >
                    <option value="Instant">Instantly on approval</option>
                    <option value="Scheduled">At a set time</option>
                  </Select>
                </Field>
                {f.publishType === 'Scheduled' ? (
                  <Field label="Send at (IST)" required htmlFor="bc-at" error={errors.scheduledFor}>
                    <Input
                      id="bc-at"
                      type="datetime-local"
                      value={f.scheduledFor}
                      onChange={(e: InputEv) => set('scheduledFor', e.target.value)}
                    />
                  </Field>
                ) : null}
                <Field label="Approval level" htmlFor="bc-lvl">
                  <MasterSelect
                    id="bc-lvl"
                    masterKey="broadcastApprovalLevels"
                    value={f.approvalLevel}
                    onChange={(v) => set('approvalLevel', v)}
                    current={orig?.approvalLevel}
                    fallback={APPROVAL_LEVELS}
                  />
                </Field>
              </div>
              <label className="flex items-center gap-2 text-body text-ink">
                <Switch checked={f.ackRequired} onChange={(v: boolean) => set('ackRequired', v)} label="Acknowledgement required" />
                Recipients must acknowledge
              </label>
            </div>
          </Card>
        </div>

        <Card className="self-start lg:sticky lg:top-16">
          <CardHeader title="Preview" icon="eye" />
          <div className="grid gap-2 p-4 text-body">
            <div className="flex flex-wrap gap-1.5">
              <Badge tone={B_PRIORITY_TONE[f.priority]}>{f.priority}</Badge>
              <Badge tone="neutral">{f.type}</Badge>
              {f.ackRequired ? <Badge tone="info">Acknowledge</Badge> : null}
            </div>
            <p className="font-semibold text-ink">{f.title || 'Title'}</p>
            {f.subject ? <p className="text-ink-soft">{f.subject}</p> : null}
            <p className="line-clamp-[10] whitespace-pre-wrap text-ink-soft">{f.message || 'Your message appears here.'}</p>
            <dl className="mt-2 grid gap-1 border-t border-line pt-2 text-label">
              <div className="flex justify-between gap-2">
                <dt className="text-muted">To</dt>
                <dd className="text-right text-ink">{f.audienceLabel.trim() || audienceText || '—'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Channels</dt>
                <dd className="text-right text-ink">{f.channels.join(', ') || '—'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">When</dt>
                <dd className="text-right text-ink">
                  {f.publishType === 'Scheduled' && f.scheduledFor ? fmtDateTime(localInputToIso(f.scheduledFor)) : 'On approval'}
                </dd>
              </div>
            </dl>
            <p className="text-caption text-muted">The recipient count is worked out by the server when you save.</p>
          </div>
        </Card>
      </div>
      <div className={FORM_BAR}>
        <Button icon="x" variant="danger-outline" disabled={!!busy} onClick={() => navigate(-1)}>
          Cancel
        </Button>
        <Button variant="brand-outline" icon="file" loading={busy === 'draft'} disabled={!!busy} onClick={() => save(false)}>
          Save draft
        </Button>
        <Button icon="send" loading={busy === 'submit'} disabled={!!busy} onClick={() => save(true)}>
          Submit for approval
        </Button>
      </div>
    </div>
  )
}
