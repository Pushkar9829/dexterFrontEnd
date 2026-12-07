// Upload / replace a TDS letter (`/operations/tds/upload`, `/new`, `?replace=ID`): franchise + FY mapping, the
// same live document checks and the same save call (POST /files + /tds-letters in API mode) as the current page.
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { useFranchises } from '@/data/franchises'
import { CURRENT_FY, FINANCIAL_YEARS, TDS_DOC_TYPES, TDS_MAX_MB, TDS_ACTIONS, TDS_PERIODS, checksFor, uploadTdsAsync, useTdsLetters, type TdsAction, type TdsDocType, type TdsPeriod } from '@/data/tdsLetters'
import { Alert, Button, Card, CardHeader, Field, Input, PageHeader, Select, Textarea } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { DropZone, NoAccess, fmtSize, onSelect } from '../shared'
import { useEodRights } from '../eod/common'
import { UploadedDocs } from '../wla/WlaUpload'
import { useSites } from '@/data/network'
import { useApi } from '~/lib/useApi'
import { siteAccounts } from '~/modules/finance/lookup'

const FLOW = ['Upload TDS PDF', 'Franchise / FY mapping', 'Document validation', 'TDS Document Master', 'Franchise app view / download', 'Audit log']

export default function TdsUpload() {
  const [params] = useSearchParams()
  const docs = useTdsLetters()
  const replaceId = params.get('replace') ?? ''
  const replacing = docs.find((d) => d.id === replaceId && d.status === 'Active')
  // keyed on the document being replaced so the form starts from that document once the list has loaded
  return <UploadForm key={replacing?.id ?? 'new'} replacingId={replacing?.id} />
}

function UploadForm({ replacingId }: { replacingId?: string }) {
  const navigate = useNavigate()
  const role = useRole()
  const toast = useToast()
  const rights = useEodRights('TDS Letter')
  const docs = useTdsLetters()
  const franchises = useFranchises()
  const replacing = docs.find((d) => d.id === replacingId)
  const [q, setQ] = useState(replacing?.frId ?? '')
  const [frId, setFrId] = useState(replacing?.frId ?? '')
  const [fy, setFy] = useState<string>(replacing?.fy ?? CURRENT_FY)
  const [period, setPeriod] = useState<TdsPeriod | ''>(replacing?.period ?? '')
  const [docType, setDocType] = useState<TdsDocType | ''>(replacing?.docType ?? '')
  const [amount, setAmount] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [fileErr, setFileErr] = useState('')
  const [remarks, setRemarks] = useState('')
  const [hitachiCode, setHitachiCode] = useState(replacing?.hitachiCode ?? '')
  const [clDate, setClDate] = useState(replacing?.clDate ?? '')
  const [actionTaken, setActionTaken] = useState<TdsAction | ''>(replacing?.actionTaken ?? '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const shown = useMemo(() => franchises.filter((f) => !q.trim() || `${f.id} ${f.name}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 80), [franchises, q])
  const fr = franchises.find((f) => f.id === frId)
  // UAT 07.12.2026 p23: ATM ID search fills the franchise (TDS letters stay franchise + FY / period documents)
  const { sites } = useSites()
  const [atmQ, setAtmQ] = useState('')
  const atmSite = sites.find((s) => s.atmId.toLowerCase() === atmQ.trim().toLowerCase())
  const atmOpts = useMemo(() => (atmQ.trim() ? sites.filter((s) => s.atmId.toLowerCase().startsWith(atmQ.trim().toLowerCase())).slice(0, 40) : []), [sites, atmQ])
  const contact = useApi(() => (atmSite ? siteAccounts({ atmId: atmSite.atmId }) : Promise.resolve(null)), [atmSite?.atmId]).data
  const pickAtm = (v: string) => {
    setAtmQ(v)
    const s = sites.find((x) => x.atmId.toLowerCase() === v.trim().toLowerCase())
    if (s && !replacing) setFrId(s.frId)
  }
  const uploaded = docs.filter((d) => frId && d.frId === frId && d.fy === fy && (!period || d.period === period))
  const checks = checksFor({ frId, fy, period, docType, fileName: file?.name ?? '', size: file?.size ?? 0 }, docs, replacing?.id)

  if (!rights.create || role === 'Franchisee') return <NoAccess what="uploading TDS letters" />

  const pick = (f: File) => {
    // same limits as the current upload box: PDF only, at most TDS_MAX_MB
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') return setFileErr('Choose a PDF file.')
    if (f.size > TDS_MAX_MB * 1024 * 1024) return setFileErr(`The file is larger than ${TDS_MAX_MB} MB.`)
    setFileErr('')
    setFile(f)
  }
  const submit = async () => {
    setBusy(true)
    setErr('')
    const res = await uploadTdsAsync({ frId, fy, period, docType, tdsAmount: amount, fileName: file?.name ?? '', size: file?.size ?? 0, remarks, replacingId: replacing?.id, hitachiCode, clDate, actionTaken }, role, file)
    setBusy(false)
    if (res.error) return setErr(res.error)
    toast.success(`${res.doc!.id} saved to the TDS Document Master. Only ${res.doc!.franchiseName} can see it.`)
    navigate('/operations/tds')
  }

  return (
    <div className="space-y-3">
      <PageHeader
        title={replacing ? `Replace ${replacing.id}` : 'Upload TDS letter'}
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'TDS letters', to: '/operations/tds' }, { label: 'Upload' }]}
        actions={
          <>
            <Button variant="secondary" onClick={() => navigate('/operations/tds')}>
              Cancel
            </Button>
            <Button icon="check" loading={busy} onClick={() => void submit()}>
              Validate and save to master
            </Button>
          </>
        }
      />
      <p className="text-[12px] text-muted">{FLOW.join(' → ')}</p>
      {replacing ? (
        <Alert tone="warning">
          The new PDF supersedes {replacing.id} (v{replacing.version}). The old version stays in the master as Superseded and disappears from the franchise app.
        </Alert>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader title="ATM & period details" description="Search the ATM ID; the franchise details are fetched automatically." />
          <div className="space-y-3 p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="ATM ID" hint={atmQ && !atmSite ? 'Pick an ATM ID from the list' : undefined}>
                <Input list="tds-atm" value={atmQ} onChange={onSelect(pickAtm)} placeholder="Search ATM ID" disabled={!!replacing} autoComplete="off" />
                <datalist id="tds-atm">
                  {atmOpts.map((s) => (
                    <option key={s.siteId} value={s.atmId}>
                      {s.siteId}
                    </option>
                  ))}
                </datalist>
              </Field>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg border border-line bg-sunken/40 px-3 py-2 sm:col-span-2 sm:grid-cols-5" aria-label="Fetched details">
                {(
                  [
                    ['Site ID', atmSite?.siteId],
                    ['Franchisee Name', contact?.frName ?? fr?.name],
                    ['Mobile Number', contact?.frMobile],
                    ['Model', atmSite?.modelNo || atmSite?.machineType],
                    ['Email ID', contact?.frEmail],
                  ] as [string, string | undefined][]
                ).map(([l, v]) => (
                  <div key={l} className="min-w-0">
                    <dt className="text-[11px] font-medium text-muted">{l}</dt>
                    <dd className="truncate text-[13px] text-ink" title={v}>{v || <span className="text-subtle">—</span>}</dd>
                  </div>
                ))}
              </dl>
              <Field label="Search franchise">
                <Input value={q} onChange={onSelect(setQ)} placeholder="Franchise ID or name" disabled={!!replacing} />
              </Field>
              <Field label="Franchise (only this franchise can view)" required hint={fr ? `${fr.name} · ${fr.city} · ${fr.status}` : undefined}>
                <Select value={frId} onChange={onSelect(setFrId)} disabled={!!replacing}>
                  <option value="">Select</option>
                  {shown.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.id} · {f.name}
                    </option>
                  ))}
                  {fr && !shown.includes(fr) ? <option value={fr.id}>{fr.id} · {fr.name}</option> : null}
                </Select>
              </Field>
              <Field label="Financial year" required>
                <Select value={fy} onChange={onSelect(setFy)} disabled={!!replacing}>
                  {FINANCIAL_YEARS.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Period" required>
                <Select value={period} onChange={onSelect((v) => setPeriod(v as TdsPeriod))} disabled={!!replacing}>
                  <option value="">Select</option>
                  {TDS_PERIODS.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Document type" required>
                <Select value={docType} onChange={onSelect((v) => setDocType(v as TdsDocType))} disabled={!!replacing}>
                  <option value="">Select</option>
                  {TDS_DOC_TYPES.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </Select>
              </Field>
              <Field label="TDS amount (₹)" hint="Optional, as printed on the letter">
                <Input type="number" min={0} value={amount} onChange={onSelect(setAmount)} />
              </Field>
              <Field label="Hitachi Code" hint="Optional">
                <Input value={hitachiCode} maxLength={40} onChange={onSelect(setHitachiCode)} placeholder="e.g. HTH-1001" />
              </Field>
              <Field label="CL Date" hint="Optional">
                <Input type="date" value={clDate} onChange={onSelect(setClDate)} />
              </Field>
              <Field label="Action Taken" hint="Optional">
                <Select value={actionTaken} onChange={onSelect((v) => setActionTaken(v as TdsAction | ''))}>
                  <option value="">Select</option>
                  {TDS_ACTIONS.map((a) => (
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
              <DropZone label="Upload TDS PDF" hint={`PDF only · max ${TDS_MAX_MB} MB`} onFile={pick} />
            )}
            {fileErr ? <p className="text-[12px] text-danger-700">{fileErr}</p> : null}
            <UploadedDocs rows={uploaded.map((d) => ({ id: d.id, name: d.file.name, at: d.uploadedAt, by: d.uploadedBy, size: d.file.size, status: d.status }))} />
            <Field label="Remark">
              <Textarea rows={3} value={remarks} onChange={onSelect(setRemarks)} />
            </Field>
            {err ? <Alert tone="error">{err}</Alert> : null}
          </div>
        </Card>
        <Card>
          <CardHeader title="Document validation" description="Checked again by the server when you save." />
          <ul className="space-y-2 p-4 text-[13px]">
            {checks.map((c) => (
              <li key={c.label} className="flex items-start gap-2">
                <Icon name={c.ok ? 'checkCircle' : 'alertCircle'} size={15} className={`mt-0.5 shrink-0 ${c.ok ? 'text-success-600' : 'text-danger-600'}`} />
                <span>
                  {c.label}
                  {c.note ? <span className="block text-[11px] text-muted">{c.note}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  )
}
