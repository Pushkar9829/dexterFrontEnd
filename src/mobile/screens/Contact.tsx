// Help desk: central helpline first, then the engineers for the chosen site by escalation level
// (Level 1 = site's field engineer from Site Master, Level 2 = relationship manager, Level 3 = management).
import { useMemo, useState } from 'react'
import { Clock, Headphones, Mail, MapPin, Phone } from 'lucide-react'
import { useMyScope } from '../data/mobileSession'
import { MBanner, MCard, MField, MHero, MScreen, MSection, MSelect } from '../ui'
import { EngineerCard, type EngineerItem } from './contact/EngineerCard'

const ROLE: Record<EngineerItem['category'], { title: string; subRole: string }> = {
  ATM: { title: 'ATM Engineer', subRole: 'Hardware, Cash Dispenser, Cassettes & Machine Terminal' },
  Network: { title: 'Network Engineer', subRole: '4G LTE Router, VSAT Antenna, SIM Card & Line Connectivity' },
  UPS: { title: 'UPS Engineer', subRole: 'UPS Inverter, Battery Bank Backup, Power Trip & Line Voltage' },
}

// Level 2 / 3: same structure (ATM, Network, UPS), details blank till allocation (as in v1).
const LEVEL_2_DATA: EngineerItem[] = [
  { category: 'ATM', title: 'ATM Engineer', subRole: 'Hardware Escalation & OEM Vendor Lead (Level 2)', name: '', mobile: '' },
  { category: 'Network', title: 'Network Engineer', subRole: 'Network NOC & Telco ISP Escalation Lead (Level 2)', name: '', mobile: '' },
  { category: 'UPS', title: 'UPS Engineer', subRole: 'Power Infrastructure & OEM Battery Lead (Level 2)', name: '', mobile: '' },
]
const LEVEL_3_DATA: EngineerItem[] = [
  { category: 'ATM', title: 'ATM Engineer', subRole: 'ATM Engineering Head & Technical Director (Level 3)', name: '', mobile: '' },
  {
    category: 'Network',
    title: 'Network Engineer',
    subRole: 'Network Infrastructure Head & Security Lead (Level 3)',
    name: '',
    mobile: '',
  },
  { category: 'UPS', title: 'UPS Engineer', subRole: 'Facilities & Power Infrastructure Head (Level 3)', name: '', mobile: '' },
]

const LEVELS = [
  { value: '1', label: 'Level 1', sub: 'Ground team' },
  { value: '2', label: 'Level 2', sub: 'Admin / ops' },
  { value: '3', label: 'Level 3', sub: 'Management' },
] as const

const HERO_LINK = 'flex h-12 items-center justify-center gap-2 rounded-xl text-[14px] font-semibold transition active:scale-[0.98]'

export default function Contact() {
  const { sites } = useMyScope()
  const [level, setLevel] = useState<'1' | '2' | '3'>('1')
  const [selectedSite, setSelectedSite] = useState<string>(() => sites[0]?.siteId ?? '')
  const site = sites.find((x) => x.siteId === selectedSite) ?? sites[0]
  const siteOptions = useMemo(
    () => sites.map((x) => ({ id: x.siteId, name: `${x.siteId} – ${x.location.split(',')[0]}`, atmId: x.atmId })),
    [sites],
  )

  const level1: EngineerItem[] = (['ATM', 'Network', 'UPS'] as const).map((cat) => {
    const e =
      site?.engineer && (site.engineer.type === cat || (cat === 'Network' && site.engineer.type === 'NET')) ? site.engineer : undefined
    return { category: cat, ...ROLE[cat], name: e?.name ?? '', mobile: e?.mobile ? `+91 ${e.mobile}` : '' }
  })
  const level2: EngineerItem[] = LEVEL_2_DATA.map((x) =>
    site?.manager ? { ...x, name: `${site.manager.name} (RM)`, mobile: site.manager.mobile ? `+91 ${site.manager.mobile}` : '' } : x,
  )
  const engineers = level === '1' ? level1 : level === '2' ? level2 : LEVEL_3_DATA

  return (
    <MScreen>
      <MHero
        tone="sky"
        icon={Headphones}
        eyebrow="Central operations help desk"
        title="+91 89540 08232"
        subtitle="24x7 ticket logging · wla@dexterindia.com"
      >
        <div className="grid grid-cols-2 gap-2">
          <a href="tel:+918954008232" className={`${HERO_LINK} bg-white text-sky-700 shadow-sm`}>
            <Phone size={17} /> Call
          </a>
          <a href="mailto:wla@dexterindia.com" className={`${HERO_LINK} bg-white/20 text-white`}>
            <Mail size={17} /> Email
          </a>
        </div>
        <p className="mt-2.5 flex items-center gap-1.5 text-[12px] text-white/85">
          <Clock size={14} /> Support hours: Mon – Sat, 9:00 AM – 7:00 PM
        </p>
      </MHero>

      <MSection title="Engineer for your site">
        <MCard className="space-y-3 p-3.5">
          {siteOptions.length > 1 ? (
            <MField label="Select ATM Site / Kiosk" htmlFor="help-site">
              <MSelect id="help-site" value={site?.siteId ?? ''} onChange={(e) => setSelectedSite(e.target.value)}>
                {siteOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.atmId})
                  </option>
                ))}
              </MSelect>
            </MField>
          ) : (
            <p className="text-[14px] font-semibold text-slate-900">{site ? `${site.siteId} · ${site.atmId}` : 'No site mapped yet'}</p>
          )}
          <p className="flex items-start gap-1.5 text-[12px] text-slate-500">
            <MapPin size={14} className="mt-px shrink-0" />
            <span>{site ? site.address || site.location : 'Call the help desk to get your site linked.'}</span>
          </p>
        </MCard>
      </MSection>

      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-200/60 p-1">
        {LEVELS.map((l) => (
          <button
            key={l.value}
            type="button"
            role="tab"
            aria-selected={level === l.value}
            onClick={() => setLevel(l.value)}
            className={`flex h-12 flex-col items-center justify-center rounded-lg transition ${level === l.value ? 'bg-white text-[#1e3f95] shadow-sm' : 'text-slate-600'}`}
          >
            <span className="text-[13px] font-bold">{l.label}</span>
            <span className="text-[11px] opacity-75">{l.sub}</span>
          </button>
        ))}
      </div>

      {level === '1' ? (
        <MBanner tone="info" title="Level 1: field engineers">
          Call them first for a breakdown: ATM machine, network or UPS power.
        </MBanner>
      ) : (
        <MBanner tone="warning" title={`Level ${level}: escalation`}>
          Escalate here only if Level {Number(level) - 1} could not fix it. Some contacts are still being assigned.
        </MBanner>
      )}

      <div className="space-y-3">
        {engineers.map((eng) => (
          <EngineerCard key={eng.category} eng={eng} level={Number(level)} />
        ))}
      </div>
    </MScreen>
  )
}
