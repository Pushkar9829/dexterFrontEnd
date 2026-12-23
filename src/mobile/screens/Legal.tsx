// Legal documents: where the franchise stands in LOI → Affidavit → Agreement → KYC → PVC, what to do next, each
// document's record (view, upload the signed copy), and the PVC / cheque / other-document registers.
// Same data and actions as v1.
import { Bell, CreditCard, FileCheck, FileSignature, FileText, FolderOpen, Landmark, Scale } from 'lucide-react'
import { LEGAL_SEQUENCE, type LegalDocKey } from '@/data/network'
import { useView } from '../nav'
import { MBanner, MButton, MList, MPill, MRow, MScreen, MSection, MSkeleton, type Tone } from '../ui'
import { LegalProgress, NextCard, nextStep } from './legal/Progress'
import DocView, { docStatusLabel, docTone, rankDoc } from './legal/DocView'
import KycView from './legal/KycView'
import PvcView from './legal/PvcView'
import ChequesView from './legal/ChequesView'
import NewCheque from './legal/NewCheque'
import { NoticesView, OtherDocsView } from './legal/OtherViews'
import { STEP_KIND, STEP_VIEW, useLegalData, type Step, type StepState } from './legal/useLegalData'
import { DOC_META, type DocKind } from '@/data/legal'

type View = 'list' | 'doc' | 'kyc' | 'pvc' | 'cheques' | 'cheque-new' | 'other' | 'notices'

const ICON: Record<LegalDocKey, typeof Scale> = {
  LOI: FileText,
  Affidavit: Scale,
  Agreement: FileSignature,
  KYC: CreditCard,
  PVC: FileCheck,
}
const ROW_TITLE: Record<LegalDocKey, string> = {
  LOI: 'Letter of Intent (LOI)',
  Affidavit: 'Affidavit',
  Agreement: 'Franchise agreement',
  KYC: 'KYC and bank details',
  PVC: 'Police verification (PVC)',
}
const STATE_TONE: Record<StepState, Tone> = { done: 'emerald', waiting: 'amber', rejected: 'rose', todo: 'brand', 'not-started': 'slate' }
const STATE_WORD: Record<StepState, string> = {
  done: 'Done',
  waiting: 'Waiting',
  rejected: 'Rejected',
  todo: 'To do',
  'not-started': 'Not yet',
}
const ORDER: Record<StepState, number> = { rejected: 0, todo: 1, waiting: 2, 'not-started': 3, done: 4 }

export default function Legal() {
  const data = useLegalData()
  const { view, id, open, close } = useView<View>('list')

  if (view === 'doc' && id) return <DocView data={data} kind={id as DocKind} />
  if (view === 'kyc') return <KycView data={data} />
  if (view === 'pvc') return <PvcView data={data} />
  if (view === 'cheques') return <ChequesView data={data} onAdd={() => open('cheque-new')} />
  if (view === 'cheque-new') return <NewCheque data={data} onDone={close} />
  if (view === 'other') return <OtherDocsView data={data} />
  if (view === 'notices') return <NoticesView data={data} />

  const openStep = (s: Step) => open(STEP_VIEW[s.key].view, STEP_VIEW[s.key].id)
  const steps = [...data.steps].sort(
    (a, b) => ORDER[a.state] - ORDER[b.state] || LEGAL_SEQUENCE.indexOf(a.key) - LEGAL_SEQUENCE.indexOf(b.key),
  )
  // agreements / mandates outside the five steps (MF agreement, SMF agreement, bank mandate): a row only when one exists
  const stepKinds = Object.values(STEP_KIND)
  const extraKinds = [...new Set(data.legalDocs.map((d) => d.kind))]
    .filter((k) => !stepKinds.includes(k))
    .map((kind) => ({ kind, worst: data.legalDocs.filter((d) => d.kind === kind).sort((a, b) => rankDoc(a) - rankDoc(b))[0]! }))
  const others = data.otherDocs.filter((d) => d.category !== 'Legal Notice') // notices have their own row
  const otherAttention = others.filter((d) => d.status === 'Action Required' || d.status === 'Expired').length
  const firstLoad = data.load.loading && !data.load.loaded

  return (
    <MScreen>
      {data.load.error ? (
        <MBanner
          tone="error"
          title="Could not load your legal documents"
          action={
            <MButton size="md" variant="secondary" onClick={() => void data.reload()}>
              Try again
            </MButton>
          }
        >
          Check your internet connection and try again.
        </MBanner>
      ) : null}

      {firstLoad ? (
        <MSkeleton rows={4} />
      ) : (
        <>
          <LegalProgress steps={data.steps} onOpen={openStep} />
          <NextCard next={nextStep(data)} onAction={(v, x) => open(v, x)} />

          <MSection title="Documents">
            <MList>
              {steps.map((s) => (
                <MRow
                  key={s.key}
                  icon={ICON[s.key]}
                  tone={STATE_TONE[s.state]}
                  title={ROW_TITLE[s.key]}
                  subtitle={s.note}
                  right={<MPill tone={STATE_TONE[s.state]}>{STATE_WORD[s.state]}</MPill>}
                  onClick={() => openStep(s)}
                />
              ))}
              {extraKinds.map(({ kind, worst }) => (
                <MRow
                  key={kind}
                  icon={FileSignature}
                  tone={docTone(worst.status)}
                  title={DOC_META[kind].title}
                  right={<MPill tone={docTone(worst.status)}>{docStatusLabel(worst.status)}</MPill>}
                  onClick={() => open('doc', kind)}
                />
              ))}
            </MList>
          </MSection>

          <MSection title="Registers">
            <MList>
              <MRow
                icon={Landmark}
                tone="indigo"
                title="Security cheques"
                subtitle={
                  data.cheques.length
                    ? `${data.cheques.length} cheque${data.cheques.length === 1 ? '' : 's'} · ${data.chequeAck}`
                    : 'No cheques submitted'
                }
                onClick={() => open('cheques')}
              />
              <MRow
                icon={FolderOpen}
                tone="violet"
                title="Other documents"
                subtitle={others.length ? `${others.length} on record` : 'Bank mandate, NOC, rent agreement…'}
                right={otherAttention ? <MPill tone="rose">{otherAttention} need action</MPill> : undefined}
                onClick={() => open('other')}
              />
              <MRow
                icon={Bell}
                tone="amber"
                title="Legal notices"
                subtitle={data.notices[0]?.docTitle || 'Official notices from the Legal team'}
                right={
                  data.notices.length ? (
                    <MPill tone="slate" dot={false}>
                      {data.notices.length}
                    </MPill>
                  ) : undefined
                }
                onClick={() => open('notices')}
              />
            </MList>
          </MSection>
        </>
      )}
    </MScreen>
  )
}
