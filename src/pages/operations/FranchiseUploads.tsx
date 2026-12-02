// Franchise uploads from the mobile app (Upload Center + Legal › KYC): CRM / Operations verify — Approve or Reject
// (reason required). The franchise sees the decision in the app and gets a notification. Backend: /franchise-uploads.
import { useMemo, useState } from 'react'
import { Check, Download, FolderUp, X } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { toast } from '@/components/ui/Toast'
import { apiEnabled } from '@/lib/api'
import { downloadAuthed } from '@/data/docsApi'
import { reviewFranchiseUpload, useFranchiseUploads, type FranchiseUpload } from '@/data/franchiseUploads'
import { ApiStatus, ConfirmModal, DataGrid, Note, PageShell, Stat, StatRow, Tabs, type Col } from '../governance/security/kit'

const tone = (s: FranchiseUpload['status']) => (s === 'Approved' ? 'green' : s === 'Rejected' ? 'red' : 'amber')
const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—')
type Act = { kind: 'approve' | 'reject'; u: FranchiseUpload }

export default function FranchiseUploads() {
  const { list, loading, error, reload } = useFranchiseUploads()
  const [tab, setTab] = useState<'pending' | 'all'>('pending')
  const [act, setAct] = useState<Act | null>(null)
  const pending = useMemo(() => list.filter((u) => u.status === 'Pending Verification'), [list])
  const rows = tab === 'pending' ? pending : list

  const cols: Col<FranchiseUpload>[] = [
    { key: 'id', label: 'Upload', value: (u) => u.uploadId, render: (u) => <div><div className="font-semibold text-ink">{u.uploadId}</div><div className="text-[11px] text-muted">{fmt(u.uploadedAt)}</div></div> },
    { key: 'fr', label: 'Franchise', value: (u) => `${u.franchiseName} ${u.frId}`, render: (u) => <div><div className="font-medium">{u.franchiseName}</div><div className="text-[11px] text-muted">{u.frId} · {u.uploadedByName}</div></div> },
    { key: 'site', label: 'Site / ATM', value: (u) => `${u.siteId} ${u.atmId}`, render: (u) => (u.siteId ? <div><div>{u.siteId}</div><div className="text-[11px] text-muted">{u.atmId}</div></div> : <span className="text-muted">—</span>) },
    { key: 'what', label: 'Type', value: (u) => (u.kind === 'KYC' ? `KYC ${u.docType}` : u.category), render: (u) => <div><div className="font-medium">{u.kind === 'KYC' ? `KYC · ${u.docType}` : u.category}</div><div className="text-[11px] text-muted">{u.title || u.docNumber || ''}</div></div> },
    { key: 'file', label: 'File', value: (u) => u.file.name, render: (u) => <button type="button" className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#0066FF] hover:underline" onClick={() => void downloadAuthed(`/files/${encodeURIComponent(u.file.fileId)}/download`, u.file.name)}><Download size={13} /> {u.file.name}</button> },
    { key: 'remarks', label: 'Remarks', value: (u) => u.remarks, render: (u) => <span className="text-[12px]">{u.remarks || '—'}</span> },
    { key: 'status', label: 'Status', value: (u) => u.status, render: (u) => <div><Badge tone={tone(u.status)}>{u.status}</Badge>{u.reviewedByName && <div className="mt-0.5 text-[11px] text-muted">{u.reviewedByName}{u.reviewRemark ? ` — ${u.reviewRemark}` : ''}</div>}</div> },
  ]

  const run = async (reason: string) => {
    if (!act) return
    const decision = act.kind === 'approve' ? 'Approved' : 'Rejected'
    try {
      await reviewFranchiseUpload(act.u.uploadId, decision, reason)
      toast(`${act.u.uploadId} ${decision.toLowerCase()} — the franchise has been notified.`, 'success')
    } catch {
      /* apiCall already showed the error */
    }
    setAct(null)
  }

  return (
    <PageShell back="/operations" backLabel="Back to Operations" Icon={FolderUp} color="text-blue-600 bg-blue-50 border-blue-200" title="Franchise Uploads" sub="Site photos, documents and KYC sent by franchises from the mobile app. Verify each one — the franchise sees the decision in the app.">
      {!apiEnabled && <Note tone="amber">Franchise uploads need the live backend.</Note>}
      <ApiStatus loading={loading} error={error} onRetry={() => void reload()} />
      <StatRow>
        <Stat label="Pending verification" value={pending.length} tone="amber" />
        <Stat label="Approved" value={list.filter((u) => u.status === 'Approved').length} tone="green" />
        <Stat label="Rejected" value={list.filter((u) => u.status === 'Rejected').length} tone="red" />
        <Stat label="KYC documents" value={list.filter((u) => u.kind === 'KYC').length} />
      </StatRow>
      <Tabs tabs={[{ value: 'pending', label: 'Pending verification', count: pending.length }, { value: 'all', label: 'All uploads', count: list.length }]} value={tab} onChange={setTab} />
      <DataGrid
        rows={rows}
        cols={cols}
        rowKey={(u) => u.uploadId}
        fileName="franchise-uploads"
        date={(u) => u.uploadedAt}
        searchPlaceholder="Search upload, franchise, site, ATM, type…"
        filters={[
          { key: 'kind', label: 'All types', get: (u) => u.kind, options: ['Upload', 'KYC'] },
          { key: 'status', label: 'All statuses', get: (u) => u.status, options: ['Pending Verification', 'Approved', 'Rejected'] },
        ]}
        empty={tab === 'pending' ? 'Nothing waiting for verification.' : 'No franchise uploads yet.'}
        actions={(u) =>
          u.status === 'Pending Verification' ? (
            <div className="flex gap-1.5">
              <Button size="sm" onClick={() => setAct({ kind: 'approve', u })}><Check size={13} /> Approve</Button>
              <Button size="sm" variant="secondary" onClick={() => setAct({ kind: 'reject', u })}><X size={13} /> Reject</Button>
            </div>
          ) : (
            <span className="text-[11px] text-muted">{fmt(u.reviewedAt)}</span>
          )
        }
      />
      {act && (
        <ConfirmModal
          title={act.kind === 'approve' ? `Approve ${act.u.uploadId}?` : `Reject ${act.u.uploadId}?`}
          sub={`${act.u.franchiseName} · ${act.u.kind === 'KYC' ? `KYC ${act.u.docType}` : act.u.category} · ${act.u.file.name}`}
          confirmLabel={act.kind === 'approve' ? 'Approve' : 'Reject'}
          danger={act.kind === 'reject'}
          reasonLabel={act.kind === 'reject' ? 'Reason for rejection (shown to the franchise)' : undefined}
          onConfirm={(r) => void run(r)}
          onClose={() => setAct(null)}
        />
      )}
    </PageShell>
  )
}
