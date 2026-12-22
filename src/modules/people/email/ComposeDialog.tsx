import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { del, get, patch, post, uploadFile } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { FileRow, PickFile } from '@/ds/FileDrop'
import { Alert, Button, Field, Input, Loading, Modal, Select, Textarea } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { fmtDateTime } from '@/lib/dates'
import { useMasterOptions } from '@/lib/masters'
import { errMsg, localInputToIso, me, toLocalInput, type InputEv, type SelectEv, type TextEv } from '../lib'
import { fixGrammar, improveTone, nameFromEmail, shorten } from './assistant'
import { mailLocal, mailLocalMode } from './mailLocal'
import { MAIL_DEPTS, MAIL_PRIORITIES, mailHref, type Mail, type MailPriority } from './mailTypes'

// Composer (/communication-hub/email/inbox/compose): new mail, reply / reply all / forward
// (?reply= / ?replyAll= / ?forward=), continue a draft (?draft=), case mail (?tracker=&module=), ?to= / ?subject=, and
// a body handed over in navigation state ("Use in reply"). POST /mail/drafts, PATCH /mail/drafts/:id, POST /mail/send
// (optional scheduledAt), DELETE /mail/drafts/:id.

type Att = { fileId?: string; name: string; size: number }
type Form = {
  to: string
  cc: string
  bcc: string
  subject: string
  body: string
  priority: MailPriority
  department: string
  module: string
  refId: string
  schedule: string
  attachments: Att[]
}
const list = (s: string) => [
  ...new Set(
    s
      .split(/[,;\s]+/)
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean),
  ),
]
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)
const plain = (b: string) =>
  b
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .trim()

export default function ComposeDialog() {
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const toast = useToast()
  const allow = useCanIn('Email')
  const draftParam = params.get('draft')
  const mode = params.has('reply') ? 'reply' : params.has('replyAll') ? 'replyAll' : params.has('forward') ? 'forward' : null
  const origId = mode ? params.get(mode) : null
  const tracker = params.get('tracker') ?? ''
  const handed = (location.state as { body?: string } | null)?.body

  const [f, setF] = useState<Form | null>(null)
  const [orig, setOrig] = useState<Mail | null>(null)
  // admin-editable lists; the draft's own department stays selectable when it was deactivated
  const deptOpts = useMasterOptions('departments', { current: f?.department, fallback: MAIL_DEPTS }).options
  const priorityOpts = useMasterOptions('mailPriorities', { fallback: MAIL_PRIORITIES }).options
  const [draftId, setDraftId] = useState<string | null>(draftParam)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<'draft' | 'send' | 'discard' | 'upload' | null>(null)
  const [showCc, setShowCc] = useState(false)

  useEffect(() => {
    let live = true
    const myEmail = (me()?.email ?? '').toLowerCase()
    const blank: Form = {
      to: params.get('to') ?? '',
      cc: '',
      bcc: '',
      subject: params.get('subject') ?? (tracker ? `${tracker} | ` : ''),
      body: handed ?? '',
      priority: 'Normal',
      department: '',
      module: tracker ? params.get('module') || 'Case' : '',
      refId: tracker,
      schedule: '',
      attachments: [],
    }
    const load = async (): Promise<Form> => {
      if (draftParam) {
        const d = await get<Mail>(`/mail/${encodeURIComponent(draftParam)}`)
        if (d.folder !== 'drafts') throw new Error('This message is not a draft any more')
        return {
          to: d.to.join(', '),
          cc: (d.cc ?? []).join(', '),
          bcc: (d.bcc ?? []).join(', '),
          subject: d.subject,
          body: plain(d.body),
          priority: d.priority,
          department: d.department,
          module: d.link?.module ?? '',
          refId: d.link?.refId ?? '',
          schedule: '',
          attachments: d.attachments ?? [],
        }
      }
      if (mode && origId) {
        const o = await get<Mail>(`/mail/${encodeURIComponent(origId)}`)
        if (live) setOrig(o)
        const link = o.link ?? (mailLocalMode ? mailLocal.link(o.mailId) : undefined)
        const base = o.subject.replace(/^(re|fwd?):\s*/i, '')
        const prefix = link?.refId && !base.startsWith(link.refId) ? `${link.refId} | ` : ''
        const common = {
          priority: o.priority,
          department: o.department,
          module: link?.module ?? '',
          refId: link?.refId ?? '',
          schedule: '',
          bcc: '',
        }
        if (mode === 'forward')
          return {
            ...common,
            to: '',
            cc: '',
            subject: `${prefix}Fwd: ${base}`,
            attachments: o.attachments ?? [],
            body: `${handed ?? ''}\n\n---------- Forwarded message ----------\nFrom: ${o.fromName} <${o.fromEmail}>\nDate: ${fmtDateTime(o.at)} IST\nSubject: ${o.subject}\nTo: ${o.to.join(', ')}\n\n${plain(o.body)}`,
          }
        const replyTo = o.folder === 'inbox' ? [o.fromEmail] : o.to
        const cc = mode === 'replyAll' ? [...o.to, ...(o.cc ?? [])].filter((e) => e.toLowerCase() !== myEmail && !replyTo.includes(e)) : []
        if (mode === 'replyAll' && cc.length && live) setShowCc(true)
        return {
          ...common,
          to: replyTo.join(', '),
          cc: cc.join(', '),
          subject: `${prefix}Re: ${base}`,
          attachments: [],
          body:
            handed ??
            `Dear ${o.folder === 'inbox' ? (o.fromName || nameFromEmail(o.fromEmail)).split(' ')[0] : nameFromEmail(replyTo[0])},\n\n`,
        }
      }
      return blank
    }
    load()
      .then((x) => live && (setF(x), x.cc || x.bcc ? setShowCc(true) : null))
      .catch((e) => live && setLoadError(errMsg(e, 'Could not open this message')))
    return () => {
      live = false
    }
  }, [draftParam, mode, origId]) // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => {
    if (busy) return
    navigate(
      orig
        ? mailHref(orig)
        : draftParam
          ? '/communication-hub/email/drafts'
          : tracker
            ? `/communication-hub/email/case/${encodeURIComponent(tracker)}`
            : '/communication-hub/email/inbox',
    )
  }
  const set = (p: Partial<Form>) => {
    setF((x) => (x ? { ...x, ...p } : x))
    setErrors({})
  }
  const payload = (x: Form) => ({
    to: list(x.to),
    cc: list(x.cc),
    bcc: list(x.bcc),
    subject: x.subject.trim(),
    body: x.body,
    priority: x.priority,
    ...(x.department ? { department: x.department } : {}),
    attachments: x.attachments.map((a) => ({ ...(a.fileId ? { fileId: a.fileId } : {}), name: a.name, size: Math.round(a.size) })),
    ...(orig && mode !== 'forward' && !draftId ? { replyTo: orig.mailId } : {}),
    ...(x.refId.trim() ? { link: { module: x.module.trim() || 'Case', refId: x.refId.trim() } } : {}),
  })

  const saveDraft = async () => {
    if (!f) return
    setBusy('draft')
    try {
      if (draftId) await patch(`/mail/drafts/${encodeURIComponent(draftId)}`, payload(f))
      else setDraftId((await post<Mail>('/mail/drafts', payload(f))).mailId)
      toast.success('Draft saved')
    } catch (e) {
      setErrors({ form: errMsg(e, 'Could not save the draft') })
    } finally {
      setBusy(null)
    }
  }
  const send = async () => {
    if (!f) return
    const p = payload(f)
    const e: Record<string, string> = {}
    if (!p.to.length && !p.cc.length && !p.bcc.length) e.to = 'Add at least one recipient.'
    const bad = [...p.to, ...p.cc, ...p.bcc].filter((x) => !isEmail(x))
    if (bad.length) e.to = `Not an email address: ${bad.join(', ')}`
    if (!p.subject) e.subject = 'Add a subject.'
    if (f.schedule && Date.parse(localInputToIso(f.schedule)) <= Date.now()) e.schedule = 'Pick a time in the future.'
    if (Object.keys(e).length) return setErrors(e)
    setBusy('send')
    try {
      const r = await post<Mail>('/mail/send', {
        ...p,
        ...(draftId ? { draftId } : {}),
        ...(f.schedule ? { scheduledAt: localInputToIso(f.schedule) } : {}),
      })
      toast.success(f.schedule ? `Scheduled for ${fmtDateTime(localInputToIso(f.schedule))} IST` : 'Mail sent')
      navigate(`/communication-hub/email/sent?m=${encodeURIComponent(r.mailId)}`)
    } catch (er) {
      setErrors({ form: errMsg(er, 'Mail not sent') })
      setBusy(null)
    }
  }
  const discard = async () => {
    if (!draftId) return close()
    setBusy('discard')
    try {
      await del(`/mail/drafts/${encodeURIComponent(draftId)}`)
      toast.success('Draft discarded')
      navigate('/communication-hub/email/drafts')
    } catch (e) {
      setErrors({ form: errMsg(e, 'Could not discard the draft') })
      setBusy(null)
    }
  }
  const pick = async (files: File[]) => {
    if (!f) return
    setBusy('upload')
    try {
      const added: Att[] = []
      for (const x of files) {
        const r = await uploadFile(x, { entity: 'Mail', purpose: 'mail' })
        added.push({ fileId: r.fileId, name: r.name ?? x.name, size: x.size })
      }
      set({ attachments: [...f.attachments, ...added] })
    } catch (er) {
      toast.error('Attachment not uploaded', errMsg(er))
    } finally {
      setBusy(null)
    }
  }

  const title = draftParam ? 'Continue draft' : mode === 'forward' ? 'Forward' : mode ? 'Reply' : 'New mail'
  return (
    <Modal
      open
      size="lg"
      onClose={close}
      dismissible={!busy}
      title={title}
      description={
        orig
          ? `${mode === 'forward' ? 'Forwarding' : 'Replying to'} “${orig.subject || '(no subject)'}”`
          : f?.refId
            ? `Linked to ${f.refId}`
            : undefined
      }
      footer={
        f ? (
          <>
            {draftId && allow('Delete') ? (
              <Button
                variant="danger-outline"
                icon="trash"
                className="mr-auto"
                loading={busy === 'discard'}
                disabled={!!busy}
                onClick={discard}
              >
                Discard draft
              </Button>
            ) : null}
            <Button variant="secondary" icon="x" onClick={close} disabled={!!busy}>
              Close
            </Button>
            {allow('Create') && (!draftId || allow('Edit')) ? (
              <Button variant="brand-outline" icon="file" loading={busy === 'draft'} disabled={!!busy} onClick={saveDraft}>
                Save draft
              </Button>
            ) : null}
            {allow('Create') ? (
              <Button icon={f.schedule ? 'clock' : 'send'} loading={busy === 'send'} disabled={!!busy} onClick={send}>
                {f.schedule ? 'Schedule' : 'Send'}
              </Button>
            ) : null}
          </>
        ) : null
      }
    >
      {loadError ? (
        <Alert tone="error" title="Could not open the composer">
          {loadError}
        </Alert>
      ) : !f ? (
        <Loading />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {!allow('Create') ? (
            <Alert tone="warning" className="sm:col-span-2">
              Your role cannot send mail.
            </Alert>
          ) : null}
          {errors.form ? (
            <Alert tone="error" className="sm:col-span-2">
              {errors.form}
            </Alert>
          ) : null}
          <Field label="To" required error={errors.to} htmlFor="cm-to" hint="Separate addresses with commas" className="sm:col-span-2">
            <div className="flex gap-2">
              <Input id="cm-to" value={f.to} invalid={!!errors.to} onChange={(e: InputEv) => set({ to: e.target.value })} />
              {!showCc ? (
                <Button size="sm" variant="secondary" onClick={() => setShowCc(true)}>
                  Cc / Bcc
                </Button>
              ) : null}
            </div>
          </Field>
          {showCc ? (
            <>
              <Field label="Cc" htmlFor="cm-cc">
                <Input id="cm-cc" value={f.cc} onChange={(e: InputEv) => set({ cc: e.target.value })} />
              </Field>
              <Field label="Bcc" htmlFor="cm-bcc">
                <Input id="cm-bcc" value={f.bcc} onChange={(e: InputEv) => set({ bcc: e.target.value })} />
              </Field>
            </>
          ) : null}
          <Field label="Subject" required error={errors.subject} htmlFor="cm-subject" className="sm:col-span-2">
            <Input
              id="cm-subject"
              value={f.subject}
              invalid={!!errors.subject}
              onChange={(e: InputEv) => set({ subject: e.target.value })}
            />
          </Field>
          <Field label="Message" htmlFor="cm-body" className="sm:col-span-2">
            <Textarea id="cm-body" rows={10} value={f.body} onChange={(e: TextEv) => set({ body: e.target.value })} />
          </Field>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <span className="text-label text-muted">Rule-based writing help:</span>
            <Button size="sm" variant="secondary" icon="check" onClick={() => set({ body: fixGrammar(f.body) })} disabled={!f.body.trim()}>
              Fix spelling
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon="sparkles"
              onClick={() => set({ body: improveTone(f.body) })}
              disabled={!f.body.trim()}
            >
              Formal tone
            </Button>
            <Button size="sm" variant="secondary" onClick={() => set({ body: shorten(f.body) })} disabled={!f.body.trim()}>
              Shorten
            </Button>
          </div>
          <Field label="Priority" htmlFor="cm-pr">
            <Select id="cm-pr" value={f.priority} onChange={(e: SelectEv) => set({ priority: e.target.value as MailPriority })}>
              {priorityOpts.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Department" htmlFor="cm-dept" hint="Empty: your own department">
            <Select id="cm-dept" value={f.department} onChange={(e: SelectEv) => set({ department: e.target.value })}>
              <option value="">My department</option>
              {deptOpts.map((d) => (
                <option key={d.value} value={d.value} disabled={d.inactive && d.value !== f.department}>
                  {d.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Linked record" htmlFor="cm-ref" hint="Tracker, complaint or task id; the mail shows in that record's timeline">
            <Input id="cm-ref" placeholder="CMP-000123" value={f.refId} onChange={(e: InputEv) => set({ refId: e.target.value })} />
          </Field>
          <Field label="Send later (IST)" error={errors.schedule} htmlFor="cm-when" hint="Empty: send now">
            <Input
              id="cm-when"
              type="datetime-local"
              min={toLocalInput(Date.now())}
              value={f.schedule}
              onChange={(e: InputEv) => set({ schedule: e.target.value })}
            />
          </Field>
          <div className="sm:col-span-2">
            <div className="flex flex-wrap items-center gap-2">
              <PickFile
                multiple
                label="Attach files"
                busy={busy === 'upload'}
                disabled={!!busy || f.attachments.length >= 20}
                onFiles={(files) => void pick(files)}
              />
              {f.attachments.map((a, i) => (
                <FileRow
                  key={`${a.name}-${i}`}
                  compact
                  name={a.name}
                  size={a.size}
                  onRemove={() => set({ attachments: f.attachments.filter((_, j) => j !== i) })}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}
