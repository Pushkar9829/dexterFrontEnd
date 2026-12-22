// Site documents that are not shown anywhere else in the app (UAT 05.12.2026, app p4: no duplicates).
// Legal already shows LOI, affidavit, agreement, KYC, PVC and every "other document" record; Accounts shows
// TDS letters and WLA statements. What is left is each site's bank mandate original.
import { useMemo, useState } from 'react'
import { Check, Download, SearchX } from 'lucide-react'
import { currentVersion, docTitle, recordAccess, useLegal, type DocKind } from '@/data/legal'
import { fmtDate, useMobileUser, useMyScope } from '@/mobile/data/mobileSession'
import { useToast } from '@/ds/useToast'
import { MButton, MCard, MEmpty, MList, MSearch, MSection, MSegment, cx } from '@/mobile/ui'

type DownloadDoc = {
  id: string
  title: string
  category: string
  format: string
  size: string
  date: string
  site: string
  legalDocId?: string
}
/** Kinds the Legal screen already lists — never repeated here. */
const IN_LEGAL = new Set<DocKind>(['LOI', 'AFF', 'AGR', 'KYC', 'PVC'])
const CATEGORY: Partial<Record<DocKind, string>> = { BNK: 'Bank mandate' }

export default function GeneralDocs() {
  const toast = useToast()
  const user = useMobileUser()
  const { frId } = useMyScope()
  const legal = useLegal()
  const [site, setSite] = useState('All')
  const [q, setQ] = useState('')
  const [saved, setSaved] = useState<string[]>([])
  const docs = useMemo<DownloadDoc[]>(() => {
    const legalSites = new Map(legal.sites.filter((s) => s.franchiseId === frId).map((s) => [s.id, s]))
    return legal.docs
      .filter((d) => legalSites.has(d.siteId) && !IN_LEGAL.has(d.kind))
      .map((d) => {
        const v = currentVersion(d)
        const s = legalSites.get(d.siteId)
        return {
          id: d.id,
          legalDocId: d.id,
          title: `${docTitle(d)} ${d.version}`,
          category: CATEGORY[d.kind] ?? d.kind,
          format: 'PDF',
          size: `${v.sizeMb.toFixed(1)} MB`,
          date: fmtDate(v.sharedAt ?? v.createdAt),
          site: s?.atmId || s?.location || d.siteId,
        }
      })
  }, [legal, frId])
  const sites = ['All', ...Array.from(new Set(docs.map((d) => d.site)))]
  const download = (d: DownloadDoc) => {
    if (d.legalDocId) recordAccess(d.legalDocId, 'Downloaded', 'Mobile app', { name: user?.name ?? 'Franchisee', role: 'Franchisee' })
    setSaved((p) => (p.includes(d.id) ? p : [...p, d.id]))
    toast.success('Saved', d.title)
  }
  const shown = docs.filter((d) => (site === 'All' || d.site === site) && `${d.title} ${d.site}`.toLowerCase().includes(q.toLowerCase()))

  return (
    <MSection title="Site documents">
      <div className="space-y-3">
        {docs.length > 4 ? <MSearch value={q} onChange={setQ} placeholder="Search by document or ATM ID" /> : null}
        {sites.length > 2 ? (
          <MSegment
            value={site}
            onChange={setSite}
            options={sites.map((c) => ({ value: c, label: c, count: c === 'All' ? docs.length : docs.filter((d) => d.site === c).length }))}
          />
        ) : null}
        {shown.length ? (
          <MList>
            {shown.map((d) => {
              const done = saved.includes(d.id)
              return (
                <div key={d.id} className="flex min-h-[64px] items-center gap-3 px-3.5 py-2.5">
                  <span
                    className={cx(
                      'grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[10px] font-extrabold',
                      d.format === 'PDF'
                        ? 'bg-rose-50 text-rose-700'
                        : d.format.startsWith('XLS')
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-sky-50 text-sky-700',
                    )}
                  >
                    {d.format}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold text-slate-900">{d.title}</span>
                    <span className="mt-0.5 block truncate text-[12px] text-slate-500">
                      {d.category} · {d.size} · {d.date} · {d.site}
                    </span>
                  </span>
                  <MButton
                    size="md"
                    variant={done ? 'soft' : 'primary'}
                    icon={done ? Check : Download}
                    onClick={() => download(d)}
                    className="shrink-0"
                  >
                    {done ? 'Saved' : 'Get'}
                  </MButton>
                </div>
              )
            })}
          </MList>
        ) : (
          <MCard>
            <MEmpty
              icon={SearchX}
              title={docs.length ? 'Nothing matches' : 'No site documents here'}
              text={docs.length ? 'Try another word or ATM.' : 'Site documents that are not in Accounts or Legal will appear here.'}
            />
          </MCard>
        )}
      </div>
    </MSection>
  )
}
