// Security cheques: one dispatch / acknowledgement card per collection record (site), each cheque (record sheet),
// scanned copies, add cheque, upload a copy (demo preview only). Names as on the admin cheque record.
import { useState } from 'react'
import { Eye, FileText, Landmark, Plus, Truck, UploadCloud } from 'lucide-react'
import { updateChequeRecord, type ChequeRecord } from '@/data/legalCheques'
import { apiEnabled } from '@/lib/api'
import { fmtDate } from '@/mobile/data/mobileSession'
import { useToast } from '@/ds/useToast'
import {
  MBanner,
  MButton,
  MCard,
  MConfirm,
  MEmpty,
  MFacts,
  MFilePick,
  MList,
  MPill,
  MRow,
  MScreen,
  MSection,
  MSheet,
  type Tone,
} from '@/mobile/ui'
import { ACCEPT, FILE_HINT, fileProblem, useViewFile } from './files'
import { maskNo, type ChequeCopy, type ChequeItem, type LegalData } from './useLegalData'

const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`)
const payee = (a?: string) =>
  a === 'Hitachi'
    ? 'Hitachi Payment Services'
    : a === 'Both'
      ? 'Hitachi Payment Services / Dexter India'
      : a === 'Bank'
        ? 'Sponsor bank'
        : 'Dexter India'

const ACK_TONE: Record<ChequeRecord['acknowledgement'], Tone> = {
  Acknowledged: 'emerald',
  Received: 'sky',
  Pending: 'amber',
  Rejected: 'rose',
}
const Ack = ({ r }: { r: ChequeRecord }) => <MPill tone={ACK_TONE[r.acknowledgement] ?? 'slate'}>{r.acknowledgement}</MPill>
const pod = (no?: string, date?: string, by?: string) => [no, date, by].filter(Boolean).join(' · ')

function DispatchCard({ r }: { r: ChequeRecord }) {
  const viewFile = useViewFile()
  return (
    <MCard className="space-y-3 p-4">
      <div className="flex items-start gap-2">
        <Truck size={17} className="mt-0.5 shrink-0 text-[#1453ca]" />
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-bold text-slate-900">Dispatch and acknowledgement</span>
          <span className="block text-[12px] text-slate-500">
            {r.atmId} · {r.siteId} · {r.id}
          </span>
        </span>
        <Ack r={r} />
      </div>
      <MFacts
        items={[
          { label: 'POD Date', value: r.frPodDate },
          { label: 'POD Number', value: r.frPod },
          { label: 'Postal Service Name', value: r.courierName },
          { label: 'Received by', value: r.receivedBy },
          { label: 'Dispatched by', value: r.dispatchedBy },
          { label: 'Handover staff', value: r.handoverStaff },
          { label: 'Collection type', value: r.type },
          { label: 'Cheques', value: String(r.chequeEntries.length) },
          r.podToBank ? { label: 'Dispatch POD', value: pod(r.podToBank, r.bankPodDate, r.dispatchCourier) } : null,
          r.dispatchedTo ? { label: 'Dispatched to', value: r.dispatchedTo } : null,
          r.remark ? { label: 'Remark', value: r.remark } : null,
        ]}
      />
      {r.courierReceipt ? (
        <MButton block variant="secondary" icon={Eye} onClick={() => viewFile(r.courierReceipt)}>
          View courier receipt
        </MButton>
      ) : null}
    </MCard>
  )
}

function ChequeSheet({ c, idx, copies, onClose }: { c: ChequeItem; idx: number; copies: ChequeCopy[]; onClose: () => void }) {
  const viewFile = useViewFile()
  const { entry, rec } = c
  return (
    <MSheet open title={`Cheque ${pad(idx + 1)} · #${entry.chequeNumber}`} subtitle={`${rec.atmId} · ${rec.siteId}`} onClose={onClose}>
      <Ack r={rec} />
      <MFacts
        items={[
          { label: 'FR Bank Name', value: entry.bankName },
          { label: 'Account Number', value: maskNo(entry.accountNumber) },
          { label: 'Cheque Number', value: entry.chequeNumber },
          { label: 'Allotted to', value: entry.allottedTo },
          { label: 'Pay', value: payee(entry.allottedTo) },
          { label: 'Purpose', value: entry.purpose },
        ]}
      />
      {copies.length ? (
        <MSection title="Scanned copies on this record">
          <MList>
            {copies.map((d) => (
              <MRow key={d.id} icon={Eye} tone="sky" title={d.name} subtitle={`${d.sizeKb} KB`} onClick={() => viewFile(d)} />
            ))}
          </MList>
        </MSection>
      ) : (
        <p className="text-[13px] text-slate-500">No scanned copy on this record yet.</p>
      )}
    </MSheet>
  )
}

function UploadCopySheet({ open, onClose, data }: { open: boolean; onClose: () => void; data: LegalData }) {
  const toast = useToast()
  const [file, setFile] = useState<File | null>(null)
  const [ask, setAsk] = useState(false)
  const rec = data.chequeRecords[0]
  const pick = (f: File) => {
    const bad = fileProblem(f)
    if (bad) toast.error(bad)
    else setFile(f)
  }
  const send = () => {
    setAsk(false)
    if (!file || !rec) return
    updateChequeRecord(rec.id, {
      documents: [
        ...rec.documents,
        { name: file.name, sizeKb: Math.max(1, Math.round(file.size / 1024)), type: file.type || 'application/pdf' },
      ],
    })
    toast.success('Cheque copy uploaded', `“${file.name}” is attached to your cheque record.`)
    setFile(null)
    onClose()
  }
  return (
    <>
      <MSheet
        open={open && !ask}
        title="Upload a cheque copy"
        subtitle="Scanned PDF or photo of a submitted cheque."
        onClose={onClose}
        footer={
          <MButton block icon={UploadCloud} disabled={!file || !rec} onClick={() => setAsk(true)}>
            Upload copy
          </MButton>
        }
      >
        {rec ? (
          <MFilePick file={file} onPick={pick} onClear={() => setFile(null)} accept={ACCEPT} hint={FILE_HINT} />
        ) : (
          <MBanner tone="warning">Add a cheque first — the copy is attached to a cheque record.</MBanner>
        )}
      </MSheet>
      <MConfirm
        open={open && ask}
        title="Upload this cheque copy?"
        text={`“${file?.name}” is attached to cheque record ${rec?.id ?? ''}.`}
        confirmLabel="Upload"
        onConfirm={send}
        onClose={() => setAsk(false)}
      />
    </>
  )
}

export default function ChequesView({ data, onAdd }: { data: LegalData; onAdd: () => void }) {
  const viewFile = useViewFile()
  const [open, setOpen] = useState<number | null>(null)
  const [copyOpen, setCopyOpen] = useState(false)
  const [preview, setPreview] = useState<ChequeCopy | null>(null)
  const { cheques, chequeCopies: copies, chequeRecords } = data
  // the copy upload only writes to the demo register, so it is not offered when the app runs on the server
  const canUploadCopy = !data.isFranchisee && !apiEnabled

  return (
    <MScreen>
      {chequeRecords.map((r) => (
        <DispatchCard key={r.id} r={r} />
      ))}

      <MSection
        title={`Cheques (${cheques.length})`}
        action={
          <MButton size="md" variant="soft" icon={Plus} onClick={onAdd}>
            Add cheque
          </MButton>
        }
      >
        {cheques.length ? (
          <MList>
            {cheques.map((c, i) => (
              <MRow
                key={c.id}
                icon={Landmark}
                tone="brand"
                title={`Cheque ${pad(i + 1)} · #${c.entry.chequeNumber}`}
                subtitle={`Site ${data.sites.findIndex((x) => x.siteId === c.rec.siteId) + 1} · ${c.rec.atmId} · ${c.entry.bankName || '—'} · for ${c.entry.allottedTo}`}
                right={<Ack r={c.rec} />}
                onClick={() => setOpen(i)}
              />
            ))}
          </MList>
        ) : (
          <MCard>
            <MEmpty
              icon={Landmark}
              title="No cheques on record"
              text="Add each security cheque with the POD number of the courier / Speed Post you sent it with."
            />
          </MCard>
        )}
      </MSection>

      <MSection
        title={`Scanned copies (${copies.length})`}
        action={
          canUploadCopy ? (
            <MButton size="md" variant="soft" icon={UploadCloud} onClick={() => setCopyOpen(true)}>
              Upload copy
            </MButton>
          ) : undefined
        }
      >
        {copies.length ? (
          <MList>
            {copies.map((d) => (
              <MRow
                key={d.id}
                icon={FileText}
                tone="sky"
                title={d.name}
                subtitle={`${d.rec.atmId} · ${d.rec.siteId} · ${d.sizeKb} KB`}
                onClick={() => setPreview(d)}
              />
            ))}
          </MList>
        ) : (
          <p className="px-1 text-[13px] text-slate-500">No scanned copies yet.</p>
        )}
      </MSection>

      {open != null && cheques[open] ? (
        <ChequeSheet
          c={cheques[open]}
          idx={open}
          copies={copies.filter((d) => d.rec.id === cheques[open]!.rec.id)}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {preview ? (
        <MSheet
          open
          title={preview.name}
          subtitle={`${preview.rec.atmId} · ${preview.rec.siteId}`}
          onClose={() => setPreview(null)}
          footer={
            <MButton block variant="secondary" icon={Eye} onClick={() => viewFile(preview)}>
              View copy
            </MButton>
          }
        >
          <MFacts
            items={[
              { label: 'Cheque record', value: preview.rec.id },
              { label: 'Cheques on this record', value: preview.rec.chequeEntries.map((e) => `#${e.chequeNumber}`).join(', ') },
              { label: 'Size', value: `${preview.sizeKb} KB` },
              { label: 'Type', value: preview.type },
              { label: 'Record updated', value: fmtDate(preview.rec.updatedAt) },
            ]}
          />
        </MSheet>
      ) : null}
      {canUploadCopy ? <UploadCopySheet open={copyOpen} onClose={() => setCopyOpen(false)} data={data} /> : null}
    </MScreen>
  )
}
