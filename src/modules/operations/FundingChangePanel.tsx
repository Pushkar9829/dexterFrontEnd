// Site Master funding-model change control (API): the site type (FFM / SF / BM / CRA) is never edited directly —
// a change request with an effective date and reason goes through maker-checker approval and is applied on its
// date (GET / POST /site-funding-changes, POST /:id/decision, POST /:id/cancel). Drop this panel into the site
// record (Master Data › Sites); the server enforces Master Data project Edit (request) / Approve (decide).
import { ownEntryOk } from '@/lib/access'
import { useState } from 'react'
import { apiEnabled, get, post } from '@/lib/api'
import { errMsg } from '@/data/opsApi'
import { getSession } from '@/lib/auth'
import { StatusBadge } from '@/ds/StatusBadge'
import { Alert, Button, Card, CardHeader, Field, Input, Modal, Select, Textarea } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDay, todayIso } from '@/lib/format'

type Change = {
  changeId: string
  siteId: string
  atmId: string
  fromType: string
  toType: string
  effectiveDate: string
  reason: string
  status: string
  requestedBy: string
  requestedByName: string
  requestedAt: string
  decidedByName?: string
  decisionNote?: string
  appliedAt?: string
}
const TYPES: [string, string][] = [
  ['FFM', 'Full Funding (FFM)'],
  ['SF', 'Self Funding (SF)'],
  ['BM', 'Business Model (BM)'],
  ['CRA', 'CRA'],
]
const label = (t: string) => TYPES.find(([k]) => k === t)?.[1] ?? t
const TONE: Record<string, string> = { Approved: 'info' }
const today = todayIso

export function FundingChangePanel({ siteId, siteType, onApplied }: { siteId: string; siteType: string; onApplied?: () => void }) {
  const toast = useToast()
  const list = useApi(
    () =>
      apiEnabled ? get<{ items: Change[] }>('/site-funding-changes', { siteId, limit: 20 }) : Promise.resolve({ items: [] as Change[] }),
    [siteId],
  )
  const [open, setOpen] = useState(false)
  const [toType, setTo] = useState('')
  const [date, setDate] = useState(today())
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const me = getSession()?.userId
  const pending = list.data?.items.find((c) => c.status === 'Pending Approval' || c.status === 'Approved')
  const act = async (fn: () => Promise<Change>, ok: string) => {
    setBusy(true)
    try {
      const c = await fn()
      toast.success(ok, `${c.changeId} · ${c.status}`)
      setOpen(false)
      setNote('')
      list.reload()
      if (c.status === 'Applied') onApplied?.()
    } catch (e) {
      toast.error('Not saved', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  if (!apiEnabled) return null
  return (
    <Card>
      <CardHeader
        title="Funding model"
        description={`Current: ${label(siteType)}. Changes need an effective date, a reason and approval by a second person.`}
        icon="refresh"
        action={
          <Button
            icon="send"
            size="sm"
            variant="edit-outline"
            disabled={!!pending}
            title={pending ? `${pending.changeId} is still open` : undefined}
            onClick={() => setOpen(true)}
          >
            Request change
          </Button>
        }
      />
      <div className="space-y-2 p-4">
        {list.error ? <Alert>{list.error}</Alert> : null}
        {list.data?.items.length ? (
          list.data.items.map((c) => (
            <div key={c.changeId} className="rounded-lg border border-line p-3 text-body">
              <div className="flex flex-wrap items-center gap-2">
                <b>{c.changeId}</b>
                <span>
                  {label(c.fromType)} → {label(c.toType)} from {fmtDay(c.effectiveDate)}
                </span>
                <StatusBadge value={c.status} map={TONE} />
              </div>
              <p className="mt-1 text-muted">
                {c.reason} · requested by {c.requestedByName}
                {c.decidedByName ? ` · decided by ${c.decidedByName}${c.decisionNote ? `: ${c.decisionNote}` : ''}` : ''}
              </p>
              {c.status === 'Pending Approval' ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Input
                    className="w-64!"
                    aria-label="Decision note"
                    placeholder="Note (required to reject)"
                    value={note}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNote(e.target.value)}
                  />
                  <Button
                    icon="check"
                    variant="success-outline"
                    size="sm"
                    disabled={busy || (c.requestedBy === me && !ownEntryOk('projects.site.funding-change'))}
                    title={
                      c.requestedBy === me && !ownEntryOk('projects.site.funding-change')
                        ? 'Maker-checker: another person approves'
                        : undefined
                    }
                    onClick={() =>
                      void act(
                        () =>
                          post<Change>(`/site-funding-changes/${c.changeId}/decision`, {
                            decision: 'Approved',
                            note: note.trim() || undefined,
                          }),
                        'Funding change approved',
                      )
                    }
                  >
                    Approve
                  </Button>
                  <Button
                    icon="x"
                    size="sm"
                    variant="danger-outline"
                    disabled={busy || (c.requestedBy === me && !ownEntryOk('projects.site.funding-change')) || !note.trim()}
                    onClick={() =>
                      void act(
                        () => post<Change>(`/site-funding-changes/${c.changeId}/decision`, { decision: 'Rejected', note: note.trim() }),
                        'Funding change rejected',
                      )
                    }
                  >
                    Reject
                  </Button>
                  <Button
                    icon="x"
                    size="sm"
                    variant="danger-outline"
                    disabled={busy || note.trim().length < 3}
                    onClick={() =>
                      void act(
                        () => post<Change>(`/site-funding-changes/${c.changeId}/cancel`, { reason: note.trim() }),
                        'Funding change cancelled',
                      )
                    }
                  >
                    Cancel request
                  </Button>
                </div>
              ) : null}
            </div>
          ))
        ) : (
          <p className="text-body text-muted">{list.loading ? 'Loading…' : 'No funding model changes.'}</p>
        )}
      </div>
      {open ? (
        <Modal
          open
          size="lg"
          title="Request funding model change"
          description="The new funding model applies from the effective date after approval. CBR / Cash Loading registers follow the Site Master type."
          onClose={() => setOpen(false)}
          footer={
            <>
              <Button variant="danger-outline" icon="x" onClick={() => setOpen(false)} disabled={busy}>
                Cancel
              </Button>
              <Button
                icon="send"
                loading={busy}
                disabled={!toType || toType === siteType || !date || reason.trim().length < 5}
                onClick={() =>
                  void act(
                    () => post<Change>('/site-funding-changes', { siteId, toType, effectiveDate: date, reason: reason.trim() }),
                    'Funding change requested',
                  )
                }
              >
                Send for approval
              </Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="New funding model" required htmlFor="fc-type">
              <Select id="fc-type" value={toType} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setTo(e.target.value)}>
                <option value="">Select</option>
                {TYPES.filter(([k]) => k !== siteType).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Effective date" required htmlFor="fc-date">
              <Input
                id="fc-date"
                type="date"
                min={today()}
                value={date}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDate(e.target.value)}
              />
            </Field>
            <Field label="Reason" className="sm:col-span-2" required htmlFor="fc-reason">
              <Textarea
                id="fc-reason"
                rows={3}
                value={reason}
                maxLength={500}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setReason(e.target.value)}
              />
            </Field>
          </div>
        </Modal>
      ) : null}
    </Card>
  )
}
