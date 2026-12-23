// Top of the Legal screen: the LOI → Affidavit → Agreement → KYC → PVC tracker and the "what to do next" card.
import { ArrowRight, Check, Clock, PartyPopper, PenLine, X } from 'lucide-react'
import { DOC_META, pendingLine } from '@/data/legal'
import { MButton, MCard, cx } from '@/mobile/ui'
import { STEP_LABEL, STEP_VIEW, type LegalData, type Step, type StepState } from './useLegalData'

const STYLE: Record<StepState, { dot: string; text: string; label: string }> = {
  done: { dot: 'bg-emerald-500 text-white', text: 'text-emerald-700', label: 'Done' },
  waiting: { dot: 'bg-amber-400 text-white', text: 'text-amber-700', label: 'Waiting' },
  rejected: { dot: 'bg-rose-500 text-white', text: 'text-rose-700', label: 'Rejected' },
  todo: { dot: 'bg-[#1453ca] text-white ring-4 ring-[#1453ca]/15', text: 'text-[#1453ca]', label: 'To do' },
  'not-started': { dot: 'bg-slate-200 text-slate-500', text: 'text-slate-400', label: 'Not yet' },
}

function StepIcon({ s, n }: { s: StepState; n: number }) {
  if (s === 'done') return <Check size={15} strokeWidth={3} />
  if (s === 'rejected') return <X size={15} strokeWidth={3} />
  if (s === 'waiting') return <Clock size={14} strokeWidth={2.6} />
  if (s === 'todo') return <PenLine size={13} strokeWidth={2.6} />
  return <span className="text-[12px] font-bold">{n}</span>
}

/** Five steps in a row; tap a step to open it. */
export function LegalProgress({ steps, onOpen }: { steps: Step[]; onOpen: (s: Step) => void }) {
  const done = steps.filter((s) => s.state === 'done').length
  const nextIdx = steps.findIndex((s) => s.state !== 'done')
  return (
    <MCard className="p-4">
      <div className="flex items-baseline justify-between">
        <p className="text-[13px] font-bold text-slate-900">Legal documents</p>
        <p className="text-[12px] font-semibold text-slate-500">
          {done} of {steps.length} done
        </p>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="mt-4 grid grid-cols-5">
        {steps.map((s, i) => {
          const st = STYLE[s.state]
          return (
            <li key={s.key} className="relative">
              {i > 0 ? (
                <span
                  aria-hidden
                  className={cx(
                    'absolute top-[15px] right-1/2 left-[-50%] h-0.5',
                    steps[i - 1].state === 'done' ? 'bg-emerald-400' : 'bg-slate-200',
                  )}
                />
              ) : null}
              <button
                type="button"
                onClick={() => onOpen(s)}
                aria-label={`${STEP_LABEL[s.key]}: ${st.label}, ${s.note}`}
                className="relative flex min-h-[64px] w-full flex-col items-center gap-1"
              >
                <span
                  className={cx(
                    'grid h-8 w-8 place-items-center rounded-full',
                    st.dot,
                    i === nextIdx && s.state !== 'todo' && 'ring-4 ring-slate-300/40',
                  )}
                >
                  <StepIcon s={s.state} n={i + 1} />
                </span>
                <span className="text-[11px] leading-tight font-bold text-slate-800">{STEP_LABEL[s.key]}</span>
                <span className={cx('text-[10px] leading-tight font-semibold', st.text)}>{st.label}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </MCard>
  )
}

type Next = {
  tone: 'rose' | 'brand' | 'amber' | 'emerald'
  title: string
  text: string
  action?: { label: string; view: 'doc' | 'kyc' | 'pvc'; id?: string }
}

/** The single most useful thing to do now: rejected first, then documents to sign, then KYC / PVC gaps. */
export function nextStep(d: LegalData): Next {
  const rejected = d.legalDocs.find((x) => x.status === 'Resubmission Required')
  if (rejected)
    return {
      tone: 'rose',
      title: `${DOC_META[rejected.kind].short} was rejected`,
      text: pendingLine(rejected),
      action: { label: 'Upload again', ...docView(rejected.kind) },
    }
  const todo = [...d.legalDocs].filter((x) => x.status === 'Action Required').sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0]
  if (todo)
    return {
      tone: 'brand',
      title: `Sign the ${DOC_META[todo.kind].short}`,
      text: pendingLine(todo),
      action: { label: 'Open and upload', ...docView(todo.kind) },
    }
  const kycRejected = d.kycDocs.find((k) => k.rejected)
  if (kycRejected)
    return {
      tone: 'rose',
      title: `KYC: ${kycRejected.docType} was rejected`,
      text: kycRejected.verificationBadge ?? 'Upload the document again.',
      action: { label: 'Open KYC', view: 'kyc' },
    }
  const step = d.steps.find((s) => s.state === 'rejected' || s.state === 'todo')
  if (step)
    return {
      tone: step.state === 'rejected' ? 'rose' : 'brand',
      title: `${STEP_LABEL[step.key]}: ${step.note.toLowerCase()}`,
      text: 'Open it to see what is needed.',
      action: { label: `Open ${STEP_LABEL[step.key]}`, ...STEP_VIEW[step.key] },
    }
  if (d.steps.some((s) => s.state === 'waiting'))
    return {
      tone: 'amber',
      title: 'Nothing to do right now',
      text: 'Your documents are with the Legal team. We will tell you here if anything is needed.',
    }
  if (d.steps.every((s) => s.state === 'done'))
    return { tone: 'emerald', title: 'All legal documents are done', text: 'Your sites are legally cleared.' }
  return { tone: 'amber', title: 'Waiting for documents', text: 'The Legal team has not shared your documents yet. They will appear here.' }
}
const docView = (kind: string): { view: 'doc' | 'kyc' | 'pvc'; id?: string } =>
  kind === 'KYC' ? { view: 'kyc' } : kind === 'PVC' ? { view: 'pvc' } : { view: 'doc', id: kind }

const CARD: Record<Next['tone'], string> = {
  rose: 'border-rose-200 bg-rose-50',
  brand: 'border-[#bed7fa] bg-[#e8f2fc]',
  amber: 'border-amber-200 bg-amber-50',
  emerald: 'border-emerald-200 bg-emerald-50',
}
const ICON: Record<Next['tone'], string> = { rose: 'bg-rose-500', brand: 'bg-[#1453ca]', amber: 'bg-amber-500', emerald: 'bg-emerald-500' }

export function NextCard({ next, onAction }: { next: Next; onAction: (view: 'doc' | 'kyc' | 'pvc', id?: string) => void }) {
  const I = next.tone === 'emerald' ? PartyPopper : next.tone === 'amber' ? Clock : next.tone === 'rose' ? X : PenLine
  return (
    <section className={cx('rounded-2xl border p-4', CARD[next.tone])}>
      <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">What to do next</p>
      <div className="mt-2 flex gap-3">
        <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white', ICON[next.tone])}>
          <I size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] leading-snug font-bold text-slate-900">{next.title}</p>
          <p className="mt-0.5 text-[13px] text-slate-600">{next.text}</p>
        </div>
      </div>
      {next.action ? (
        <MButton
          block
          className="mt-3"
          variant={next.tone === 'rose' ? 'danger' : 'primary'}
          icon={ArrowRight}
          onClick={() => onAction(next.action!.view, next.action!.id)}
        >
          {next.action.label}
        </MButton>
      ) : null}
    </section>
  )
}
