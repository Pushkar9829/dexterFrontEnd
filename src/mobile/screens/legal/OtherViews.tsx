// Other legal documents on record (bank mandate, NOC, rent agreement …) and legal notices.
import { useState } from 'react'
import { Bell, Eye, FolderOpen } from 'lucide-react'
import type { OtherDocRecord } from '@/data/legalOtherDocs'
import { fmtDate } from '@/mobile/data/mobileSession'
import { MBanner, MCard, MEmpty, MFacts, MList, MPill, MRow, MScreen, MSection, MSheet, toneOfStatus } from '@/mobile/ui'
import { useViewFile } from './files'
import type { LegalData } from './useLegalData'

const RANK: Record<string, number> = { 'Action Required': 0, Expired: 1, 'Pending Review': 2, Verified: 3 }

/** Status words of the admin register (stored 'Action Required' is called Returned there). */
const statusLabel = (s: string) => (s === 'Action Required' ? 'Returned' : s === 'Pending Review' ? 'Pending review' : s)
function Status({ s, overdue }: { s: string; overdue?: boolean }) {
  if (overdue) return <MPill tone="rose">Overdue</MPill>
  return <MPill tone={s === 'Action Required' ? 'rose' : toneOfStatus(s)}>{statusLabel(s)}</MPill>
}

/** Why it was returned / archived, and the attached files; the same for documents and notices. */
function Reason({ r }: { r: OtherDocRecord }) {
  const s: string = r.status
  if (!r.statusReason || (s !== 'Action Required' && s !== 'Archived')) return null
  return (
    <MBanner tone={s === 'Archived' ? 'info' : 'warning'} title={s === 'Archived' ? 'Archived' : 'Returned for correction'}>
      {r.statusReason}
      {r.statusChangedAt ? ` · ${fmtDate(r.statusChangedAt)}` : ''}
    </MBanner>
  )
}
function Files({ r }: { r: OtherDocRecord }) {
  const viewFile = useViewFile()
  if (!r.documents.length) return <p className="text-[13px] text-slate-500">No files attached.</p>
  return (
    <MSection title="Files">
      <MList>
        {r.documents.map((f, i) => (
          <MRow
            key={`${f.fileId ?? f.name}-${i}`}
            icon={Eye}
            tone="sky"
            title={f.name}
            subtitle={`${Math.round(f.sizeKb)} KB`}
            onClick={() => viewFile(f)}
          />
        ))}
      </MList>
    </MSection>
  )
}

export function OtherDocsView({ data }: { data: LegalData }) {
  const [open, setOpen] = useState<OtherDocRecord | null>(null)
  const list = data.otherDocs.filter((d) => d.category !== 'Legal Notice').sort((a, b) => (RANK[a.status] ?? 4) - (RANK[b.status] ?? 4))
  return (
    <MScreen>
      {list.length ? (
        <MList>
          {list.map((d) => (
            <MRow
              key={d.id}
              icon={FolderOpen}
              tone="violet"
              title={d.docTitle || d.category}
              subtitle={`${d.atmId} · ${d.category}${d.docRefNumber ? ` · ${d.docRefNumber}` : ''}${d.expiryDate ? ` · expires ${d.expiryDate}` : ''}`}
              right={<Status s={d.status} />}
              onClick={() => setOpen(d)}
            />
          ))}
        </MList>
      ) : (
        <MCard>
          <MEmpty
            icon={FolderOpen}
            title="No other documents"
            text="Bank mandates, NOCs and similar documents appear here once the Legal team records them."
          />
        </MCard>
      )}
      {open ? (
        <MSheet open title={open.docTitle || open.category} subtitle={`${open.atmId} · ${open.siteId}`} onClose={() => setOpen(null)}>
          <Status s={open.status} />
          <Reason r={open} />
          <MFacts
            items={[
              { label: 'Category', value: open.category },
              { label: 'Reference number', value: open.docRefNumber },
              { label: 'Issuing authority', value: open.issuingAuthority },
              { label: 'Issue date', value: open.issueDate },
              { label: 'Expiry date', value: open.expiryDate },
              { label: 'Verified by', value: open.verifiedBy },
              { label: 'Verified on', value: open.verificationDate },
              open.remark ? { label: 'Remark', value: open.remark } : null,
            ]}
          />
          <Files r={open} />
        </MSheet>
      ) : null}
    </MScreen>
  )
}

export function NoticesView({ data }: { data: LegalData }) {
  const [id, setId] = useState<string | null>(null)
  const open = data.notices.find((n) => n.id === id)
  return (
    <MScreen>
      {data.notices.length ? (
        <MList>
          {data.notices.map((n) => (
            <MRow
              key={n.id}
              icon={Bell}
              tone={n.overdue ? 'rose' : 'amber'}
              title={n.docTitle || 'Legal notice'}
              subtitle={[n.atmId, n.noticeType, n.issueDate && `dated ${n.issueDate}`, n.replyDueDate && `reply by ${n.replyDueDate}`]
                .filter(Boolean)
                .join(' · ')}
              right={<Status s={n.status} overdue={n.overdue} />}
              onClick={() => setId(n.id)}
            />
          ))}
        </MList>
      ) : (
        <MCard>
          <MEmpty
            icon={Bell}
            title="No legal notices"
            text="Official legal notices issued by the Dexter Legal team show here. Alerts and reminders are under Notifications."
          />
        </MCard>
      )}
      {open ? (
        <MSheet open title={open.docTitle || 'Legal notice'} subtitle={`${open.atmId} · ${open.siteId}`} onClose={() => setId(null)}>
          <div className="flex flex-wrap gap-2">
            {open.overdue ? <Status s={open.status} overdue /> : null}
            <Status s={open.status} />
          </div>
          <Reason r={open} />
          <MFacts
            items={[
              { label: 'Notice reference no.', value: open.docRefNumber },
              { label: 'Issuing authority', value: open.issuingAuthority },
              { label: 'Notice type', value: open.noticeType },
              { label: 'Notice date', value: open.issueDate },
              { label: 'Date of receipt', value: open.receivedDate },
              { label: 'Reply due date', value: open.replyDueDate },
              { label: 'Expiry / validity date', value: open.expiryDate },
              { label: 'ATM ID', value: open.atmId },
              { label: 'Site ID', value: open.siteId },
              open.remark ? { label: 'Remark', value: open.remark } : null,
            ]}
          />
          <Files r={open} />
        </MSheet>
      ) : null}
    </MScreen>
  )
}
