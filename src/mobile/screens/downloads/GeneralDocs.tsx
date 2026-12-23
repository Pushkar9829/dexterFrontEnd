// Site documents that are not shown anywhere else in the app (UAT 05.12.2026, app p4: no duplicates).
// Legal already shows LOI, affidavit, agreement, KYC, PVC and every "other document" record; Accounts shows
// TDS letters and WLA statements. What is left is each site's bank mandate original.
import { useMemo, useState } from 'react'
import { Eye, SearchX } from 'lucide-react'
import { DOC_META, currentVersion, docTitle, recordAccess, useLegal, type DocKind } from '@/data/legal'
import { fmtDate, useMobileUser, useMyScope } from '@/mobile/data/mobileSession'
import { useToast } from '@/ds/useToast'
import { MButton, MCard, MEmpty, MList, MPill, MSearch, MSection, MSegment } from '@/mobile/ui'
import { openFile } from '../accounts/gstApi'
import { docStatusLabel } from '../legal/DocView'

type DownloadDoc = {
  id: string
  title: string
  category: string
  status: string
  due: string
  size: string
  date: string
  site: string
  fileId?: string
}
/** Kinds the Legal screen already lists — never repeated here. */
const IN_LEGAL = new Set<DocKind>(['LOI', 'AFF', 'AGR', 'KYC', 'PVC'])

export default function GeneralDocs() {
  const toast = useToast()
  const user = useMobileUser()
  const { frId } = useMyScope()
  const legal = useLegal()
  const [site, setSite] = useState('All')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState('')
  const docs = useMemo<DownloadDoc[]>(() => {
    const legalSites = new Map(legal.sites.filter((s) => s.franchiseId === frId).map((s) => [s.id, s]))
    return legal.docs
      .filter((d) => legalSites.has(d.siteId) && !IN_LEGAL.has(d.kind))
      .map((d) => {
        const v = currentVersion(d)
        const s = legalSites.get(d.siteId)
        return {
          id: d.id,
          fileId: v?.fileId,
          title: `${docTitle(d)} ${d.version}`,
          category: DOC_META[d.kind]?.short ?? d.kind,
          status: d.status,
          due: d.status === 'Approved' || !d.dueDate ? '' : fmtDate(d.dueDate),
          size: v?.sizeMb ? `${v.sizeMb.toFixed(1)} MB` : '',
          date: fmtDate(v?.sharedAt ?? v?.createdAt),
          site: s?.atmId || s?.location || d.siteId,
        }
      })
  }, [legal, frId])
  const sites = ['All', ...Array.from(new Set(docs.map((d) => d.site)))]
  // client 14.12.2026: legal documents are view only in the app, so the file is opened, not saved
  const view = async (d: DownloadDoc) => {
    if (!d.fileId) return
    setBusy(d.id)
    try {
      await openFile(d.fileId)
      recordAccess(d.id, 'Viewed', 'Mobile app', { name: user?.name ?? 'Franchisee', role: 'Franchisee' })
    } catch {
      toast.error('Could not open the document', 'Ask your CRM executive for a copy if this keeps happening.')
    } finally {
      setBusy('')
    }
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
            {shown.map((d) => (
              <div key={d.id} className="flex min-h-[64px] items-center gap-3 px-3.5 py-2.5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-50 text-[10px] font-extrabold text-rose-700">
                  PDF
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-slate-900">{d.title}</span>
                  <span className="mt-0.5 block truncate text-[12px] text-slate-500">
                    {[d.category, d.size, d.date, d.site].filter(Boolean).join(' · ')}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-slate-500">
                    <MPill>{docStatusLabel(d.status)}</MPill>
                    {d.due ? `Due by ${d.due}` : null}
                  </span>
                </span>
                <MButton
                  size="md"
                  icon={d.fileId ? Eye : undefined}
                  disabled={!d.fileId}
                  loading={busy === d.id}
                  onClick={() => void view(d)}
                  className="shrink-0"
                >
                  {d.fileId ? 'View' : 'No file'}
                </MButton>
              </div>
            ))}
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
