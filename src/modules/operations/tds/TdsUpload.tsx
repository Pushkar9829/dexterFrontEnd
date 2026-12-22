// Upload / replace a TDS letter (`/operations/tds-letters/upload`, `/new`, `?replace=ID`): franchise + FY mapping, the
// same live document checks and the same save call (POST /files + /tds-letters in API mode) as the current page.
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { TDS_MAX_MB, checksFor, openTdsAsync, uploadTdsAsync, useTdsLetters, type TdsDocType, type TdsPeriod } from '@/data/tdsLetters'
import { periodLabel } from '@/data/wlaStatements'
import { FileDrop } from '@/ds/FileDrop'
import { CRISP_SCOPE, Alert, Card, CardHeader, Field, PageHeader, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { NoAccess, onSelect } from '../shared'
import { useEodRights } from '../eod/common'
import { fyOf, quarterOf } from './period'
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
import { useSites } from '@/data/network'

export default function TdsUpload() {
  const [params] = useSearchParams()
  const docs = useTdsLetters()
  const replaceId = params.get('replace') ?? ''
  const replacing = docs.find((d) => d.id === replaceId && d.status === 'Active')
  // keyed on the document being replaced so the form starts from that document once the list has loaded
  return <UploadForm key={replacing?.id ?? 'new'} replacingId={replacing?.id} />
}

// client 14.12.2026: Sumit's TDS letter form has no document type; the letter is saved as a deduction letter
const DOC_TYPE: TdsDocType = 'TDS Deduction Letter'

function UploadForm({ replacingId }: { replacingId?: string }) {
  const navigate = useNavigate()
  const role = useRole()
  const toast = useToast()
  const rights = useEodRights('TDS Letter')
  const docs = useTdsLetters()
  const { sites } = useSites()
  const replacing = docs.find((d) => d.id === replacingId)
  const startSite = replacing
    ? sites.find((s) => (replacing.atmId && s.atmId === replacing.atmId) || (replacing.siteId && s.siteId === replacing.siteId))
    : undefined
  const [q, setQ] = useState(replacing?.atmId ?? '')
  const [siteId, setSiteId] = useState(startSite?.siteId ?? '')
  const [month, setMonth] = useState(replacing?.month ?? '')
  const [file, setFile] = useState<File | null>(null)
  const [fileErr, setFileErr] = useState('')
  const [remarks, setRemarks] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const site = sites.find((s) => s.siteId === siteId)
  const frId = replacing?.frId ?? site?.frId ?? ''
  const fy = replacing?.fy ?? (month ? fyOf(month) : '')
  const period: TdsPeriod | '' = replacing?.period ?? (month ? quarterOf(month) : '')
  const docType: TdsDocType = replacing?.docType ?? DOC_TYPE
  const atmBoxes = useAtmDetails(site)
  // client 14.12.2026: no Quarter field; the quarter is derived from the Month (saved with the letter)
  const boxes = [...atmBoxes, { label: 'Financial Year', value: fy, icon: 'calendar' }]
  const atmId = site?.atmId ?? replacing?.atmId ?? ''
  const monthKey = replacing ? (replacing.month ?? '') : month
  // letters of this ATM and month (older quarterly letters without a month: the month's FY and quarter)
  const uploaded = docs
    .filter(
      (d) =>
        frId &&
        d.frId === frId &&
        (!atmId || !d.atmId || d.atmId === atmId) &&
        (monthKey
          ? d.month === monthKey || (!d.month && d.fy === fy && d.period === period)
          : d.fy === fy && (!period || d.period === period)),
    )
    .sort(newestFirst)
  const checks = checksFor(
    {
      frId,
      fy,
      period,
      docType,
      fileName: file?.name ?? '',
      size: file?.size ?? 0,
      month: monthKey || undefined,
      atmId: atmId || undefined,
    },
    docs,
    replacing?.id,
  )
  const viewFile = useViewFile()
  // view-only (opens the stored file, logged as a View); no download here
  const viewDoc = (id: string) => {
    const d = docs.find((x) => x.id === id)
    if (d) viewFile({ fileId: d.fileId, name: d.file.name }, () => openTdsAsync(d.id, 'View'))
  }
  const failing = checks.filter((c) => !c.ok)
  const rows = withPicked(
    uploaded.map((d) => ({ id: d.id, name: d.file.name, at: d.uploadedAt, by: d.uploadedBy, size: d.file.size, status: d.status })),
    file,
  )

  if (!rights.create || role === 'Franchisee') return <NoAccess what="uploading TDS letters" />

  const pick = (f: File) => {
    // same limits as the current upload box: PDF only, at most TDS_MAX_MB
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') return setFileErr('Choose a PDF file.')
    if (f.size > TDS_MAX_MB * 1024 * 1024) return setFileErr(`The file is larger than ${TDS_MAX_MB} MB.`)
    setFileErr('')
    setFile(f)
  }
  const submit = async () => {
    if (!replacing && !site) return setErr('Search and select an ATM ID.')
    if (!replacing && !month) return setErr('Select a valid Month & Year.')
    setBusy(true)
    setErr('')
    const res = await uploadTdsAsync(
      {
        frId,
        fy,
        period,
        docType,
        tdsAmount: '',
        fileName: file?.name ?? '',
        size: file?.size ?? 0,
        remarks,
        replacingId: replacing?.id,
        hitachiCode: replacing?.hitachiCode,
        atmId: site?.atmId ?? replacing?.atmId,
        clDate: replacing?.clDate,
        actionTaken: replacing?.actionTaken,
        month: monthKey || undefined,
      },
      role,
      file,
    )
    setBusy(false)
    if (res.error) return setErr(res.error)
    toast.success(`${res.doc!.id} saved to the TDS Document Master. Only ${res.doc!.franchiseName} can see it.`)
    navigate('/operations/tds-letters')
  }

  // client 14.12.2026: same layout as Sumit's TDS letter form (ATM & month, document, uploaded documents, remarks)
  return (
    <div data-crisp-page className={`space-y-3 pb-6 ${CRISP_SCOPE}`}>
      <PageHeader
        info="Upload and manage TDS letter for the selected ATM and month."
        title={replacing ? `Replace ${replacing.id}` : 'TDS Letters'}
        breadcrumbs={[
          { label: 'Operations', to: '/operations' },
          { label: 'TDS Letters', to: '/operations/tds-letters' },
          { label: replacing ? 'Replace' : 'New' },
        ]}
      />
      {replacing ? (
        <Alert tone="warning">
          Replacing {replacing.id} ({replacing.franchiseName} · {replacing.month ? periodLabel(replacing.month) : `FY ${replacing.fy}`}).
          The old letter is kept as superseded.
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
            <Field label="Month" required={!replacing}>
              <Select value={month} onChange={onSelect(setMonth)} disabled={!!replacing}>
                <option value="">{replacing && !replacing.month ? `FY ${replacing.fy}` : 'Select Month & Year (e.g. Oct 2026)'}</option>
                {monthOptions(month || undefined).map((m) => (
                  <option key={m} value={m}>
                    {periodLabel(m)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <FetchedBoxes items={boxes} cols={3} />
        </div>
      </Card>

      <Card>
        <CardHeader
          icon="file"
          tone="brand"
          title="2. TDS Letter Document"
          description="Upload the TDS letter document for the selected ATM and month."
        />
        <div className="space-y-2 p-4">
          <FileDrop large hint={`PDF (Max size: ${TDS_MAX_MB} MB)`} accept=".pdf,application/pdf" onFiles={([file]) => pick(file)} />
          {fileErr ? <p className="text-label text-danger-700">{fileErr}</p> : null}
        </div>
      </Card>

      <DocsCard
        no={3}
        docs={rows}
        onRemovePicked={() => setFile(null)}
        onView={viewDoc}
        onViewAll={() => uploaded[0] && viewDoc(uploaded[0].id)}
        onViewPicked={() => viewPickedFile(file)}
      />

      <RemarksCard no={4} value={remarks} onChange={setRemarks} />

      {err ? <Alert tone="error">{err}</Alert> : null}
      {failing.length && file ? (
        <Alert tone="warning">{failing.map((c) => (c.note ? `${c.label}: ${c.note}` : c.label)).join(' · ')}</Alert>
      ) : null}
      <FormFooter onBack={() => navigate('/operations/tds-letters')} onSubmit={() => void submit()} busy={busy} />
    </div>
  )
}
