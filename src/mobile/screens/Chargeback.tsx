// Charge-back disputes: cases waiting for the franchise's evidence first (with the 24 h clock), then one case →
// evidence form, or its status once answered. Same data and API as v1 (MobileChargebackScreen).
import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, CreditCard, SearchX } from 'lucide-react'
import {
  cbLoader,
  cbStage,
  cbStatus,
  isCbOverdue,
  useCbLoad,
  useChargebacks,
  type ChargeBackDisputeRecord,
} from '@/data/chargeBackDisputes'
import { fmtLeft, rupees, useNow, useReminderProcessor } from '@/modules/operations/recon/util'
import { useMobileUser, useMyScope } from '../data/mobileSession'
import { useToast } from '@/ds/useToast'
import { useActionAccess, useView } from '../nav'
import { MBanner, MButton, MEmpty, MField, MHero, MList, MPill, MRow, MScreen, MSearch, MSegment, MSelect, MSkeleton } from '../ui'
import { EvidenceForm } from './chargeback/EvidenceForm'
import { CaseStatus } from './chargeback/CaseStatus'

const needsResponse = (r: ChargeBackDisputeRecord) => !r.evidence && !r.closure && !r.report?.submittedAt

export default function Chargeback() {
  const all = useChargebacks()
  const load = useCbLoad() // API mode: fetch the cases (GET /disputes/chargebacks, scoped to this franchise by the server)
  const now = useNow(1000)
  useReminderProcessor()
  const user = useMobileUser()
  const scope = useMyScope()
  const toast = useToast()
  const v = useView<'list' | 'case'>('list')
  // RBAC: the evidence form = Charge back dispute · Respond (the server also takes Verify / Process); legacy: always
  const canRespond = useActionAccess()('ops.chargeback', ['Respond', 'Verify', 'Process'], true)
  const franchises = useMemo(() => [...new Set(all.map((r) => r.franchiseName))].sort(), [all])
  const [previewPick, setFranchise] = useState('')
  const franchise = user?.isPreview ? previewPick : (scope.franchise?.name ?? scope.frId)
  const [tab, setTab] = useState<'pending' | 'all'>('pending')
  const [q, setQ] = useState('')
  const [done, setDone] = useState('')

  const mine = all.filter((r) => (!franchise && user?.isPreview) || r.franchiseName === franchise || scope.atmIds.has(r.atmId))
  const pending = mine.filter(needsResponse).sort((a, b) => a.dueAt.localeCompare(b.dueAt))
  const overdue = pending.filter((r) => isCbOverdue(r, now)).length
  const base =
    tab === 'pending'
      ? pending
      : [...mine].sort((a, b) => Number(needsResponse(b)) - Number(needsResponse(a)) || b.receivedAt.localeCompare(a.receivedAt))
  const t = q.toLowerCase().trim()
  const shown = t ? base.filter((r) => [r.id, r.atmId, r.rrn, r.reason].some((x) => x.toLowerCase().includes(t))) : base

  if (v.view === 'case') {
    const r = mine.find((x) => x.id === v.id)
    if (!r)
      return (
        <MScreen>
          <MEmpty
            title="Case not found"
            text="It may belong to another franchise. Go back to your cases."
            action={
              <MButton variant="soft" onClick={v.close}>
                Back to cases
              </MButton>
            }
          />
        </MScreen>
      )
    return needsResponse(r) && canRespond ? (
      <EvidenceForm
        key={r.id}
        r={r}
        now={now}
        onDone={() => {
          setDone(r.id)
          toast.success('Evidence submitted', `CRM Operations has been notified for ${r.id}.`)
          v.close()
        }}
      />
    ) : (
      <CaseStatus r={r} now={now} />
    )
  }

  return (
    <MScreen>
      <MHero
        tone={overdue ? 'rose' : pending.length ? 'amber' : 'emerald'}
        icon={CreditCard}
        eyebrow="Charge-back response"
        title={pending.length ? `${pending.length} case${pending.length === 1 ? '' : 's'} need your evidence` : 'Nothing waiting for you'}
        subtitle={overdue ? `${overdue} past the 24 h deadline. Respond now.` : 'Send your evidence within 24 hours of each notice.'}
      />

      {load.error ? (
        <MBanner
          tone="error"
          title="Could not load your charge-back cases"
          action={
            <MButton size="md" variant="secondary" onClick={() => void cbLoader.reload()}>
              Try again
            </MButton>
          }
        >
          {load.error}
        </MBanner>
      ) : null}
      {load.loading && !all.length ? <MSkeleton rows={3} /> : null}

      {user?.isPreview ? (
        <MField label="Franchise (admin preview)" htmlFor="cb-fr">
          <MSelect id="cb-fr" value={franchise} onChange={(e) => setFranchise(e.target.value)}>
            <option value="">All franchises</option>
            {franchises.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </MSelect>
        </MField>
      ) : null}

      {done ? (
        <MBanner
          tone="success"
          action={
            <MButton size="md" variant="secondary" onClick={() => setDone('')}>
              OK
            </MButton>
          }
        >
          Evidence for {done} submitted. CRM Operations has been notified.
        </MBanner>
      ) : null}

      <MSegment
        value={tab}
        onChange={setTab}
        options={[
          { value: 'pending', label: 'To respond', count: pending.length },
          { value: 'all', label: 'All cases', count: mine.length },
        ]}
      />
      {base.length > 10 ? <MSearch value={q} onChange={setQ} placeholder="Case ID, ATM ID or RRN" /> : null}

      {shown.length ? (
        <MList>
          {shown.map((r) => {
            const od = isCbOverdue(r, now)
            const need = needsResponse(r)
            return (
              <MRow
                key={r.id}
                icon={od ? AlertTriangle : need ? Clock : CheckCircle2}
                tone={od ? 'rose' : need ? 'amber' : 'emerald'}
                title={
                  <>
                    {r.id} <span className="font-normal text-slate-500">· {rupees(r.disputeAmount)}</span>
                  </>
                }
                subtitle={
                  <>
                    {r.atmId} · RRN {r.rrn} · {r.reason}
                    {need ? (
                      <>
                        <br />
                        <span className={od ? 'font-semibold text-rose-600' : 'font-semibold text-amber-700'}>
                          {fmtLeft(new Date(r.dueAt).getTime() - now)}
                        </span>
                      </>
                    ) : null}
                  </>
                }
                right={
                  <MPill tone={need ? (od ? 'rose' : 'amber') : undefined}>
                    {need ? (od ? 'Overdue' : 'Respond') : cbStatus(r, now) === 'Closed' ? 'Closed' : cbStage(r)}
                  </MPill>
                }
                onClick={() => v.open('case', r.id)}
              />
            )
          })}
        </MList>
      ) : t ? (
        <MEmpty icon={SearchX} title="No cases match" text="Change the search to see more cases." />
      ) : (
        <MEmpty
          icon={CheckCircle2}
          title={tab === 'pending' ? 'No charge-back is waiting for your response' : 'No charge-back cases'}
          text={tab === 'pending' ? 'You will get a notification when a new case needs your evidence.' : undefined}
        />
      )}
    </MScreen>
  )
}
