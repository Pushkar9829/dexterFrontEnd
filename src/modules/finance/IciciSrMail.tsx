// ICICI SR e-mail (WhatsApp UAT 17.12.2026 sample): subject "<ATM ID>_ICICI SR_<DD.Mon.YYYY>", body with the SR number,
// amount and the H2H (Current Account) recommendation. The wording is the editable template ICICI_SR_MAIL (Setup ›
// Templates); this dialog shows it filled for the SR and queues it (GET / POST /finance/icici-sr/:id/mail).
import { useState } from 'react'
import { get, post } from '@/lib/api'
import { StatusBadge } from '@/ds/StatusBadge'
import { Alert, Button, Field, Input, Loading, Modal } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { errText } from './lib'

type Preview = {
  recordId: string
  templateCode: string
  templateVersion: number
  templateStatus: 'Active' | 'Inactive'
  subject: string
  body: string
  to: string[]
  cc: string[]
  sent: { emailId: string; at: string; to: string[]; status: string; error?: string; subject: string }[]
}
const list = (s: string) =>
  s
    .split(/[,;\s]+/)
    .map((x) => x.trim())
    .filter(Boolean)

export function IciciSrMailButton({ recordId, canSend }: { recordId: string; canSend: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="brand-outline" size="sm" icon="mail" onClick={() => setOpen(true)}>
        E-mail SR
      </Button>
      {open ? <IciciSrMailDialog recordId={recordId} canSend={canSend} onClose={() => setOpen(false)} /> : null}
    </>
  )
}

function IciciSrMailDialog({ recordId, canSend, onClose }: { recordId: string; canSend: boolean; onClose: () => void }) {
  const toast = useToast()
  const [n, setN] = useState(0)
  const q = useApi(() => get<Preview>(`/finance/icici-sr/${encodeURIComponent(recordId)}/mail`), [recordId, n])
  const p = q.data
  const [to, setTo] = useState<string | null>(null)
  const [cc, setCc] = useState('')
  const [busy, setBusy] = useState(false)
  const toText = to ?? p?.to.join(', ') ?? ''
  const send = async () => {
    setBusy(true)
    try {
      const r = await post<{ emailId: string; to: string[] }>(`/finance/icici-sr/${encodeURIComponent(recordId)}/mail`, {
        to: list(toText),
        cc: list(cc),
      })
      toast.success('SR e-mail queued', r.to.join(', '))
      setN((x) => x + 1)
    } catch (e) {
      toast.error('Could not send the e-mail', errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      size="lg"
      title={`E-mail ${recordId}`}
      description="Wording from the ICICI SR e-mail template (Setup › Templates › ICICI_SR_MAIL)."
      onClose={onClose}
      footer={
        <>
          <Button icon="x" variant="secondary" onClick={onClose}>
            Close
          </Button>
          {canSend ? (
            <Button
              icon="send"
              loading={busy}
              disabled={!p || p.templateStatus !== 'Active' || !list(toText).length}
              onClick={() => void send()}
            >
              {p?.sent.length ? 'Send again' : 'Send'}
            </Button>
          ) : null}
        </>
      }
    >
      {q.error ? (
        <Alert tone="danger">{q.error}</Alert>
      ) : !p ? (
        <Loading />
      ) : (
        <div className="space-y-3">
          {p.templateStatus !== 'Active' ? (
            <Alert tone="warning">The template is inactive — activate it in Setup › Templates to send.</Alert>
          ) : null}
          <Field
            label="To"
            required
            hint={p.to.length ? 'Franchise contact e-mail (you can change it)' : 'The franchise has no contact e-mail — enter one'}
          >
            <Input
              value={toText}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTo(e.target.value)}
              placeholder="name@example.com"
              disabled={!canSend}
            />
          </Field>
          {canSend ? (
            <Field label="CC" hint="Optional, comma separated">
              <Input value={cc} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCc(e.target.value)} />
            </Field>
          ) : null}
          <Field label="Subject">
            <Input value={p.subject} readOnly />
          </Field>
          <Field label="Body">
            <pre className="max-h-64 overflow-auto rounded-lg border border-line bg-canvas p-3 font-sans text-body whitespace-pre-wrap text-ink">
              {p.body}
            </pre>
          </Field>
          {p.sent.length ? (
            <div>
              <p className="mb-1 text-label font-semibold tracking-wide text-muted uppercase">Sent</p>
              <ul className="space-y-1 text-body">
                {p.sent.map((x) => (
                  <li key={x.emailId} className="flex flex-wrap items-center gap-2">
                    <StatusBadge value={x.status} />
                    <span className="text-muted tabular-nums">{fmtDateTime(x.at)}</span>
                    <span className="text-ink">{x.to.join(', ')}</span>
                    {x.error ? <span className="text-danger-700">{x.error}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  )
}
