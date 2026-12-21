// Backup & recovery. Same behaviour as the current screen: the backend has no backup endpoints yet,
// so runs and restores are kept in this browser's security store and written to the audit trail.
import { Link } from 'react-router-dom'
import { useState } from 'react'
import { apiEnabled } from '@/lib/api'
import { logSecurity, securityStore, sid, usePolicy, useSecurity, type BackupRun } from '@/data/security'
import { actor } from '@/pages/governance/security/util'
import { Alert, Badge, Button, Field, Modal, Select, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { ClientList, Facts, ReasonDialog, fmtDT, type Col } from './shared'

const SCOPES: BackupRun['scope'][] = ['Full database', 'Security logs', 'Documents']
const SIZE: Record<BackupRun['scope'], number> = { 'Full database': 2390, 'Security logs': 142, Documents: 5120 }
const TONE: Record<BackupRun['status'], string> = { Completed: 'success', Failed: 'danger', Running: 'info' }

export default function BackupPage() {
  const toast = useToast()
  const sec = useSecurity()
  const policy = usePolicy()
  const [runOpen, setRunOpen] = useState(false)
  const [scope, setScope] = useState<BackupRun['scope'] | ''>('')
  const [note, setNote] = useState('')
  const [scopeErr, setScopeErr] = useState('')
  const [restore, setRestore] = useState<BackupRun | null>(null)
  const last = sec.backups.find((b) => b.status === 'Completed')

  const runNow = () => {
    if (!scope) return setScopeErr('Choose what to back up')
    const run: BackupRun = { id: sid('BKP'), at: new Date().toISOString(), kind: 'Manual', scope, sizeMb: SIZE[scope], encrypted: true, status: 'Completed' }
    securityStore.set((s) => ({ ...s, backups: [run, ...s.backups] }))
    logSecurity({ actor: actor(), action: 'Manual backup run', target: run.id, detail: `${scope}, ${run.sizeMb} MB, AES-256 encrypted${note.trim() ? ` — ${note.trim()}` : ''}` })
    toast.success(`Backup ${run.id} completed`, scope)
    setRunOpen(false)
    setScope('')
    setNote('')
    setScopeErr('')
  }
  const doRestore = (reason: string) => {
    if (!restore) return
    const who = actor()
    const at = new Date().toISOString()
    securityStore.set((s) => ({ ...s, backups: s.backups.map((b) => (b.id === restore.id ? { ...b, restoredAt: at, restoredBy: who } : b)) }))
    logSecurity({ actor: who, action: 'Backup restored', target: restore.id, detail: `${restore.scope} from ${fmtDT(restore.at)} — ${reason}` })
    toast.success(`Restore of ${restore.id} started`, 'Users are told when the system is back.')
    setRestore(null)
  }

  const columns: Col<BackupRun>[] = [
    { key: 'id', header: 'Backup', cell: (b) => <span className="font-mono text-label font-medium text-ink">{b.id}</span>, csv: (b) => b.id },
    { key: 'at', header: 'Taken', cell: (b) => <span className="whitespace-nowrap">{fmtDT(b.at)}</span>, csv: (b) => fmtDT(b.at) },
    { key: 'kind', header: 'Type', cell: (b) => b.kind, csv: (b) => b.kind },
    { key: 'scope', header: 'Scope', cell: (b) => b.scope, csv: (b) => b.scope },
    { key: 'size', header: 'Size', align: 'right', cell: (b) => <span className="tabular-nums">{b.sizeMb.toLocaleString('en-IN')} MB</span>, csv: (b) => `${b.sizeMb} MB` },
    { key: 'enc', header: 'Encryption', cell: (b) => <Badge tone={b.encrypted ? 'success' : 'danger'}>{b.encrypted ? 'AES-256' : 'Not encrypted'}</Badge>, csv: (b) => (b.encrypted ? 'AES-256' : 'Not encrypted') },
    { key: 'st', header: 'Status', cell: (b) => <Badge tone={TONE[b.status]} dot>{b.status}</Badge>, csv: (b) => b.status },
    { key: 'rest', header: 'Last restored', cell: (b) => <span className="text-label text-muted">{b.restoredAt ? `${fmtDT(b.restoredAt)} by ${b.restoredBy}` : '—'}</span>, csv: (b) => (b.restoredAt ? `${fmtDT(b.restoredAt)} by ${b.restoredBy}` : '') },
    {
      key: 'act',
      header: '',
      align: 'right',
      cell: (b) =>
        b.status === 'Completed' ? (
          <Button size="sm" variant="danger-outline" icon="refresh" onClick={() => setRestore(b)}>
            Restore
          </Button>
        ) : null,
    },
  ]

  return (
    <>
      <ClientList
        title="Backup & recovery"
        noun={['backup', 'backups']}
        rows={sec.backups}
        rowKey={(b) => b.id}
        columns={columns}
        search={(b) => `${b.id} ${b.scope} ${b.kind}`}
        searchPlaceholder="Search backup ID or scope"
        filters={[
          { key: 'scope', label: 'Scope', options: SCOPES, get: (b) => b.scope, width: 'w-40' },
          { key: 'status', label: 'Status', options: ['Completed', 'Failed', 'Running'], get: (b) => b.status, width: 'w-36' },
          { key: 'kind', label: 'Type', options: ['Scheduled', 'Manual'], get: (b) => b.kind, width: 'w-36' },
        ]}
        dateOf={(b) => b.at}
        exportName="backup-runs"
        crisp={{ columnsKey: 'backup-runs' }}
        // the runs are kept in this browser: Refresh re-reads them (e.g. after a run in another tab)
        onRetry={() => {
          try {
            const raw = localStorage.getItem('dexter.security.v2')
            if (raw) securityStore.set(JSON.parse(raw))
          } catch {
            /* keep what is shown */
          }
        }}
        actions={
          <Button size="sm" icon="play" onClick={() => setRunOpen(true)}>
            Run backup now
          </Button>
        }
        banner={
          <>
            {apiEnabled ? (
              <Alert tone="warning" className="mb-3">
                The server has no backup service yet. These runs are demo records kept in this browser; running or restoring here does not touch real data.
              </Alert>
            ) : null}
            <Facts
              items={[
                { label: 'Schedule', value: policy.backupFrequency },
                { label: 'RPO / RTO', value: `${policy.rpoHours}h / ${policy.rtoHours}h` },
                { label: 'Last good backup', value: last ? fmtDT(last.at) : '—', tone: last ? 'success' : 'neutral' },
                { label: 'Failed runs', value: sec.backups.filter((b) => b.status === 'Failed').length, tone: 'danger' },
              ]}
            />
            <p className="mt-2 text-label text-muted">
              Schedule and RPO / RTO are set in <Link to="/system-configuration/security-policy" className="font-medium text-brand-700 hover:underline">Security policy › Audit retention &amp; backup schedule</Link>.
            </p>
          </>
        }
        emptyTitle="No backups yet"
        emptyText="Scheduled and manual backups show up here. Every backup is encrypted (AES-256)."
      />
      <Modal
        open={runOpen}
        onClose={() => setRunOpen(false)}
        title="Run backup now"
        description="Creates an encrypted manual backup. Encryption (AES-256) cannot be turned off."
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={() => setRunOpen(false)}>
              Cancel
            </Button>
            <Button icon="play" onClick={runNow}>
              Start backup
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Scope" required error={scopeErr} htmlFor="bk-scope">
            <Select id="bk-scope" invalid={!!scopeErr} value={scope} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (setScope(e.target.value as BackupRun['scope']), setScopeErr(''))}>
              <option value="">Choose what to back up</option>
              {SCOPES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
          <Field label="Note" hint="Optional" htmlFor="bk-note">
            <Textarea id="bk-note" rows={2} value={note} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setNote(e.target.value)} />
          </Field>
        </div>
      </Modal>
      <ReasonDialog
        open={!!restore}
        title={`Restore ${restore?.id}?`}
        description={restore ? `${restore.scope} taken ${fmtDT(restore.at)}. Data changed after this point will be lost.` : undefined}
        confirmLabel="Restore"
        danger
        reasonLabel="Reason for restore"
        requireText="RESTORE"
        onClose={() => setRestore(null)}
        onConfirm={doRestore}
      />
    </>
  )
}
