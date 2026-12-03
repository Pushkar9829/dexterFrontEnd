// Documents shared with this franchise: current originals of its legal documents + other site documents on file.
import { useMemo, useState } from 'react'
import { Check, Download, SearchX } from 'lucide-react'
import { currentVersion, docTitle, recordAccess, useLegal } from '@/data/legal'
import { useOtherDocRecords } from '@/data/legalOtherDocs'
import { fmtDate, useMobileUser, useMyScope } from '@/pages/mobile/data/mobileSession'
import { useToast } from '~/ds/useToast'
import { MButton, MCard, MEmpty, MList, MSearch, MSegment, cx } from '../../ui'

type Cat = 'Bank Mandate' | 'Agreements' | 'Legal' | 'Other'
type DownloadDoc = { id: string; title: string; category: Cat; format: string; size: string; date: string; site: string; legalDocId?: string }
const LEGAL_CAT: Record<string, Cat> = { AGR: 'Agreements', BNK: 'Bank Mandate', LOI: 'Legal', AFF: 'Legal' }
const OTHER_CAT = (c: string): Cat => (c === 'Bank Mandate' ? 'Bank Mandate' : c === 'Rent Agreement' ? 'Agreements' : ['Power of Attorney', 'Indemnity Bond', 'Board Resolution', 'NOC Clearance'].includes(c) ? 'Legal' : 'Other')
const CATS = ['All', 'Bank Mandate', 'Agreements', 'Legal', 'Other'] as const

export default function GeneralDocs() {
  const toast = useToast()
  const user = useMobileUser()
  const { frId, siteIds } = useMyScope()
  const legal = useLegal()
  const other = useOtherDocRecords().records
  const [cat, setCat] = useState<(typeof CATS)[number]>('All')
  const [q, setQ] = useState('')
  const [saved, setSaved] = useState<string[]>([])
  const docs = useMemo<DownloadDoc[]>(() => {
    const legalSites = new Map(legal.sites.filter((s) => s.franchiseId === frId).map((s) => [s.id, s]))
    const fromLegal = legal.docs
      .filter((d) => legalSites.has(d.siteId))
      .map((d) => {
        const v = currentVersion(d)
        return { id: d.id, legalDocId: d.id, title: `${docTitle(d)} ${d.version}`, category: LEGAL_CAT[d.kind] ?? 'Legal', format: 'PDF', size: `${v.sizeMb.toFixed(1)} MB`, date: fmtDate(v.sharedAt ?? v.createdAt), site: legalSites.get(d.siteId)?.location ?? d.siteId }
      })
    const fromOther = other
      .filter((r) => siteIds.has(r.siteId))
      .flatMap((r) => r.documents.map((f, i) => ({ id: `${r.id}-${i}`, title: `${r.docTitle} — ${f.name}`, category: OTHER_CAT(r.category), format: (f.name.split('.').pop() ?? 'pdf').toUpperCase().slice(0, 4), size: `${Math.round(f.sizeKb)} KB`, date: r.issueDate || fmtDate(r.updatedAt), site: r.atmId })))
    return [...fromLegal, ...fromOther]
  }, [legal, other, frId, siteIds])
  const download = (d: DownloadDoc) => {
    if (d.legalDocId) recordAccess(d.legalDocId, 'Downloaded', 'Mobile app', { name: user?.name ?? 'Franchisee', role: 'Franchisee' })
    setSaved((p) => (p.includes(d.id) ? p : [...p, d.id]))
    toast.success('Saved', d.title)
  }
  const shown = docs.filter((d) => (cat === 'All' || d.category === cat) && d.title.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="space-y-3">
      <MSearch value={q} onChange={setQ} placeholder="Search, e.g. Agreement, Bank Mandate" />
      <MSegment value={cat} onChange={setCat} options={CATS.map((c) => ({ value: c, label: c, count: c === 'All' ? docs.length : docs.filter((d) => d.category === c).length }))} />
      {shown.length ? (
        <MList>
          {shown.map((d) => {
            const done = saved.includes(d.id)
            return (
              <div key={d.id} className="flex min-h-[64px] items-center gap-3 px-3.5 py-2.5">
                <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[10px] font-extrabold', d.format === 'PDF' ? 'bg-rose-50 text-rose-700' : d.format.startsWith('XLS') ? 'bg-emerald-50 text-emerald-700' : 'bg-sky-50 text-sky-700')}>{d.format}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-slate-900">{d.title}</span>
                  <span className="mt-0.5 block truncate text-[12px] text-slate-500">
                    {d.category} · {d.size} · {d.date} · {d.site}
                  </span>
                </span>
                <MButton size="md" variant={done ? 'soft' : 'primary'} icon={done ? Check : Download} onClick={() => download(d)} className="shrink-0">
                  {done ? 'Saved' : 'Get'}
                </MButton>
              </div>
            )
          })}
        </MList>
      ) : (
        <MCard>
          <MEmpty icon={SearchX} title={docs.length ? 'Nothing matches' : 'No documents yet'} text={docs.length ? 'Try another word or category.' : 'Documents shared with your franchise will appear here.'} />
        </MCard>
      )}
    </div>
  )
}
