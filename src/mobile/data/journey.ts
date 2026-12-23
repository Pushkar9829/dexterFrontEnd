// Site journey: registration → KYC → LOI / legal → accounts → SD / CLF → installation → Apna App → handover.
// GET /my/lifecycle works every status out on the server with the same code as the CRM lifecycle dashboard, so the
// phone never shows a different status. Read-only.
import { api } from '@/lib/api'
import { fmtDay } from '@/lib/format'

export type StepState = 'Done' | 'In Progress' | 'Pending' | 'Locked'
type CellKey = 'loi' | 'legal' | 'settlement' | 'payout' | 'clf' | 'project' | 'firstTxn' | 'handover'
const LEGAL = ['LOI', 'Agreement', 'Affidavit', 'KYC', 'PVC'] as const

export type JourneySite = {
  siteId: string
  atmId: string
  location: string
  status: string
  cells: Record<CellKey, StepState> | null
  loiStage: string
  loiStages: string[]
  clfStage: string
  clfStages: string[]
  legal: Record<(typeof LEGAL)[number], { final: string }>
  accounts: {
    settlement: { bank?: string; type?: string; approval: string } | null
    payout: { bank?: string; status?: string } | null
    payoutChangePending: boolean
  }
  sd: string
  installation: { installId: string; status: string; approval?: string; locked: boolean; approvedAt?: string } | null
  apnaApp: { registered: boolean; userId?: string; sharedStatus?: string; at?: string }
  cashRegister: { mappedAt?: string } | null
  handover: { status: string; operationsExecutive?: string; assignedAt?: string; takenOverAt?: string } | null
  openTasks: number
}
export type Journey = {
  frId: string
  application: { appId: string; status: string; submittedAt?: string; approvedAt?: string; gst: string } | null
  kyc: { caseId: string; status: string; decidedAt?: string } | null
  items: JourneySite[]
}

export const getJourney = () => api<Journey>('/my/lifecycle')

export type JourneyStep = { title: string; state: StepState; detail?: string; note?: string }

const stateOf = (done: boolean, started: boolean): StepState => (done ? 'Done' : started ? 'In Progress' : 'Pending')
const join = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' · ') || undefined
const day = (label: string, iso?: string) => (iso ? `${label} ${fmtDay(iso)}` : undefined)
const stage = (all: string[], now: string) => join(all.includes(now) && `Stage ${all.indexOf(now) + 1} of ${all.length}`, now)

export function journeySteps(j: Journey, s: JourneySite): JourneyStep[] {
  const { application: app, kyc } = j
  const { settlement, payout, payoutChangePending } = s.accounts
  const inst = s.installation
  const h = s.handover
  const legalDone = LEGAL.filter((k) => s.legal[k]?.final === 'Complete').length
  return [
    {
      title: 'Registration submitted',
      state: 'Done',
      detail: app ? join(app.appId, app.submittedAt && fmtDay(app.submittedAt)) : 'Registered before the app',
      note: app?.status,
    },
    {
      title: 'KYC verification',
      state: kyc ? stateOf(kyc.status === 'Approved', true) : 'Done',
      detail: kyc ? join(kyc.caseId, kyc.decidedAt && fmtDay(kyc.decidedAt)) : 'No KYC case in the app',
      note: kyc?.status,
    },
    { title: 'Franchise approved, site created', state: 'Done', detail: join(s.siteId, day('Approved', app?.approvedAt)) },
    {
      title: 'LOI signing and verification',
      state: s.cells?.loi ?? stateOf(s.loiStage === 'LOI Verified', s.loiStages.indexOf(s.loiStage) > 0),
      detail: stage(s.loiStages, s.loiStage),
    },
    {
      title: 'Legal documents',
      state: s.cells?.legal ?? stateOf(legalDone === LEGAL.length, legalDone > 0),
      detail: `${legalDone} of ${LEGAL.length} complete (LOI, agreement, affidavit, KYC, PVC)`,
    },
    {
      title: 'Settlement (WLA) account',
      state: s.cells?.settlement ?? 'Pending',
      detail: join(settlement?.bank, settlement?.type),
      note: settlement?.approval,
    },
    {
      title: 'Payout account',
      state: s.cells?.payout ?? 'Pending',
      detail: payout?.bank,
      note: payoutChangePending ? 'Change request pending' : payout?.status,
    },
    { title: 'Security deposit', state: stateOf(s.sd === 'Completed', s.sd === 'In Progress') },
    {
      title: 'Cash loading fund (CLF)',
      state: s.cells?.clf ?? stateOf(s.clfStage === s.clfStages.at(-1), s.clfStages.indexOf(s.clfStage) > 0),
      detail: stage(s.clfStages, s.clfStage),
    },
    {
      title: 'Site installation',
      state: s.cells?.project ?? (inst ? 'In Progress' : 'Locked'),
      detail: inst ? join(inst.installId, inst.locked ? day('Approved', inst.approvedAt) : inst.status) : 'Opens once the LOI is verified',
      note: inst && !inst.locked ? inst.approval : undefined,
    },
    {
      title: 'ATM live and first transaction',
      state: s.cells?.firstTxn ?? 'Pending',
      detail: s.atmId ? `ATM ID ${s.atmId}` : 'ATM ID not generated yet',
    },
    {
      title: 'Apna App registration',
      state: s.apnaApp.registered ? 'Done' : inst?.locked ? 'In Progress' : 'Pending',
      detail: s.apnaApp.registered ? join(s.apnaApp.userId && `User ${s.apnaApp.userId}`, s.apnaApp.sharedStatus) : undefined,
    },
    {
      title: 'Cash loading register',
      state: s.cashRegister ? 'Done' : 'Pending',
      detail: day('Mapped', s.cashRegister?.mappedAt),
    },
    {
      title: 'Handover to Operations',
      state: s.cells?.handover ?? stateOf(h?.status === 'Completed', !!h),
      detail:
        join(h?.operationsExecutive, h?.status === 'Completed' ? day('Taken over', h.takenOverAt) : day('Assigned', h?.assignedAt)) ??
        'After installation approval, first transaction and Apna App',
    },
  ]
}
