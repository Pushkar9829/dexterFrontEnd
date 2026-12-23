// Terms of use: the Master Franchise Agreement clauses, searchable, one clause open at a time.
import { useState } from 'react'
import { CheckCircle2, Download, FileText, Mail, PhoneCall, Scale, SearchX } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { apiEnabled } from '@/lib/api'
import { useMobileUser, useMyScope } from '../data/mobileSession'
import { useMobileNav } from '../nav'
import { MButton, MCard, MEmpty, MFacts, MPill, MScreen, MSearch, MSection, MSegment } from '../ui'
import { Accordion } from './terms/Accordion'
import { CLAUSES, TERM_CATEGORIES, type TermCategory } from './terms/clauses'

const LINK =
  'inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-[#1453ca] active:bg-slate-50'

function Point({ text }: { text: string }) {
  const m = /^(\d+\.\d+)\s+(.*)$/.exec(text)
  return (
    <p className="flex gap-2.5">
      <span className="w-7 shrink-0 font-bold text-[#1453ca] tabular-nums">{m ? m[1] : '•'}</span>
      <span>{m ? m[2] : text}</span>
    </p>
  )
}

export default function Terms() {
  const toast = useToast()
  const user = useMobileUser()
  const { franchise } = useMyScope()
  const { go } = useMobileNav()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<'all' | TermCategory>('all')
  const [openId, setOpenId] = useState<string | null>('clause-1')

  const needle = q.trim().toLowerCase()
  const shown = CLAUSES.filter(
    (c) =>
      (cat === 'all' || c.category === cat) &&
      (!needle || [c.title, c.summary, c.section, ...c.details].some((t) => t.toLowerCase().includes(needle))),
  )

  return (
    <MScreen>
      <MCard className="p-4">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 size={22} />
          </span>
          <div className="min-w-0 flex-1">
            {/* live: whether and when it was signed is on the franchise's own agreement in Legal documents */}
            {apiEnabled ? null : <MPill tone="emerald">Digitally signed & active</MPill>}
            <h2 className="mt-1 text-[16px] font-bold text-slate-900">Master Franchise Agreement</h2>
            <p className="text-[12px] text-slate-500">
              <Scale size={12} className="mr-1 inline" />
              Statutory & franchise agreement · v2.4 (2026)
            </p>
          </div>
        </div>
        <div className="mt-4 border-t border-slate-100 pt-3">
          <MFacts
            items={[
              ...(apiEnabled ? [] : [{ label: 'Contract ref', value: 'DEX-MFA-2026-8812' }]),
              { label: 'Franchise partner', value: franchise?.name ?? user?.name ?? '—' },
              ...(apiEnabled ? [] : [{ label: 'Signed on', value: '12 Jan 2026, 11:32 AM' }]),
              { label: 'Jurisdiction', value: 'New Delhi (India)' },
            ]}
          />
        </div>
        <MButton
          variant="soft"
          block
          size="md"
          icon={apiEnabled ? FileText : Download}
          className="mt-4"
          onClick={() =>
            apiEnabled ? go('legal') : toast.info('Downloading agreement', 'Your signed agreement copy (PDF) is being prepared.')
          }
        >
          {apiEnabled ? 'Open my agreement' : 'Download signed copy'}
        </MButton>
      </MCard>

      <MSearch value={q} onChange={setQ} placeholder="Search clauses, e.g. uptime, payout, penalty" />
      <MSegment value={cat} onChange={setCat} options={TERM_CATEGORIES} />

      {shown.length ? (
        <div className="space-y-2.5">
          {shown.map((c) => (
            <Accordion
              key={c.id}
              id={c.id}
              icon={FileText}
              tag={c.section}
              badge={c.badge}
              title={c.title}
              summary={c.summary}
              open={openId === c.id || !!needle}
              onToggle={() => setOpenId(openId === c.id ? null : c.id)}
            >
              {c.details.map((d) => (
                <Point key={d} text={d} />
              ))}
            </Accordion>
          ))}
        </div>
      ) : (
        <MEmpty icon={SearchX} title={`No clause matches “${q.trim()}”`} text="Try a word like cash, uptime or payout." />
      )}

      <MSection title="Questions about your agreement?">
        <MCard className="p-4">
          <p className="text-[14px] text-slate-600">The Legal & Compliance desk is open Monday to Saturday, 9:30 AM to 6:30 PM.</p>
          <div className="mt-3 flex gap-2">
            <a href="tel:18002008899" className={LINK}>
              <PhoneCall size={16} /> 1800-200-8899
            </a>
            <a href="mailto:legal@dexterindia.in" className={LINK}>
              <Mail size={16} /> Email legal
            </a>
          </div>
        </MCard>
      </MSection>
    </MScreen>
  )
}
