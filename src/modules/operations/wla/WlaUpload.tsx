// Upload a WLA statement on behalf of a franchise (`/operations/wla-statements/upload`, `/new`,
// `/operations/wla-statements/upload`, `?replace=ID`): same site / account mapping, live checks and save call.
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useSites } from '@/data/network'
import {
  WLA_FILE_TYPES,
  WLA_MAX_MB,
  logWlaAccessAsync,
  periodLabel,
  runChecks,
  uploadWlaAsync,
  useWlaStatements,
} from '@/data/wlaStatements'
import { actorName } from '@/data/workflow'
import { FileDrop } from '@/ds/FileDrop'
import { CRISP_SCOPE, Alert, Card, CardHeader, Field, Input, PageHeader, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { NoAccess, onSelect } from '../shared'
import { useEodRights } from '../eod/common'
import { newestFirst, useViewFile } from '../viewFile'
import {
  AtmSearch,
  DocsCard,
  FetchedBoxes,
  FormFooter,
  RemarksCard,
  monthOptions,
  useAtmDetails,
  viewPickedFile,
  withPicked,
} from '../sumitForm'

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
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const site = sites.find((s) => s.siteId === siteId)
  // UAT 07.12.2026 p22: searched by ATM ID only; Site ID, franchisee, mobile, model and email are fetched
  const boxes = useAtmDetails(site)
  const uploaded = list.filter((x) => site && x.siteId === site.siteId && (!period || x.period === period)).sort(newestFirst)
  const viewFile = useViewFile()
  // client 14.12.2026: view-only (opens the stored file, logged as a View); no download here
  const viewDoc = (id: string) => {
    const x = list.find((y) => y.id === id)
    if (x) viewFile({ fileId: x.fileId, name: x.file.name }, () => logWlaAccessAsync(x.id, actorName(), 'View'))
  }
  const checks = runChecks({ site, period, fileName: file?.name ?? '', size: file?.size ?? 0, readable }, list, replacing?.id)
  const failing = checks.filter((c) => !c.ok)
  const docs = withPicked(
    uploaded.map((x) => ({ id: x.id, name: x.file.name, at: x.uploadedAt, by: x.uploadedBy, size: x.file.size, status: x.status })),
    file,
  )

  if (!(rights.verify || rights.create)) return <NoAccess what="uploading WLA statements" />

  const pick = (f: File) => {
    const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
    if (!WLA_FILE_TYPES.includes(ext)) return setFileErr(`Allowed: ${WLA_FILE_TYPES.join(', ').toUpperCase()}.`)
    if (f.size > WLA_MAX_MB * 1024 * 1024) return setFileErr(`The file is larger than ${WLA_MAX_MB} MB.`)
    setFileErr('')
    setFile(f)
  }
  const submit = async () => {
    // client 15.12.2026 ("not working"): say plainly what is missing instead of a server block
    if (!file) return setErr('Choose the WLA statement PDF first.')
    if (!readable) return setErr('Tick "I opened the file. It is readable and not blurred." before submitting.')
    setBusy(true)
    setErr('')
    const res = await uploadWlaAsync(
      {
        siteId,
        period,
        file: file ? { name: file.name, size: file.size } : null,
        passwordProtected: pwd,
        password,
        readable,
        remarks,
        replacingId: replacing?.id,
        hitachiCode: replacing?.hitachiCode,
        clDate: replacing?.clDate,
        actionTaken: replacing?.actionTaken,
      },
      'Web (on behalf)',
      file,
    )
    setBusy(false)
    if (res.error) return setErr(res.error)
    toast.success(`${res.rec!.id} uploaded. CRM verification task ${res.rec!.taskId ?? 'raised'}.`)
    navigate('/operations/wla-statements')
  }

  // client 14.12.2026: same layout as Sumit's WLA statement form (ATM & month, document, uploaded documents, remarks)
  return (
    <div data-crisp-page className={`space-y-3 pb-6 ${CRISP_SCOPE}`}>
      <PageHeader
        info="Upload and manage WLA statement for the selected ATM and month."
        title={replacing ? `Replace ${replacing.id} (${replacing.status.toLowerCase()})` : 'WLA Statement'}
        breadcrumbs={[
          { label: 'Operations', to: '/operations' },
          { label: 'WLA Statement', to: '/operations/wla-statements' },
          { label: replacing ? 'Replace' : 'New' },
        ]}
      />
      {replacing ? (
        <Alert tone="warning">
          {replacing.status === 'Withdrawn'
            ? `Withdrawn by ${replacing.withdrawnBy ?? 'the uploader'}: ${replacing.withdrawReason ?? ''}`
            : `Returned by ${replacing.verifiedBy}: ${replacing.reason}`}
          . The new file becomes version {replacing.version + 1}; the old one is kept in the replacement history.
        </Alert>
      ) : null}

      <Card>
        <CardHeader
          icon="fileText"
          tone="brand"
          title="1. ATM & Month Details"
          description="Search and select ATM to fetch franchise details automatically."
        />
        <div className="space-y-3 p-4">
          <div className="grid gap-3 md:grid-cols-2">
            <AtmSearch
              sites={sites}
              value={q}
              disabled={!!replacing}
              pickedSiteId={siteId}
              onChange={(v) => {
                setQ(v)
                if (site && v !== site.atmId) setSiteId('')
              }}
              onPick={(s) => {
                setSiteId(s.siteId)
                setQ(s.atmId)
              }}
            />
            <Field label="Month" required>
              <Select value={period} onChange={onSelect(setPeriod)} disabled={!!replacing}>
                <option value="">Select Month & Year (e.g. Oct 2026)</option>
                {monthOptions(period).map((m) => (
                  <option key={m} value={m}>
                    {periodLabel(m)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <FetchedBoxes items={boxes} />
        </div>
      </Card>

      <Card>
        <CardHeader
          icon="file"
          tone="brand"
          title="2. WLA Statement Document"
          description="Upload the WLA statement document for the selected ATM and month."
        />
        <div className="space-y-3 p-4">
          <FileDrop large hint={`PDF only (Max size: ${WLA_MAX_MB} MB)`} accept=".pdf,application/pdf" onFiles={([file]) => pick(file)} />
          {fileErr ? <p className="text-label text-danger-700">{fileErr}</p> : null}
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <label className="flex items-center gap-2 text-body">
              <input type="checkbox" checked={pwd} onChange={(e) => setPwd(e.target.checked)} className="h-4 w-4 accent-brand-600" /> File
              is password protected
            </label>
            <label className="flex items-center gap-2 text-body">
              <input
                type="checkbox"
                checked={readable}
                onChange={(e) => setReadable(e.target.checked)}
                className="h-4 w-4 accent-brand-600"
              />{' '}
              I opened the file. It is readable and not blurred.
            </label>
          </div>
          {pwd ? (
            <Field label="File password" required className="max-w-sm">
              <Input type="password" value={password} onChange={onSelect(setPassword)} autoComplete="off" />
            </Field>
          ) : null}
        </div>
      </Card>

      <DocsCard
        no={3}
        docs={docs}
        onRemovePicked={() => setFile(null)}
        onView={viewDoc}
        onViewAll={() => uploaded[0] && viewDoc(uploaded[0].id)}
        onViewPicked={() => viewPickedFile(file)}
      />

      <RemarksCard no={4} value={remarks} onChange={setRemarks} />

      {err ? <Alert tone="error">{err}</Alert> : null}
      {failing.length && file ? <Alert tone="warning">{failing.map((c) => c.note ?? c.label).join(' · ')}</Alert> : null}
      <FormFooter onBack={() => navigate('/operations/wla-statements')} onSubmit={() => void submit()} busy={busy} />
    </div>
  )
}
