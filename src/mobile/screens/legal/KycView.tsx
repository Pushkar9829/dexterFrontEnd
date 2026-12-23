// KYC / bank details: verification status, primary bank account, KYC documents (add, view, remove), address.
import { useState } from 'react'
import { BadgeCheck, Building2, Eye, FileText, Landmark, Plus, Trash2 } from 'lucide-react'
import { submitFranchiseUpload } from '@/data/franchiseUploads'
import { kycUploadStore } from '@/mobile/data/mobileFeeds'
import { apiEnabled } from '@/lib/api'
import { useToast } from '@/ds/useToast'
import { useMasterOptions } from '@/lib/masters'
import {
  MBanner,
  MButton,
  MCard,
  MConfirm,
  MEmpty,
  MFacts,
  MField,
  MFilePick,
  MHero,
  MInput,
  MList,
  MPill,
  MRow,
  MScreen,
  MSection,
  MSelect,
  MSheet,
  MTextarea,
} from '@/mobile/ui'
import { DocCard } from './DocView'
import { ACCEPT, FILE_HINT, fileProblem, useViewFile } from './files'
import type { KycDoc, LegalData } from './useLegalData'

export const KYC_DOC_TYPES = [
  'Aadhaar Card (Front & Back)',
  'PAN Card',
  'Bank Cancelled Cheque / Passbook',
  'GSTIN Registration Certificate',
  'Electricity / Utility Bill (Address Proof)',
  'Shop Rent Agreement / Possession Letter',
  'Trade License / Shop Gumasta',
  'MSME / Udyam Certificate',
  'Voter ID Card',
  'Driving License',
  'Passport Copy',
  'Board Resolution / Authority Letter',
  'Other Document',
]

const kycLabel = (k: KycDoc) => (k.status === 'Uploaded' ? 'To review' : k.status)

function AddKycSheet({ open, onClose, data }: { open: boolean; onClose: () => void; data: LegalData }) {
  const toast = useToast()
  const [picked, setType] = useState('')
  // document types = the admin-editable 'mobileKycDocTypes' master ('Other Document' is reserved: it asks for a name)
  const types = useMasterOptions('mobileKycDocTypes', { fallback: KYC_DOC_TYPES }).options
  const type = picked || types[0]?.value || 'Other Document' // starts on the first active type of the master
  const [custom, setCustom] = useState('')
  const [num, setNum] = useState('')
  const [notes, setNotes] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [err, setErr] = useState<Record<string, string>>({})
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const isOther = type === 'Other Document'
  const title = isOther ? custom.trim() || 'Custom Document' : type

  const reset = () => (setType(''), setCustom(''), setNum(''), setNotes(''), setFile(null), setErr({}))
  const check = () => {
    const e: Record<string, string> = {}
    if (isOther && !custom.trim()) e.custom = 'Enter the document name.'
    if (!file) e.file = 'Attach the document file (PDF / image).'
    else if (fileProblem(file)) e.file = fileProblem(file)!
    setErr(e)
    // UAT 04.12.2026: one tap on Submit sends it (no second confirmation step).
    if (!Object.keys(e).length) send()
  }
  const done = () => {
    setAsk(false)
    reset()
    onClose()
    toast.success(`“${title}” uploaded`, 'Pending CRM review.')
  }
  const send = () => {
    if (!file) return
    if (apiEnabled) {
      if (busy) return
      setBusy(true)
      void submitFranchiseUpload({
        kind: 'KYC',
        category: 'KYC',
        docType: title.slice(0, 60),
        docNumber: num.trim().slice(0, 40),
        remarks: notes.trim(),
        file,
      })
        .then(done)
        .catch(() => setAsk(false)) // apiCall already showed the server's message
        .finally(() => setBusy(false))
      return
    }
    kycUploadStore.set((l) => [
      {
        id: `KYC-${Date.now().toString(36).toUpperCase()}`,
        frId: data.frId,
        docType: title,
        docNumber: num.trim() || '—',
        fileName: file.name,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
        notes: notes.trim(),
        at: new Date().toISOString(),
        by: data.user?.name ?? 'Franchise',
      },
      ...l,
    ])
    done()
  }

  return (
    <>
      <MSheet
        open={open && !ask}
        title="Add a KYC document"
        subtitle="Upload what your franchise has available."
        onClose={onClose}
        footer={
          <MButton block icon={Plus} loading={busy} onClick={check}>
            Submit
          </MButton>
        }
      >
        <MField label="Document type" required htmlFor="kyc-type">
          <MSelect id="kyc-type" value={type} onChange={(e) => setType(e.target.value)}>
            {types.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </MSelect>
        </MField>
        {isOther ? (
          <MField label="Custom Document Name" required error={err.custom} htmlFor="kyc-name">
            <MInput
              id="kyc-name"
              value={custom}
              maxLength={60}
              invalid={!!err.custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder="e.g. Shop Possession Certificate"
            />
          </MField>
        ) : null}
        <MField label="Document number" htmlFor="kyc-num" hint="Last 4 digits of the Aadhaar, or the PAN / registration number">
          <MInput id="kyc-num" value={num} maxLength={40} onChange={(e) => setNum(e.target.value)} />
        </MField>
        <MField label="Upload Document File (PDF / Image)" required error={err.file}>
          <MFilePick
            file={file}
            onPick={(f) => (setFile(f), setErr((x) => ({ ...x, file: '' })))}
            onClear={() => setFile(null)}
            accept={ACCEPT}
            hint={FILE_HINT}
          />
        </MField>
        <MField label="Remarks" htmlFor="kyc-notes">
          <MTextarea
            id="kyc-notes"
            rows={2}
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Self-attested copy"
          />
        </MField>
      </MSheet>
      <MConfirm
        open={ask}
        busy={busy}
        title={`Upload “${title}”?`}
        text={`“${file?.name}” goes to your CRM for verification.`}
        confirmLabel="Upload"
        onConfirm={send}
        onClose={() => setAsk(false)}
      />
    </>
  )
}

function KycRecord({ doc, onClose }: { doc: KycDoc | null; onClose: () => void }) {
  const toast = useToast()
  const viewFile = useViewFile()
  const [ask, setAsk] = useState(false)
  if (!doc) return null
  const local = doc.status === 'Uploaded' // mock mode only: own local upload, not yet on the CRM record
  const remove = () => {
    kycUploadStore.set((l) => l.filter((k) => k.id !== doc.id))
    setAsk(false)
    onClose()
    toast.success(`“${doc.docType}” removed`, 'You can upload it again any time.')
  }
  return (
    <>
      <MSheet
        open={!ask}
        title={doc.docType}
        subtitle={doc.fileName}
        onClose={onClose}
        footer={
          <MButton block variant="secondary" icon={Eye} onClick={() => viewFile({ fileId: doc.fileId, name: doc.fileName })}>
            View document
          </MButton>
        }
      >
        <div className="flex flex-wrap gap-2">
          <MPill>{kycLabel(doc)}</MPill>
          {doc.isMandatory ? <MPill tone="amber">Required</MPill> : null}
        </div>
        {doc.verificationBadge ? (
          <MBanner tone={doc.rejected ? 'error' : doc.status === 'Approved' ? 'success' : 'info'}>{doc.verificationBadge}</MBanner>
        ) : null}
        <MFacts
          items={[
            { label: 'Document number', value: doc.docNumber },
            { label: 'Uploaded', value: doc.uploadedAt },
            { label: 'File', value: doc.fileName },
            { label: 'Size', value: `${doc.fileSizeKb} KB` },
            doc.decidedAt ? { label: 'Decision', value: `${doc.status}, ${doc.decidedAt}` } : null,
            doc.notes ? { label: 'Remarks', value: doc.notes } : null,
          ]}
        />
        {local ? (
          <MButton block variant="danger-soft" icon={Trash2} onClick={() => setAsk(true)}>
            Remove this document
          </MButton>
        ) : (
          <p className="text-[12px] text-slate-500">This document is on the CRM record. To replace it, ask your CRM manager.</p>
        )}
      </MSheet>
      <MConfirm
        open={ask}
        tone="danger"
        title="Remove this KYC document?"
        text={`“${doc.docType}” (${doc.fileName}) will be removed from your KYC documents. You can upload it again later.`}
        confirmLabel="Remove"
        onConfirm={remove}
        onClose={() => setAsk(false)}
      />
    </>
  )
}

export default function KycView({ data }: { data: LegalData }) {
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<KycDoc | null>(null)
  const docs = [...data.kycDocs].sort((a, b) => Number(!!b.rejected) - Number(!!a.rejected))
  const originals = data.legalDocs.filter((d) => d.kind === 'KYC')
  const tone = data.kycStatus === 'Verified' ? 'emerald' : data.kycStatus === 'In review' ? 'amber' : 'rose'
  return (
    <MScreen>
      <MHero
        tone={tone}
        icon={BadgeCheck}
        eyebrow="KYC verification"
        title={data.kycStatus === 'In review' ? 'Under review' : data.kycStatus}
        subtitle={`${docs.length} document${docs.length === 1 ? '' : 's'} on record`}
      />

      <MSection
        title="KYC documents"
        action={
          <MButton size="md" variant="soft" icon={Plus} onClick={() => setAdding(true)}>
            Add
          </MButton>
        }
      >
        {docs.length ? (
          <MList>
            {docs.map((k) => (
              <MRow
                key={k.id}
                icon={FileText}
                tone={k.rejected ? 'rose' : 'sky'}
                title={k.docType}
                subtitle={`${k.docNumber} · ${k.uploadedAt}`}
                right={<MPill>{kycLabel(k)}</MPill>}
                onClick={() => setOpen(k)}
              />
            ))}
          </MList>
        ) : (
          <MCard>
            <MEmpty
              icon={FileText}
              title="No KYC documents yet"
              text="Upload the documents your franchise has: Aadhaar, PAN, cancelled cheque and so on."
              action={
                <MButton icon={Plus} onClick={() => setAdding(true)}>
                  Add first document
                </MButton>
              }
            />
          </MCard>
        )}
      </MSection>

      {originals.length ? (
        <MSection title="KYC set from the Legal team">
          <div className="space-y-3">
            {originals.map((d) => (
              <DocCard key={d.id} d={d} data={data} />
            ))}
          </div>
        </MSection>
      ) : null}

      <MSection title="Primary bank account">
        <MCard className="space-y-3 p-4">
          <div className="flex items-center gap-2">
            <Landmark size={17} className="text-[#1453ca]" />
            <span className="flex-1 text-[14px] font-bold text-slate-900">{data.bank.bankName}</span>
            {data.bank.approval ? <MPill>{data.bank.approval}</MPill> : null}
          </div>
          <MFacts
            items={[
              { label: 'Account number', value: data.bank.accountNumber },
              { label: 'IFSC', value: data.bank.ifsc },
              { label: 'Account type', value: data.bank.accountType },
              { label: 'Branch', value: data.bank.branch },
              { label: 'Account holder', value: data.bank.beneficiary },
            ]}
          />
        </MCard>
      </MSection>

      <MSection title="Correspondence address">
        <MCard className="space-y-3 p-4">
          <div className="flex gap-2 text-[13px] font-semibold text-slate-800">
            <Building2 size={17} className="shrink-0 text-[#1453ca]" />
            <MFacts
              cols={1}
              items={[
                {
                  label: 'Correspondence address',
                  value: apiEnabled ? <span className="font-normal text-slate-500">Not shown in the app yet</span> : data.address.line,
                },
              ]}
            />
          </div>
          <MFacts
            items={[
              apiEnabled ? null : { label: 'Pin', value: data.address.pin },
              { label: 'State', value: data.address.state },
              { label: 'City', value: data.address.city },
            ]}
          />
        </MCard>
      </MSection>

      <AddKycSheet open={adding} onClose={() => setAdding(false)} data={data} />
      <KycRecord key={open?.id} doc={open} onClose={() => setOpen(null)} />
    </MScreen>
  )
}
