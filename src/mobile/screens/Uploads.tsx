// Upload documents: one clear "New upload" (1 what · 2 where · 3 file) and everything the franchise has uploaded,
// rejected first. Same data, rules and API calls as v1.
import { useMemo, useState } from 'react'
import { FileText, SearchX, UploadCloud } from 'lucide-react'
import { fmtDateTime } from '../data/mobileSession'
import { useView } from '../nav'
import {
  MBanner,
  MButton,
  MEmpty,
  MFacts,
  MHero,
  MList,
  MPill,
  MRow,
  MScreen,
  MSearch,
  MSection,
  MSegment,
  MSheet,
  MSkeleton,
  MStat,
} from '../ui'
import { useToast } from '@/ds/useToast'
import NewUpload, { useCategories } from './uploads/NewUpload'
import { openFile } from './accounts/gstApi'
import { bucketOf, useUploadRecords, type Bucket, type UploadRow } from './uploads/useUploadRecords'

type View = 'list' | 'new'
type Filter = 'all' | Bucket

export default function Uploads() {
  const { view, open, close } = useView<View>('list')
  const toast = useToast()
  const categories = useCategories()
  const typeOf = (r: UploadRow) => categories.find((c) => c.id === r.category)?.label ?? r.category
  const { records, loading, error, reload } = useUploadRecords()
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [rec, setRec] = useState<UploadRow | null>(null)

  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, rejected: 0 }
    records.forEach((r) => c[bucketOf(r.status)]++)
    return c
  }, [records])
  const shown = useMemo(() => {
    const words = q.trim().toLowerCase()
    const rank: Record<Bucket, number> = { rejected: 0, pending: 1, approved: 2 }
    return records
      .filter(
        (r) =>
          (filter === 'all' || bucketOf(r.status) === filter) &&
          (!words || `${r.fileName} ${r.category} ${r.atmId} ${r.id} ${r.title ?? ''}`.toLowerCase().includes(words)),
      )
      .sort((a, b) => rank[bucketOf(a.status)] - rank[bucketOf(b.status)] || b.at.localeCompare(a.at))
  }, [records, filter, q])

  if (view === 'new') return <NewUpload onDone={close} />

  return (
    <MScreen>
      <MHero tone="sky" icon={UploadCloud} title="Upload documents" subtitle="Site photos, documents and other files for your CRM.">
        <MButton block variant="secondary" icon={UploadCloud} onClick={() => open('new')} className="border-0">
          New upload
        </MButton>
      </MHero>

      {error ? (
        <MBanner
          tone="error"
          title="Could not load your uploads"
          action={
            <MButton size="md" variant="secondary" onClick={() => void reload()}>
              Try again
            </MButton>
          }
        >
          Check your internet connection and try again.
        </MBanner>
      ) : null}

      <div className="grid grid-cols-3 gap-2">
        <MStat label="Waiting" value={counts.pending} tone="amber" onClick={() => setFilter('pending')} />
        <MStat label="Approved" value={counts.approved} tone="emerald" onClick={() => setFilter('approved')} />
        <MStat label="Rejected" value={counts.rejected} tone="rose" onClick={() => setFilter('rejected')} />
      </div>
      {counts.rejected ? (
        <MBanner tone="error" title={`${counts.rejected} upload${counts.rejected === 1 ? ' was' : 's were'} rejected`}>
          {counts.rejected === 1 ? 'Open it' : 'Open each one'} to see why, then make a new upload with a clearer file.
        </MBanner>
      ) : null}

      <MSection title={`My uploads (${records.length})`}>
        <div className="space-y-3">
          <MSegment<Filter>
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'pending', label: 'Waiting', count: counts.pending },
              { value: 'approved', label: 'Approved', count: counts.approved },
              { value: 'rejected', label: 'Rejected', count: counts.rejected },
            ]}
          />
          {records.length > 10 ? <MSearch value={q} onChange={setQ} placeholder="Search file, category or ATM" /> : null}
          {loading ? (
            <MSkeleton rows={3} />
          ) : shown.length ? (
            <MList>
              {shown.map((r) => {
                const b = bucketOf(r.status)
                return (
                  <MRow
                    key={`${r.source}-${r.id}`}
                    icon={FileText}
                    tone={b === 'rejected' ? 'rose' : b === 'approved' ? 'emerald' : 'amber'}
                    title={r.fileName}
                    subtitle={`${typeOf(r)} · ${r.atmId || r.siteId} · ${fmtDateTime(r.at)}`}
                    right={<MPill tone={b === 'rejected' ? 'rose' : b === 'approved' ? 'emerald' : 'amber'}>{r.status}</MPill>}
                    onClick={() => setRec(r)}
                  />
                )
              })}
            </MList>
          ) : records.length ? (
            <MEmpty icon={SearchX} title="Nothing here" text="No uploads match this filter." />
          ) : (
            <MEmpty icon={UploadCloud} title="Nothing uploaded yet" text="Tap “New upload” to send your first site photo or document." />
          )}
        </div>
      </MSection>

      {rec ? (
        <MSheet open title={rec.fileName} subtitle={typeOf(rec)} onClose={() => setRec(null)}>
          <MPill tone={bucketOf(rec.status) === 'rejected' ? 'rose' : bucketOf(rec.status) === 'approved' ? 'emerald' : 'amber'}>
            {rec.status}
          </MPill>
          {rec.review ? (
            <MBanner
              tone={bucketOf(rec.status) === 'rejected' ? 'error' : 'info'}
              title={rec.reviewedBy ? `Note from ${rec.reviewedBy}` : 'Review note'}
            >
              {rec.review}
            </MBanner>
          ) : null}
          <MFacts
            items={[
              rec.sentBy ? { label: 'Sent by', value: rec.sentBy } : null,
              { label: 'Site / ATM', value: [rec.siteId, rec.atmId].filter((x) => x && x !== '—').join(' · ') },
              { label: 'Type', value: typeOf(rec) },
              rec.title ? { label: 'Title', value: rec.title } : null,
              rec.remarks ? { label: 'Remarks', value: rec.remarks } : null,
              { label: 'Uploaded', value: fmtDateTime(rec.at) },
              rec.reviewedAt
                ? { label: 'Decision', value: `${rec.status} by ${rec.reviewedBy ?? '—'}, ${fmtDateTime(rec.reviewedAt)}` }
                : null,
              { label: 'From', value: rec.source },
              { label: 'Reference', value: rec.id },
              rec.sizeKb ? { label: 'Size', value: `${rec.sizeKb} KB` } : null,
            ]}
          />
          {rec.fileId ? (
            <MButton
              block
              variant="secondary"
              icon={FileText}
              onClick={() => void openFile(rec.fileId!).catch((e: Error) => toast.error('Could not open the file', e.message))}
            >
              Open file
            </MButton>
          ) : null}
          {bucketOf(rec.status) === 'rejected' ? (
            <MButton block icon={UploadCloud} onClick={() => (setRec(null), open('new'))}>
              Upload again
            </MButton>
          ) : null}
        </MSheet>
      ) : null}
    </MScreen>
  )
}
