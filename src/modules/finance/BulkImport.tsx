// Excel / CSV bulk upload for a finance register (client spec 14.11.2026: Overage / Shortage payments). The file is sent
// to /finance/<key>/import: "Check file" runs a dry run (nothing saved), "Upload" saves every valid row as a Draft and
// lists the rows that were refused with the reason. Server export downloads use the client's column order.
import { useState } from 'react'
import { api } from '@/lib/api'
import { downloadAuthed } from '@/data/docsApi'
import { FileDrop, FileRow } from '@/ds/FileDrop'
import { Alert, Button, Modal } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { errText } from './lib'
import type { Register } from './registers'

type Result = {
  dryRun: boolean
  total: number
  valid: number
  created: string[]
  errors: { row: number; atmId?: string; message: string }[]
}

export function BulkImportModal({ cfg, onClose, onDone }: { cfg: Register; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState<'check' | 'upload' | null>(null)
  const [res, setRes] = useState<Result | null>(null)
  const send = async (dry: boolean) => {
    if (!file) return toast.error('Choose the Excel / CSV file')
    setBusy(dry ? 'check' : 'upload')
    try {
      const form = new FormData()
      form.append('file', file)
      const r = await api<Result>(`/finance/${cfg.key}/import`, { form, query: { dryRun: dry ? 'true' : undefined } })
      setRes(r)
      if (!dry) {
        toast.success(`${r.created.length} of ${r.total} rows saved as drafts`)
        onDone()
      }
    } catch (e) {
      toast.error('Upload failed', errText(e))
    } finally {
      setBusy(null)
    }
  }
  const done = res && !res.dryRun
  return (
    <Modal
      open
      size="xl"
      title={`Bulk upload — ${cfg.title}`}
      description={cfg.bulkImport?.note}
      onClose={onClose}
      footer={
        <>
          <Button icon="x" variant="danger-outline" onClick={onClose}>
            {done ? 'Close' : 'Cancel'}
          </Button>
          {done ? null : (
            <>
              <Button
                icon="search"
                variant="secondary"
                loading={busy === 'check'}
                disabled={!file || !!busy}
                onClick={() => void send(true)}
              >
                Check file
              </Button>
              <Button icon="file" loading={busy === 'upload'} disabled={!file || !!busy} onClick={() => void send(false)}>
                Upload
              </Button>
            </>
          )}
        </>
      }
    >
      <div className="space-y-3 text-body">
        <p className="text-muted">
          Columns: <span className="text-ink">{cfg.bulkImport?.columns.join(' | ')}</span>
        </p>
        {file ? (
          <FileRow name={file.name} size={file.size} onRemove={() => (setFile(null), setRes(null))} />
        ) : (
          <FileDrop accept=".xlsx,.csv,.txt" aria-label="Excel or CSV file" onFiles={([f]) => (setFile(f), setRes(null))} />
        )}
        {res ? (
          <Alert
            tone={res.errors.length ? 'warning' : 'success'}
            title={
              res.dryRun
                ? `Check: ${res.valid} of ${res.total} rows can be saved`
                : `${res.created.length} of ${res.total} rows saved as drafts`
            }
          >
            {res.errors.length ? (
              <ul className="mt-1 max-h-60 list-disc space-y-0.5 overflow-auto pl-5">
                {res.errors.map((x) => (
                  <li key={`${x.row}-${x.message}`}>
                    Row {x.row}
                    {x.atmId ? ` (${x.atmId})` : ''}: {x.message}
                  </li>
                ))}
              </ul>
            ) : (
              'No problems found.'
            )}
          </Alert>
        ) : null}
      </div>
    </Modal>
  )
}

/** Server export (Excel / CSV) with the list's server-side filters. */
export async function serverExport(cfg: Register, format: 'xlsx' | 'csv', query: Record<string, string | number | undefined>) {
  const qs = new URLSearchParams(
    Object.entries({ ...query, format } as Record<string, string | number | undefined>)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => [k, String(v)]),
  )
  await downloadAuthed(`/finance/${cfg.key}/export?${qs}`, `${cfg.key}.${format}`)
}
