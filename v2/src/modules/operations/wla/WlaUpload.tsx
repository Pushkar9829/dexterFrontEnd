// Upload a WLA statement on behalf of a franchise (`/operations/wla-statement/upload`, `/new`,
// `/operations/bank-statement/upload`, `?replace=ID`): same site / account mapping, live checks and save call.
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useSites } from '@/data/network'
import { WLA_ACTIONS, WLA_FILE_TYPES, WLA_MAX_MB, type WlaAction, accountOf, frNameOf, periodLabel, runChecks, uploadWlaAsync, useWlaStatements } from '@/data/wlaStatements'
import { Alert, Button, Card, CardHeader, Field, Input, PageHeader, Select, Textarea } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { DropZone, NoAccess, fmtSize, onSelect } from '../shared'
import { CheckList } from '../kit'
import { useEodRights } from '../eod/common'
import { useApi } from '~/lib/useApi'
import { siteAccounts } from '~/modules/finance/lookup'

export default function WlaUpload() {
  const [params] = useSearchParams()
  const list = useWlaStatements()
  const replacing = list.find((x) => x.id === params.get('replace') && (x.status === 'Returned' || x.status === 'Withdrawn'))
  return <UploadForm key={replacing?.id ?? 'new'} replacingId={replacing?.id} />
}

function UploadForm({ replacingId }: { replacingId?: string }) {
  const navigate = useNavigate()
  const toast = useToast()
  const rights = useEodRights('WLA Statement')
  const list = useWlaStatements()
  const { sites } = useSites()
  const replacing = list.find((x) => x.id === replacingId)
  const [q, setQ] = useState(replacing?.atmId ?? '')
  const [siteId, setSiteId] = useState(replacing?.siteId ?? '')
  const [period, setPeriod] = useState(replacing?.period ?? '')
  const [file, setFile] = useState<File | null>(null)
  const [fileErr, setFileErr] = useState('')
  const [pwd, setPwd] = useState(false)
  const [password, setPassword] = useState('')
  const [readable, setReadable] = useState(false)
  const [remarks, setRemarks] = useState('')
  const [hitachiCode, setHitachiCode] = useState(replacing?.hitachiCode ?? '')
  const [clDate, setClDate] = useState(replacing?.clDate ?? '')
  const [actionTaken, setActionTaken] = useState<WlaAction | ''>(replacing?.actionTaken ?? '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const site = sites.find((s) => s.siteId === siteId)
  // UAT 07.12.2026 p22: searched by ATM ID only; Site ID, franchisee, mobile, model and email are fetched
  const shown = useMemo(() => sites.filter((s) => !q.trim() || s.atmId.toLowerCase().startsWith(q.trim().toLowerCase())).slice(0, 80), [sites, q])
  const contact = useApi(() => (site ? siteAccounts({ atmId: site.atmId }) : Promise.resolve(null)), [site?.atmId]).data
  const uploaded = list.filter((x) => site && x.siteId === site.siteId && (!period || x.period === period))
  const checks = runChecks({ site, period, fileName: file?.name ?? '', size: file?.size ?? 0, readable }, list, replacing?.id)
  const account = site ? accountOf(site) : null

  if (!(rights.verify || rights.create)) return <NoAccess what="uploading WLA statements" />

  const pick = (f: File) => {
    const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
    if (!WLA_FILE_TYPES.includes(ext)) return setFileErr(`Allowed: ${WLA_FILE_TYPES.join(', ').toUpperCase()}.`)
    if (f.size > WLA_MAX_MB * 1024 * 1024) return setFileErr(`The file is larger than ${WLA_MAX_MB} MB.`)
    setFileErr('')
    setFile(f)
  }
  const submit = async () => {
    setBusy(true)
    setErr('')
    const res = await uploadWlaAsync({ siteId, period, file: file ? { name: file.name, size: file.size } : null, passwordProtected: pwd, password, readable, remarks, replacingId: replacing?.id, hitachiCode, clDate, actionTaken }, 'Web (on behalf)', file)
    setBusy(false)
    if (res.error) return setErr(res.error)
    toast.success(`${res.rec!.id} uploaded. CRM verification task ${res.rec!.taskId ?? 'raised'}.`)
    navigate('/operations/wla-statement')
  }

  return (
    <div className="space-y-3">
      <PageHeader
        title={replacing ? `Replace ${replacing.id} (${replacing.status.toLowerCase()})` : 'Upload WLA statement'}
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'WLA statements', to: '/operations/wla-statement' }, { label: 'Upload' }]}
        actions={
          <>
            <Button variant="secondary" onClick={() => navigate('/operations/wla-statement')}>
              Cancel
            </Button>
            <Button icon="send" loading={busy} onClick={() => void submit()}>
              Upload and send for verification
            </Button>
          </>
        }
      />
      <p className="text-[13px] text-muted">On behalf of a franchise. The statement must belong to the WLA account mapped to the site in the Site Master.</p>
      {replacing ? (
        <Alert tone="warning">
          {replacing.status === 'Withdrawn' ? `Withdrawn by ${replacing.withdrawnBy ?? 'the uploader'}: ${replacing.withdrawReason ?? ''}` : `Returned by ${replacing.verifiedBy}: ${replacing.reason}`}. The new file becomes version {replacing.version + 1}; the old one is kept in the replacement history.
        </Alert>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader title="ATM & month details" description="Search the ATM ID; the franchise details are fetched automatically." />
          <div className="space-y-3 p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="ATM ID" required>
                <span className="grid gap-1.5 sm:grid-cols-[minmax(0,10rem)_1fr]">
                  <Input value={q} onChange={onSelect(setQ)} placeholder="Search ATM ID" disabled={!!replacing} />
                  <Select value={siteId} onChange={onSelect(setSiteId)} disabled={!!replacing} aria-label="ATM ID">
                    <option value="">Select ATM ID</option>
                    {shown.map((s) => (
                      <option key={s.siteId} value={s.siteId}>
                        {s.atmId}
                      </option>
                    ))}
                    {site && !shown.includes(site) ? <option value={site.siteId}>{site.atmId}</option> : null}
                  </Select>
                </span>
              </Field>
              <Field label="Month" required hint={period ? periodLabel(period) : undefined}>
                <Input type="month" value={period} onChange={onSelect(setPeriod)} disabled={!!replacing} />
              </Field>
            </div>
            <dl className="grid gap-x-4 gap-y-2 rounded-lg border border-line bg-sunken/40 px-3 py-2.5 sm:grid-cols-3 lg:grid-cols-5" aria-label="Fetched details">
              {(
                [
                  ['Site ID', site?.siteId],
                  ['Franchisee Name', site ? (contact?.frName ?? frNameOf(site.frId)) : ''],
                  ['Mobile Number', contact?.frMobile],
                  ['Model', site?.modelNo || site?.machineType],
                  ['Email ID', contact?.frEmail],
                ] as [string, string | undefined][]
              ).map(([l, v]) => (
                <div key={l} className="min-w-0">
                  <dt className="text-[11px] font-medium text-muted">{l}</dt>
                  <dd className="truncate text-[13px] text-ink" title={v}>{v || <span className="text-subtle">—</span>}</dd>
                </div>
              ))}
            </dl>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Mapped WLA account">
                <Input value={site ? (account ? `${account.bank} · ${account.ref}` : 'Not mapped') : ''} readOnly />
              </Field>
              <Field label="Hitachi Code" hint="Optional">
                <Input value={hitachiCode} maxLength={40} onChange={onSelect(setHitachiCode)} placeholder="e.g. HTH-1001" />
              </Field>
              <Field label="CL Date" hint="Optional">
                <Input type="date" value={clDate} onChange={onSelect(setClDate)} />
              </Field>
              <Field label="Action Taken" hint="Optional">
                <Select value={actionTaken} onChange={onSelect((v) => setActionTaken(v as WlaAction | ''))}>
                  <option value="">Select</option>
                  {WLA_ACTIONS.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </Select>
              </Field>
            </div>
            {file ? (
              <div className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-[13px]">
                <Icon name="fileText" size={16} className="text-brand-600" />
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <span className="text-[11px] text-muted">{fmtSize(file.size)}</span>
                <Button size="sm" variant="ghost" icon="x" aria-label="Remove file" onClick={() => setFile(null)} />
              </div>
            ) : (
              <DropZone label="Upload bank statement" hint={`${WLA_FILE_TYPES.join(', ').toUpperCase()} · max ${WLA_MAX_MB} MB`} onFile={pick} />
            )}
            {fileErr ? <p className="text-[12px] text-danger-700">{fileErr}</p> : null}
            <UploadedDocs rows={uploaded.map((x) => ({ id: x.id, name: x.file.name, at: x.uploadedAt, by: x.uploadedBy, size: x.file.size, status: x.status }))} />
            <label className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" checked={pwd} onChange={(e) => setPwd(e.target.checked)} className="h-4 w-4 accent-brand-600" /> File is password protected
            </label>
            {pwd ? (
              <Field label="File password" required>
                <Input type="password" value={password} onChange={onSelect(setPassword)} autoComplete="off" />
              </Field>
            ) : null}
            <label className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" checked={readable} onChange={(e) => setReadable(e.target.checked)} className="h-4 w-4 accent-brand-600" /> I opened the file. It is readable and not blurred.
            </label>
            <Field label="Remark">
              <Textarea rows={3} value={remarks} onChange={onSelect(setRemarks)} />
            </Field>
            {err ? <Alert tone="error">{err}</Alert> : null}
          </div>
        </Card>
        <Card>
          <CardHeader title="Validation" description="On upload a CRM verification task is created automatically." />
          <div className="p-4">
            <CheckList items={checks} />
          </div>
        </Card>
      </div>
    </div>
  )
}

/** Uploaded documents for the selected ATM and month (UAT 07.12.2026 p22/p23). */
export function UploadedDocs({ rows }: { rows: { id: string; name: string; at: string; by: string; size: number; status: string }[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <p className="border-b border-line bg-sunken/40 px-3 py-1.5 text-[12px] font-semibold text-ink">Uploaded documents ({rows.length})</p>
      <table className="w-full min-w-[560px] text-left text-[12px]">
        <thead>
          <tr className="text-muted">
            {['S.No.', 'File name', 'Uploaded on', 'Uploaded by', 'Size', 'Status'].map((h) => (
              <th key={h} className="px-3 py-1.5 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((r, i) => (
              <tr key={r.id} className="border-t border-line">
                <td className="px-3 py-1.5 tabular-nums">{i + 1}</td>
                <td className="max-w-[16rem] truncate px-3 py-1.5" title={r.name}>{r.name}</td>
                <td className="px-3 py-1.5 whitespace-nowrap">{r.at ? new Date(r.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</td>
                <td className="px-3 py-1.5">{r.by || '—'}</td>
                <td className="px-3 py-1.5 whitespace-nowrap">{fmtSize(r.size)}</td>
                <td className="px-3 py-1.5">{r.status}</td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={6} className="px-3 py-3 text-center text-muted">
                No documents uploaded yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
