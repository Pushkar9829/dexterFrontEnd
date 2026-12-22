// Dialogs for the features the current app keeps in the shared complaint store (Complaint360Modals.tsx):
// manual escalation, field visit scheduling and the compose-email log. Same store writes as the current app.
import { useState } from 'react'
import {
  atmById,
  complaintStore,
  CURRENT_USER,
  ENGINEERS,
  escalationChain,
  fmtDT,
  ist,
  istDay,
  nextVisitId,
  nowMs,
  updateComplaint,
  type Department,
  maxNum,
} from '@/data/complaints'
import { Alert, Badge, Button, Field, Input, Modal, Select, Textarea } from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { errMsg, type ApiComplaint } from '../lib'
import { useRecordOps } from './dash-data'
import { useRecordStateCtx } from './record-state'
import { post } from '@/lib/api'
import { timeOk } from './record-local'

type Change = React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
type P = { c: ApiComplaint; level: number; onClose: () => void; onDone?: (n: ApiComplaint) => void }
const nowIso = () => new Date(nowMs()).toISOString()

function Foot({
  onClose,
  onSave,
  label,
  disabled,
  busy,
}: {
  onClose: () => void
  onSave: () => void
  label: string
  disabled?: boolean
  busy?: boolean
}) {
  return (
    <>
      <Button variant="danger-outline" icon="x" onClick={onClose}>
        Cancel
      </Button>
      <Button icon="check" onClick={onSave} disabled={disabled || busy} loading={busy}>
        {label}
      </Button>
    </>
  )
}

/* ------------------------------------------------------------------------------- escalate now */

export function EscalateDialog({ c, level, onClose, onDone }: P) {
  const toast = useToast()
  const state = useRecordStateCtx()
  const chain = escalationChain(c.department as Department, atmById(c.atmId))
  const next = chain[level] // level is 1-based → next index
  const save = async (reason: string) => {
    if (!next) return
    if (state) {
      // API mode: POST /complaints/:id/escalate (stored in the complaint's escalations; the parent toasts on success)
      const n = await post<ApiComplaint>(`/complaints/${encodeURIComponent(c.complaintId)}/escalate`, { reason })
      if (onDone) onDone(n)
      else {
        toast.success(`${c.complaintId} escalated to L${n.escalationLevel}`)
        onClose()
      }
      return
    }
    const at = nowIso()
    const lvl = (level + 1) as 2 | 3
    updateComplaint(
      c.complaintId,
      (x) => ({
        escalationLevel: lvl,
        escalations: [...x.escalations, { level: lvl, at, note: `Manual · ${reason}` }],
        lastAction: `Escalated to L${lvl} · ${next.person}`,
      }),
      { title: `Escalated to L${lvl}`, meta: `${CURRENT_USER} · ${next.role} (${next.person}) notified · ${reason}` },
    )
    toast.success(`${c.complaintId} escalated to L${lvl}`, next.person)
    onClose()
  }
  return (
    <ReasonDialog
      title="Escalate now"
      description={`${c.complaintId} · ${c.department} escalation matrix`}
      confirmLabel={next ? `Escalate to L${level + 1}` : 'Escalate'}
      disabled={!next}
      label={next ? 'Reason for escalation' : null}
      placeholder="e.g. Vendor dispatch not confirmed after two follow-ups"
      onClose={onClose}
      onConfirm={save}
    >
      <ol className="grid gap-2">
        {chain.map((l) => (
          <li
            key={l.level}
            className={`flex items-center justify-between rounded-lg border px-3 py-2 text-body ${l.level === level ? 'border-brand-500 bg-brand-50' : l.level === level + 1 ? 'border-warning-600 bg-warning-50' : 'border-line'}`}
          >
            <span>
              L{l.level} · {l.role === 'RM' ? 'Regional Manager' : l.role} · {l.person}
            </span>
            {l.level === level ? (
              <Badge tone="brand">Current</Badge>
            ) : l.level === level + 1 ? (
              <Badge tone="warning">Next</Badge>
            ) : l.level < level ? (
              <Badge>Passed</Badge>
            ) : null}
          </li>
        ))}
      </ol>
      {next ? null : <p className="text-body text-muted">The complaint is already at the highest level (L3).</p>}
    </ReasonDialog>
  )
}

/* ---------------------------------------------------------------------------- schedule visit */

export function ScheduleVisitDialog({ c, onClose }: Omit<P, 'level'>) {
  const toast = useToast()
  const atm = atmById(c.atmId)
  const [date, setDate] = useState(istDay(nowMs() + 86_400_000))
  const [time, setTime] = useState('11:00')
  const [engineer, setEngineer] = useState(atm ? `${atm.engineer} · ${atm.engineerPhone}` : (ENGINEERS[0] ?? ''))
  const [purpose, setPurpose] = useState('')
  const [tried, setTried] = useState(false)
  const ops = useRecordOps()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const past = !!date && timeOk(time) && Date.parse(ist(date, time)) < nowMs()
  const engineers = [...new Set([engineer, ...ENGINEERS].filter(Boolean))]
  const save = () => {
    setTried(true)
    if (!date || !timeOk(time) || !purpose.trim() || past) return
    const name = engineer.split(' · ')[0]
    if (ops) {
      setBusy(true)
      setError(null)
      ops
        .create({
          kind: 'visit',
          complaintId: c.complaintId,
          at: ist(date, time),
          purpose: purpose.trim(),
          engineer: name,
          status: 'Scheduled',
          note: `${atm?.siteId ?? c.siteId} · Awaiting engineer confirmation`,
        })
        .then((v) => {
          updateComplaint(c.complaintId, () => ({ lastAction: `Field visit ${v.itemId} scheduled` }))
          toast.success(`${v.itemId} scheduled`, `With ${name}`)
          onClose()
        })
        .catch((e: unknown) => setError(errMsg(e, 'Could not schedule the visit')))
        .finally(() => setBusy(false))
      return
    }
    const id = nextVisitId()
    updateComplaint(
      c.complaintId,
      (x) => ({
        visits: [
          {
            id,
            at: ist(date, time),
            purpose: purpose.trim(),
            engineer: name,
            status: 'Scheduled',
            note: `${atm?.siteId ?? c.siteId} · Awaiting engineer confirmation`,
          },
          ...x.visits,
        ],
        lastAction: `Field visit ${id} scheduled`,
      }),
      { title: 'Field visit scheduled', meta: `${CURRENT_USER} · ${id} · ${fmtDT(ist(date, time))} · ${name}` },
    )
    toast.success(`${id} scheduled`, `With ${name}`)
    onClose()
  }
  return (
    <Modal
      open
      size="lg"
      title="Schedule visit"
      description={`${c.complaintId} · ${atm?.siteId ?? c.siteId}${atm?.siteName ? ` · ${atm.siteName}` : ''}`}
      onClose={onClose}
      footer={<Foot onClose={onClose} onSave={save} label="Schedule visit" busy={busy} />}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {error ? <Alert className="sm:col-span-2">{error}</Alert> : null}
        <Field
          label="Visit date"
          required
          htmlFor="fv-date"
          error={tried ? (!date ? 'Required' : past ? 'Choose a future time' : undefined) : undefined}
        >
          <Input
            id="fv-date"
            type="date"
            value={date}
            invalid={tried && (!date || past)}
            onChange={(e: Change) => setDate(e.target.value)}
          />
        </Field>
        <Field label="Time (IST, 24-hour)" required htmlFor="fv-time" error={tried && !timeOk(time) ? 'Required' : undefined}>
          <Input id="fv-time" type="time" value={time} invalid={tried && !timeOk(time)} onChange={(e: Change) => setTime(e.target.value)} />
        </Field>
        <Field className="sm:col-span-2" label="Engineer" required htmlFor="fv-eng" hint="Default engineer from the ATM mapping">
          <Select id="fv-eng" value={engineer} onChange={(e: Change) => setEngineer(e.target.value || engineer)}>
            {engineers.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </Field>
        <Field
          className="sm:col-span-2"
          label="Purpose"
          required
          htmlFor="fv-purpose"
          error={tried && !purpose.trim() ? 'Enter the visit purpose' : undefined}
        >
          <Input
            id="fv-purpose"
            value={purpose}
            invalid={tried && !purpose.trim()}
            onChange={(e: Change) => setPurpose(e.target.value)}
            placeholder="e.g. Battery replacement and UPS test"
          />
        </Field>
      </div>
    </Modal>
  )
}

/* ----------------------------------------------------------------------------- compose email */

export function ComposeEmailDialog({ c, onClose }: Omit<P, 'level'>) {
  const toast = useToast()
  const atm = atmById(c.atmId)
  const [to, setTo] = useState(atm ? `${atm.email}; hdteam@dexterindia.in` : '')
  const [subject, setSubject] = useState(`Re: ${c.docket && c.docket !== 'NA' ? c.docket : c.complaintId} · ${c.title}`)
  const [body, setBody] = useState('')
  const [tried, setTried] = useState(false)
  const state = useRecordStateCtx()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = () => {
    setTried(true)
    if (!to.trim() || !subject.trim() || !body.trim()) return
    if (state) {
      // API mode: logged on the complaint and handed to the server's email provider; "not sent" is reported honestly.
      setBusy(true)
      setError(null)
      state
        .email({
          to: to
            .split(/[;,]/)
            .map((x) => x.trim())
            .filter(Boolean),
          subject: subject.trim(),
          body: body.trim(),
        })
        .then((r) => {
          if (r.sent) toast.success('Email sent', r.message)
          else toast.warning('Email logged — not sent', r.message)
          onClose()
        })
        .catch((e: unknown) => setError(errMsg(e, 'Could not log the email')))
        .finally(() => setBusy(false))
      return
    }
    const at = nowIso()
    updateComplaint(
      c.complaintId,
      (x) => ({
        emails: [
          {
            id: `EM-${c.complaintId.slice(4)}-${x.emails.length + 1}`,
            subject: subject.trim(),
            status: 'Sent',
            route: `${CURRENT_USER.split(' ')[0]} → ${to.split(';')[0].trim()}`,
            at,
            meta: 'Linked to complaint',
          },
          ...x.emails,
        ],
        lastAction: `Email sent · ${subject.trim()}`,
      }),
      { title: 'Email sent', meta: `${CURRENT_USER} · ${subject.trim()}` },
    )
    toast.info('Email logged on the complaint', 'Demo log only: the message is not delivered.')
    onClose()
  }
  return (
    <Modal
      open
      size="lg"
      title="Compose email"
      description={`${c.complaintId} · sent from the HD Team account and linked to this complaint`}
      onClose={onClose}
      footer={<Foot onClose={onClose} onSave={save} label="Send email" busy={busy} />}
    >
      <div className="grid gap-3">
        {error ? <Alert>{error}</Alert> : null}
        <Alert tone="info">
          {state
            ? 'The email is logged on the complaint and handed to the server’s email provider. If no provider is configured it is logged as “not sent”.'
            : 'This logs the email on the complaint, as the current app does. It is not delivered by the mail server.'}
        </Alert>
        <Field
          label="To"
          required
          htmlFor="em-to"
          hint="Separate addresses with ;"
          error={tried && !to.trim() ? 'Enter a recipient' : undefined}
        >
          <Input id="em-to" value={to} invalid={tried && !to.trim()} onChange={(e: Change) => setTo(e.target.value)} />
        </Field>
        <Field label="Subject" required htmlFor="em-subject" error={tried && !subject.trim() ? 'Enter a subject' : undefined}>
          <Input id="em-subject" value={subject} invalid={tried && !subject.trim()} onChange={(e: Change) => setSubject(e.target.value)} />
        </Field>
        <Field label="Message" required htmlFor="em-body" error={tried && !body.trim() ? 'Write a message' : undefined}>
          <Textarea id="em-body" rows={6} value={body} invalid={tried && !body.trim()} onChange={(e: Change) => setBody(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}

/* ----------------------------------------------------------------- add vendor / spare dependency */

export function AddDependencyDialog({ c, onClose }: Omit<P, 'level'>) {
  const toast = useToast()
  const ops = useRecordOps()
  const atm = atmById(c.atmId)
  const [kind, setKind] = useState<'vendor' | 'spare'>('vendor')
  const [vendor, setVendor] = useState('')
  const [item, setItem] = useState('')
  const [part, setPart] = useState('')
  const [model, setModel] = useState('')
  const [depot, setDepot] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('12:00')
  const [cost, setCost] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const when = date && timeOk(time) ? ist(date, time) : undefined
  const costN = cost.trim() === '' ? undefined : Number(cost)
  const bad = {
    vendor: kind === 'vendor' && !vendor.trim(),
    item: kind === 'vendor' && !item.trim(),
    part: kind === 'spare' && !part.trim(),
    model: kind === 'spare' && !model.trim(),
    depot: kind === 'spare' && !depot.trim(),
    cost: costN !== undefined && (!Number.isFinite(costN) || costN < 0),
    time: !!date && !timeOk(time),
  }
  const save = () => {
    setTried(true)
    if (Object.values(bad).some(Boolean)) return
    const label = kind === 'vendor' ? `${vendor.trim()} · ${item.trim()}` : `${part.trim()} · ${model.trim()}`
    if (ops) {
      setBusy(true)
      setError(null)
      const body =
        kind === 'vendor'
          ? ({ kind, complaintId: c.complaintId, vendor: vendor.trim(), item: item.trim(), expectedBy: when } as const)
          : ({
              kind,
              complaintId: c.complaintId,
              part: part.trim(),
              model: model.trim(),
              depot: depot.trim(),
              eta: when,
              cost: costN,
            } as const)
      ops
        .create(body)
        .then((x) => {
          toast.success(`${x.itemId} added`, label)
          onClose()
        })
        .catch((e: unknown) => setError(errMsg(e, 'Could not add the dependency')))
        .finally(() => setBusy(false))
      return
    }
    const all = complaintStore.get()
    if (kind === 'vendor') {
      const id = `VD-${
        maxNum(
          all.flatMap((x) => x.vendors.map((v) => v.id)),
          'VD-',
        ) + 1
      }`
      updateComplaint(
        c.complaintId,
        (x) => ({
          vendors: [...x.vendors, { id, vendor: vendor.trim(), item: item.trim(), status: 'Pending', expectedBy: when, log: [] }],
          lastAction: `Vendor dependency ${id} added`,
        }),
        { title: 'Vendor dependency added', meta: `${CURRENT_USER} · ${label}` },
      )
      toast.success(`${id} added`, label)
    } else {
      const id = `SP-${
        maxNum(
          all.flatMap((x) => x.spares.map((v) => v.id)),
          'SP-',
        ) + 1
      }`
      updateComplaint(
        c.complaintId,
        (x) => ({
          spares: [
            ...x.spares,
            { id, part: part.trim(), model: model.trim(), depot: depot.trim(), status: 'Awaiting approval', eta: when, cost: costN },
          ],
          lastAction: `Spare ${id} requested`,
        }),
        { title: 'Spare requested', meta: `${CURRENT_USER} · ${label}` },
      )
      toast.success(`${id} added`, label)
    }
    onClose()
  }
  const req = (on: boolean) => (tried && on ? 'Required' : undefined)
  return (
    <Modal
      open
      size="lg"
      title="Add dependency"
      description={`${c.complaintId} · ${atm?.siteId ?? c.siteId}`}
      onClose={onClose}
      footer={<Foot onClose={onClose} onSave={save} label="Add dependency" busy={busy} />}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {error ? <Alert className="sm:col-span-2">{error}</Alert> : null}
        <Field className="sm:col-span-2" label="Type" required htmlFor="dep-kind">
          <Select id="dep-kind" value={kind} onChange={(e: Change) => setKind(e.target.value as 'vendor' | 'spare')}>
            <option value="vendor">Vendor follow-up</option>
            <option value="spare">Spare part</option>
          </Select>
        </Field>
        {kind === 'vendor' ? (
          <>
            <Field label="Vendor" required htmlFor="dep-vendor" error={req(bad.vendor)}>
              <Input
                id="dep-vendor"
                value={vendor}
                invalid={tried && bad.vendor}
                onChange={(e: Change) => setVendor(e.target.value)}
                placeholder="e.g. Exide service desk"
              />
            </Field>
            <Field label="Waiting for" required htmlFor="dep-item" error={req(bad.item)}>
              <Input
                id="dep-item"
                value={item}
                invalid={tried && bad.item}
                onChange={(e: Change) => setItem(e.target.value)}
                placeholder="e.g. Dispatch acknowledgment"
              />
            </Field>
          </>
        ) : (
          <>
            <Field label="Part" required htmlFor="dep-part" error={req(bad.part)}>
              <Input
                id="dep-part"
                value={part}
                invalid={tried && bad.part}
                onChange={(e: Change) => setPart(e.target.value)}
                placeholder="e.g. UPS battery"
              />
            </Field>
            <Field label="Model" required htmlFor="dep-model" error={req(bad.model)}>
              <Input id="dep-model" value={model} invalid={tried && bad.model} onChange={(e: Change) => setModel(e.target.value)} />
            </Field>
            <Field label="Depot" required htmlFor="dep-depot" error={req(bad.depot)}>
              <Input id="dep-depot" value={depot} invalid={tried && bad.depot} onChange={(e: Change) => setDepot(e.target.value)} />
            </Field>
            <Field label="Cost (₹)" htmlFor="dep-cost" error={tried && bad.cost ? 'Enter a valid amount' : undefined}>
              <Input
                id="dep-cost"
                type="number"
                min={0}
                value={cost}
                invalid={tried && bad.cost}
                onChange={(e: Change) => setCost(e.target.value)}
              />
            </Field>
          </>
        )}
        <Field label={kind === 'vendor' ? 'Expected by (date)' : 'ETA (date)'} htmlFor="dep-date">
          <Input id="dep-date" type="date" value={date} onChange={(e: Change) => setDate(e.target.value)} />
        </Field>
        <Field label="Time (IST)" htmlFor="dep-time" error={tried && bad.time ? 'Required' : undefined}>
          <Input id="dep-time" type="time" value={time} invalid={tried && bad.time} onChange={(e: Change) => setTime(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}
