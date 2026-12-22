// Security cheques: dispatch / POD, each cheque (record sheet), scanned copies, add cheque, upload a copy.
import { useState } from 'react'
import { Download, FileText, Landmark, Plus, Truck, UploadCloud } from 'lucide-react'
import { updateChequeRecord } from '@/data/legalCheques'
import { useToast } from '@/ds/useToast'
import { MBanner, MButton, MCard, MConfirm, MEmpty, MFacts, MFilePick, MList, MPill, MRow, MScreen, MSection, MSheet } from '@/mobile/ui'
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

function ChequeSheet({ c, idx, copy, onClose }: { c: ChequeItem; idx: number; copy?: ChequeCopy; onClose: () => void }) {
  const toast = useToast()
  const name = c.copyDocName || copy?.name
  return (
    <MSheet
      open
      title={`Cheque ${pad(idx + 1)} · #${c.chequeNumber}`}
      subtitle={c.bankName}
      onClose={onClose}
      footer={
        name ? (
          <MButton block variant="secondary" icon={Download} onClick={() => toast.info(`Downloading ${name}…`)}>
            Download copy
          </MButton>
        ) : undefined
      }
    >
      <MPill>{c.status}</MPill>
      <MFacts
        items={[
          { label: 'Bank', value: c.bankName },
          { label: 'Account number', value: maskNo(c.accountNumber) },
          { label: 'Allotted to', value: c.allottedTo },
          { label: 'Pay', value: payee(c.allottedTo) },
          { label: 'Purpose', value: c.purpose },
          c.courier ? { label: 'Sent by', value: `${c.courier}${c.docket ? ` · ${c.docket}` : ''}` } : null,
          c.receivedBy ? { label: 'Received by', value: c.receivedBy } : null,
          c.custody ? { label: 'Kept with', value: c.custody } : null,
          {
            label: 'Scanned copy',
            value: name ? `${name}${c.copyDocSize ? ` · ${c.copyDocSize}` : copy ? ` · ${copy.sizeKb} KB` : ''}` : 'No copy yet',
          },
          copy ? { label: 'Copy uploaded', value: copy.uploadedAt } : null,
        ]}
      />
    </MSheet>
  )
}

function UploadCopySheet({ open, onClose, data }: { open: boolean; onClose: () => void; data: LegalData }) {
  const toast = useToast()
  const [file, setFile] = useState<File | null>(null)
  const [ask, setAsk] = useState(false)
  const rec = data.chequeRecords[0]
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
          <MFilePick file={file} onPick={setFile} onClear={() => setFile(null)} accept="application/pdf,image/*" hint="PDF or photo" />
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
  const toast = useToast()
  const [open, setOpen] = useState<number | null>(null)
  const [copyOpen, setCopyOpen] = useState(false)
  const [preview, setPreview] = useState<ChequeCopy | null>(null)
  const { cheques, chequeCopies: copies, dispatch } = data
  const linked = (c: ChequeItem) => copies.find((d) => d.chequeNumber === c.chequeNumber)
  const rw = !data.isFranchisee

  return (
    <MScreen>
      <MCard className="space-y-3 p-4">
        <div className="flex items-center gap-2">
          <Truck size={17} className="text-[#1e3f95]" />
          <span className="flex-1 text-[14px] font-bold text-slate-900">Dispatch and custody</span>
          <MPill>{dispatch.podStatus}</MPill>
        </div>
        <MFacts
          items={[
            { label: 'Sent by', value: dispatch.postalMethod },
            { label: 'Docket number', value: dispatch.docketNo },
            { label: 'POD date', value: dispatch.podDate },
            { label: 'Cheques', value: String(cheques.length) },
            { label: 'Received by', value: dispatch.receivedBy },
            { label: 'Kept with', value: dispatch.custody },
          ]}
        />
      </MCard>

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
                title={`Cheque ${pad(i + 1)} · #${c.chequeNumber}`}
                subtitle={`${c.siteId ? `Site ${data.sites.findIndex((x) => x.siteId === c.siteId) + 1} · ${c.atmId} · ` : ''}${c.bankName || '—'} · for ${c.allottedTo}`}
                right={<MPill>{c.status}</MPill>}
                onClick={() => setOpen(i)}
              />
            ))}
          </MList>
        ) : (
          <MCard>
            <MEmpty
              icon={Landmark}
              title="No cheques on record"
              text="Add each security cheque with the courier / Speed Post docket you sent it with."
            />
          </MCard>
        )}
      </MSection>

      <MSection
        title={`Scanned copies (${copies.length})`}
        action={
          rw ? (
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
                subtitle={`Cheque #${d.chequeNumber} · ${d.sizeKb} KB · ${d.uploadedAt}`}
                onClick={() => setPreview(d)}
              />
            ))}
          </MList>
        ) : (
          <p className="px-1 text-[13px] text-slate-500">No scanned copies yet.</p>
        )}
      </MSection>

      {open != null && cheques[open] ? (
        <ChequeSheet c={cheques[open]} idx={open} copy={linked(cheques[open])} onClose={() => setOpen(null)} />
      ) : null}
      {preview ? (
        <MSheet
          open
          title={preview.name}
          subtitle={`Cheque #${preview.chequeNumber}`}
          onClose={() => setPreview(null)}
          footer={
            <MButton block variant="secondary" icon={Download} onClick={() => toast.info(`Downloading ${preview.name}…`)}>
              Download
            </MButton>
          }
        >
          <MFacts
            items={[
              { label: 'Linked cheque', value: `#${preview.chequeNumber}` },
              { label: 'Size', value: `${preview.sizeKb} KB` },
              { label: 'Uploaded', value: preview.uploadedAt },
              { label: 'Type', value: preview.type },
            ]}
          />
        </MSheet>
      ) : null}
      <UploadCopySheet open={copyOpen} onClose={() => setCopyOpen(false)} data={data} />
    </MScreen>
  )
}
