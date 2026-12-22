// Other legal documents on record (bank mandate, NOC, rent agreement …) and legal notices.
import { useState } from 'react'
import { Bell, FolderOpen } from 'lucide-react'
import type { OtherDocRecord } from '@/data/legalOtherDocs'
import { fmtDateTime } from '@/mobile/data/mobileSession'
import { MCard, MEmpty, MFacts, MList, MPill, MRow, MScreen, MSheet } from '@/mobile/ui'
import type { LegalData } from './useLegalData'

const RANK: Record<string, number> = { 'Action Required': 0, Expired: 1, 'Pending Review': 2, Verified: 3 }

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
              subtitle={`${d.atmId} · ${d.category}${d.docRefNumber ? ` · ${d.docRefNumber}` : ''}${d.expiryDate ? ` · valid till ${d.expiryDate}` : ''}`}
              right={<MPill>{d.status}</MPill>}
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
        <MSheet open title={open.docTitle || open.category} subtitle={`${open.atmId} · ${open.category}`} onClose={() => setOpen(null)}>
          <MPill>{open.status}</MPill>
          <MFacts
            items={[
              { label: 'Reference number', value: open.docRefNumber },
              { label: 'Issued by', value: open.issuingAuthority },
              { label: 'Issue date', value: open.issueDate },
              { label: 'Valid till', value: open.expiryDate },
              { label: 'Verified by', value: open.verifiedBy },
              { label: 'Verified on', value: open.verificationDate },
              {
                label: 'Files',
                value: open.documents.length ? open.documents.map((f) => `${f.name} (${Math.round(f.sizeKb)} KB)`).join(', ') : '—',
              },
              open.remark ? { label: 'Remark', value: open.remark } : null,
            ]}
          />
        </MSheet>
      ) : null}
    </MScreen>
  )
}

export function NoticesView({ data }: { data: LegalData }) {
  return (
    <MScreen>
      {data.notices.length ? (
        <MList>
          {data.notices.map((n) => (
            <div key={n.id} className="px-3.5 py-3">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 text-[14px] font-semibold text-slate-900">{n.title}</p>
                <MPill>{n.status}</MPill>
              </div>
              {n.text ? <p className="mt-0.5 text-[13px] text-slate-600">{n.text}</p> : null}
              <p className="mt-1 text-[11px] text-slate-400">
                {n.atmId} · {n.at ? fmtDateTime(n.at) : '—'}
                {n.files.length ? ` · ${n.files.map((f) => f.name).join(', ')}` : ''}
              </p>
            </div>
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
    </MScreen>
  )
}
