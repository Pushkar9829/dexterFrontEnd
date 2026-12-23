// Complaints: my complaints (open and overdue first) → one complaint → "Raise a complaint" as a 4-step flow.
// Same data, validation and API as v1 (MobileComplaintsScreen): POST /complaints in API mode, local store otherwise.
import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Send } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useMyComplaints } from '../data/mobileFeeds'
import { useMobileUser, useMyScope } from '../data/mobileSession'
import { useToast } from '@/ds/useToast'
import { useActionAccess, useMobileNav, useView } from '../nav'
import { MActionBar, MButton, MConfirm, MScreen } from '../ui'
import { ComplaintList } from './complaints/ComplaintList'
import { ComplaintRecord } from './complaints/ComplaintRecord'
import { AtmStep, DetailsStep, ProblemStep, ReviewStep } from './complaints/RaiseSteps'
import { MSteps } from './complaints/parts'
import {
  REMARK_MIN,
  checkDraft,
  contactsFor,
  useFrContact,
  emptyDraft,
  flmRequiredFor,
  logFlmFix,
  raiseComplaint,
  sortComplaints,
  useProblemTypes,
  type Draft,
} from './complaints/model'

const STEPS = ['atm', 'problem', 'details', 'review'] as const
const STEP_LABEL = ['ATM', 'Problem', 'Details', 'Review']
type Step = (typeof STEPS)[number]

export default function Complaints() {
  const user = useMobileUser()
  const { sites } = useMyScope()
  const mine = useMyComplaints()
  const list = useMemo(() => sortComplaints(mine), [mine])
  const toast = useToast()
  const navigate = useNavigate()
  const { state } = useLocation()
  const { setParams } = useMobileNav()
  const v = useView<'list' | 'record' | 'new'>('list')
  // RBAC: raising = Complaints · Raise (what the server checks for a franchise user); legacy: always shown, as today
  const canRaise = useActionAccess()('ops.complaints', 'Raise', true)

  const frContact = useFrContact()
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(sites[0]?.atmId ?? ''))
  const set = (p: Partial<Draft>) => setDraft((x) => ({ ...x, ...p }))
  const [remarkErr, setRemarkErr] = useState<string>()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // The ATM list can arrive after the first render: default to the first ATM once it does.
  const atmId = draft.atmId || sites[0]?.atmId || ''
  // Complaint Type Master row of the picked "Category / Type": FLM Required = NO skips FLM (no FLM-only record either).
  const types = useProblemTypes()
  const row = types.rowFor(draft.problemType)
  const flmRequired = flmRequiredFor(row)
  const base = atmId === draft.atmId ? draft : { ...draft, atmId }
  const d = flmRequired || !base.flmFixed ? base : { ...base, flmFixed: false }
  const contacts = contactsFor(user, sites, d.atmId, d.problemType, row, frContact)

  if (v.view === 'record') return <ComplaintRecord c={mine.find((c) => c.id === v.id)} onBack={v.close} />
  if (v.view !== 'new' || !canRaise)
    return (
      <ComplaintList
        list={list}
        notice={notice}
        onDismiss={() => setNotice(null)}
        onOpen={(id) => v.open('record', id)}
        onRaise={canRaise ? () => v.open('new', 'atm') : undefined}
      />
    )

  const step: Step = (STEPS as readonly string[]).includes(v.id ?? '') ? (v.id as Step) : 'atm'
  const idx = STEPS.indexOf(step)
  const next = () => {
    if (step === 'details' && flmRequired && !d.flm) return toast.error('Select the FLM status')
    if (step === 'details' && d.remark.trim().length < REMARK_MIN)
      return setRemarkErr(`Write at least ${REMARK_MIN} characters so the engineer knows what to fix.`)
    setRemarkErr(undefined)
    v.open('new', STEPS[idx + 1])
  }
  const leaveFlow = () => ((state as { inApp?: boolean } | null)?.inApp ? navigate(-(idx + 1)) : setParams({ view: null, id: null }))
  const submit = async () => {
    const err = checkDraft(d, sites, flmRequired)
    if (err) {
      setConfirm(false)
      return toast.error('Cannot submit yet', err)
    }
    setBusy(true)
    if (d.flmFixed) {
      // FLM fixed it on the call: only an FLM record, no complaint / ticket / visit.
      try {
        const res = await logFlmFix(d, contacts)
        setDraft(emptyDraft(d.atmId))
        if (res) {
          setNotice(res.message)
          toast.success('FLM record saved', res.message)
        }
        leaveFlow()
      } catch (e) {
        toast.error('Could not save the FLM record', e instanceof Error ? e.message : String(e))
      } finally {
        setBusy(false)
        setConfirm(false)
      }
      return
    }
    const res = await raiseComplaint(d, user, sites, row)
    setBusy(false)
    setConfirm(false)
    if (!res) return
    setDraft(emptyDraft(d.atmId))
    setNotice(res.message)
    toast.success('Your complaint has been registered', res.message)
    leaveFlow()
  }

  return (
    <MScreen>
      <MSteps steps={STEP_LABEL} index={idx} />
      {step === 'atm' ? <AtmStep d={d} set={set} sites={sites} contacts={contacts} onPicked={() => v.open('new', 'problem')} /> : null}
      {step === 'problem' ? (
        <ProblemStep d={d} set={set} types={types.list} loading={types.loading} onPicked={() => v.open('new', 'details')} />
      ) : null}
      {step === 'details' ? (
        <DetailsStep
          d={d}
          contacts={contacts}
          flmRequired={flmRequired}
          set={(p) => (set(p), p.remark !== undefined && setRemarkErr(undefined))}
          error={remarkErr}
        />
      ) : null}
      {step === 'review' ? (
        <ReviewStep d={d} contacts={contacts} flmRequired={flmRequired} siteId={sites.find((x) => x.atmId === d.atmId)?.siteId} />
      ) : null}

      <MActionBar>
        <MButton variant="secondary" icon={ArrowLeft} onClick={v.close} className="w-28 shrink-0">
          Back
        </MButton>
        {step === 'review' ? (
          <MButton block icon={Send} onClick={() => setConfirm(true)}>
            {d.flmFixed ? 'Save FLM record' : 'Submit complaint'}
          </MButton>
        ) : (
          <MButton block icon={ArrowRight} onClick={next} disabled={(step === 'atm' && !sites.length) || (step === 'problem' && !row)}>
            Next
          </MButton>
        )}
      </MActionBar>

      <MConfirm
        open={confirm}
        title={d.flmFixed ? 'Save the FLM record?' : 'Submit this complaint?'}
        text={
          d.flmFixed
            ? `${d.problemType} at ATM ${d.atmId}, fixed by FLM. No complaint or ticket is raised.`
            : `${d.problemType} at ATM ${d.atmId}. It goes straight to the Dexter operations team and can't be edited after you submit.`
        }
        confirmLabel={d.flmFixed ? 'Save FLM record' : 'Submit complaint'}
        busy={busy}
        onConfirm={() => void submit()}
        onClose={() => setConfirm(false)}
      />
    </MScreen>
  )
}
