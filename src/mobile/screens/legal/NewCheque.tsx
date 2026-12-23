// Add a security cheque (UAT 04.12.2026). The franchisee picks the site (site number shown for every site), enters
// the cheque number, bank (search + pick), the 15-digit account, purpose and the scanned cheque — the amount of a
// security cheque is always 0 — and how it was sent to Dexter India: courier / Speed Post, POD / docket number,
// dispatch date and a photo of the courier receipt.
// API mode → files uploaded, POST /my/legal/cheques (Postal team receives it → cheque team verifies → Admin approves);
// demo mode → the local cheque register.
import { useState } from 'react'
import { Plus } from 'lucide-react'
import { addChequeRecord, updateChequeRecord, type ChequeAllottedTo } from '@/data/legalCheques'
import { apiEnabled, post, uploadFile } from '@/lib/api'
import { useToast } from '@/ds/useToast'
import {
  MActionBar,
  MBanner,
  MButton,
  MCard,
  MConfirm,
  MField,
  MFilePick,
  MInput,
  MScreen,
  MSearchSelect,
  MSection,
  MSelect,
} from '@/mobile/ui'
import { useBanks } from '@/mobile/banks'
import { useMasterOptions } from '@/lib/masters'
import { ACCEPT, FILE_HINT, fileProblem } from './files'
import type { LegalData } from './useLegalData'
import { todayIso } from '@/lib/format'

const COURIERS = ['India Post (Speed Post)', 'BlueDart', 'DTDC', 'Trackon', 'Professional Couriers', 'Delhivery', 'By hand']

export default function NewCheque({ data, onDone }: { data: LegalData; onDone: () => void }) {
  const toast = useToast()
  const [siteId, setSiteId] = useState(() => data.sites[0]?.siteId ?? '')
  const [num, setNum] = useState('')
  const [bank, setBank] = useState(() => (data.bank.bankName !== '—' ? data.bank.bankName : ''))
  const [acc, setAcc] = useState('')
  const [allotted, setAllotted] = useState<ChequeAllottedTo>('Dexter')
  const [purpose, setPurpose] = useState('Security Deposit Guarantee')
  const [file, setFile] = useState<File | null>(null)
  const [courier, setCourier] = useState(COURIERS[0]!)
  const [docket, setDocket] = useState('')
  const [sentOn, setSentOn] = useState(todayIso)
  const [receipt, setReceipt] = useState<File | null>(null)
  const [err, setErr] = useState<Record<string, string>>({})
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  // admin-editable masters (banks, couriers; 'Allotted to' is a fixed list whose labels come from the master)
  const banks = useBanks()
  const courierMaster = useMasterOptions('couriers', { fallback: COURIERS }).options
  const couriers = courierMaster.some((o) => !o.inactive) ? courierMaster : COURIERS.map((c) => ({ value: c, label: c }))
  const allottedOpts = useMasterOptions('chequeAllottedTo', { fallback: ['Dexter', 'Hitachi', 'Bank', 'Both'] }).options
  const site = data.sites.find((x) => x.siteId === siteId)
  const siteNo = (id: string) => data.sites.findIndex((x) => x.siteId === id) + 1

  const check = () => {
    const e: Record<string, string> = {}
    if (!site) e.site = 'Pick the site this cheque is for.'
    if (!/^\d{6}$/.test(num.trim())) e.num = 'Cheque number: 6 digits.'
    if (bank.trim().length < 2) e.bank = 'Pick or type the bank.'
    if (!/^\d{9,18}$/.test(acc.trim())) e.acc = 'Account number: 9 to 18 digits (usually 15).'
    if (purpose.trim().length < 2) e.purpose = 'Enter the purpose.'
    if (docket.trim().length < 3) e.docket = 'Enter the POD Number (at least 3 characters).'
    if (file && fileProblem(file)) e.file = fileProblem(file)!
    if (receipt && fileProblem(receipt)) e.receipt = fileProblem(receipt)!
    if (!sentOn) e.sentOn = 'Enter the POD Date.'
    setErr(e)
    if (!Object.keys(e).length) setAsk(true)
  }

  const save = async () => {
    if (!site) return
    if (apiEnabled) {
      setBusy(true)
      try {
        const ref = (f: File, x: { fileId: string; name: string; size: number; mime: string }) => ({
          fileId: x.fileId,
          name: x.name,
          sizeKb: Math.max(1, Math.round((x.size || f.size) / 1024)),
          type: x.mime || f.type || 'application/pdf',
        })
        const chequeFile = file
          ? ref(file, await uploadFile(file, { purpose: 'legal', entity: 'LegalCheque', ref: site.siteId }))
          : undefined
        const receiptFile = receipt
          ? ref(receipt, await uploadFile(receipt, { purpose: 'legal', entity: 'LegalCheque', ref: site.siteId }))
          : undefined
        await post('/my/legal/cheques', {
          siteId: site.siteId,
          chequeNumber: num.trim(),
          bankName: bank.trim(),
          accountNumber: acc.trim(),
          allottedTo: allotted,
          purpose: purpose.trim(),
          courierName: courier,
          docketNumber: docket.trim(),
          dispatchDate: sentOn,
          ...(chequeFile ? { chequeFile } : {}),
          ...(receiptFile ? { receiptFile } : {}),
        })
        await data.reload()
        toast.success(
          `Cheque #${num.trim()} sent`,
          'The Postal team receives it, then the cheque team verifies it. You get an alert when Admin approves it.',
        )
        setAsk(false)
        onDone()
      } catch (e) {
        setAsk(false)
        setErr({ form: e instanceof Error ? e.message : 'The server refused the cheque.' })
      } finally {
        setBusy(false)
      }
      return
    }
    const doc = file ? [{ name: file.name, sizeKb: Math.max(1, Math.round(file.size / 1024)), type: file.type || 'application/pdf' }] : []
    const note = `${purpose.trim()} · sent by ${courier} ${docket.trim()} on ${sentOn} (franchise app)`
    const entry = {
      id: `E${Date.now().toString(36)}`,
      bankName: bank.trim(),
      accountNumber: acc.trim(),
      chequeNumber: num.trim(),
      allottedTo: allotted,
      purpose: purpose.trim(),
    }
    const rec = data.chequeRecords.find((r) => r.siteId === site.siteId)
    if (rec)
      updateChequeRecord(rec.id, {
        chequeEntries: [...rec.chequeEntries, { ...entry, sn: rec.chequeEntries.length + 1 }],
        documents: [...rec.documents, ...doc],
        frPod: docket.trim(),
        frPodDate: sentOn,
        courierName: courier,
        acknowledgement: 'Pending',
        remark: note,
      })
    else
      addChequeRecord({
        siteId: site.siteId,
        atmId: site.atmId,
        franchiseeName: data.franchise?.name ?? data.frId,
        mobileNumber: data.user?.phone ?? '',
        model: site.machineType,
        type: 'FR',
        frBankName: bank.trim(),
        frPod: docket.trim(),
        frPodDate: sentOn,
        courierName: courier,
        hitachiChequeNumber: allotted === 'Hitachi' || allotted === 'Both' ? num.trim() : '',
        dexterChequeNumber: allotted === 'Dexter' || allotted === 'Both' ? num.trim() : '',
        podToBank: '',
        bankPodDate: '',
        acknowledgement: 'Pending',
        dispatchedBy: data.user?.name ?? '',
        receivedBy: '',
        documentType: 'Cheque Scan PDF',
        documents: doc,
        handoverStaff: '',
        remark: note,
        chequeEntries: [{ ...entry, sn: 1 }],
      })
    setAsk(false)
    toast.success(`Cheque #${num.trim()} recorded`, 'The Legal team will acknowledge it when they receive it.')
    onDone()
  }

  return (
    <MScreen>
      <div className="px-0.5">
        <h2 className="text-[17px] font-bold text-slate-900">Add a security cheque</h2>
        <p className="text-[13px] text-slate-500">Cheque details, a scanned copy and how you sent it to Dexter India.</p>
      </div>
      {err.form ? <MBanner tone="error">{err.form}</MBanner> : null}
      <MCard className="space-y-4 p-4">
        <MField label="Site" required htmlFor="chq-site" error={err.site}>
          <MSelect id="chq-site" value={siteId} onChange={(e) => setSiteId(e.target.value)} invalid={!!err.site}>
            {data.sites.map((x) => (
              <option key={x.siteId} value={x.siteId}>
                Site {siteNo(x.siteId)} · {x.siteId} · {x.atmId}
              </option>
            ))}
          </MSelect>
        </MField>
        <MField label="FR Bank Name" required htmlFor="chq-bank" error={err.bank}>
          <MSearchSelect
            id="chq-bank"
            value={bank}
            onChange={setBank}
            options={banks}
            placeholder="Search or pick the bank"
            invalid={!!err.bank}
          />
        </MField>
        <MField
          label="Account Number"
          required
          htmlFor="chq-acc"
          error={err.acc}
          hint="The account the cheque is drawn on (usually 15 digits)"
        >
          <MInput
            id="chq-acc"
            inputMode="numeric"
            className="font-mono"
            value={acc}
            invalid={!!err.acc}
            onChange={(e) => setAcc(e.target.value.replace(/\D/g, '').slice(0, 18))}
            placeholder="e.g. 918020087654321"
          />
        </MField>
        <MField label="Cheque Number" required htmlFor="chq-no" error={err.num}>
          <MInput
            id="chq-no"
            inputMode="numeric"
            className="font-mono"
            value={num}
            invalid={!!err.num}
            onChange={(e) => setNum(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="e.g. 449105"
          />
        </MField>
        <MField label="Allotted to" htmlFor="chq-to">
          <MSelect id="chq-to" value={allotted} onChange={(e) => setAllotted(e.target.value as ChequeAllottedTo)}>
            {allottedOpts.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </MSelect>
        </MField>
        <MField label="Amount (₹)" htmlFor="chq-amt" hint="A security cheque is always for ₹0">
          <MInput id="chq-amt" value="0" readOnly disabled />
        </MField>
        <MField label="Purpose" required htmlFor="chq-purpose" error={err.purpose}>
          <MInput id="chq-purpose" maxLength={200} value={purpose} invalid={!!err.purpose} onChange={(e) => setPurpose(e.target.value)} />
        </MField>
        <MField label="Upload Cheque Copy Document (PDF / Image)" error={err.file}>
          <MFilePick file={file} onPick={setFile} onClear={() => setFile(null)} accept={ACCEPT} hint={FILE_HINT} />
        </MField>
      </MCard>

      <MSection title="Dispatch to Dexter India">
        <MCard className="space-y-4 p-4">
          <MField label="POD Date" required htmlFor="chq-sent" error={err.sentOn}>
            <MInput id="chq-sent" type="date" max={todayIso()} value={sentOn} onChange={(e) => setSentOn(e.target.value)} />
          </MField>
          <MField label="POD Number" required htmlFor="chq-docket" error={err.docket}>
            <MInput
              id="chq-docket"
              className="font-mono uppercase"
              value={docket}
              maxLength={40}
              invalid={!!err.docket}
              onChange={(e) => setDocket(e.target.value.toUpperCase())}
              placeholder="e.g. EK123456789IN"
            />
          </MField>
          <MField label="Postal Service Name" required htmlFor="chq-courier">
            <MSelect id="chq-courier" value={courier} onChange={(e) => setCourier(e.target.value)}>
              {[...couriers, ...(couriers.some((c) => c.value === courier) ? [] : [{ value: courier, label: courier }])].map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </MSelect>
          </MField>
          <MField label="Courier receipt photo" error={err.receipt}>
            <MFilePick
              file={receipt}
              onPick={setReceipt}
              onClear={() => setReceipt(null)}
              accept={ACCEPT}
              hint={FILE_HINT}
              label="Take or choose a photo"
            />
          </MField>
        </MCard>
      </MSection>

      <MActionBar>
        <MButton block icon={Plus} onClick={check}>
          Submit cheque
        </MButton>
      </MActionBar>
      <MConfirm
        open={ask}
        busy={busy}
        title={`Submit cheque #${num.trim()}?`}
        text={`Site ${siteNo(siteId)} (${siteId}) · ${bank} · sent by ${courier}, docket ${docket.trim()}. The Postal team receives it, the cheque team verifies it and Admin approves it.`}
        confirmLabel="Submit"
        onConfirm={() => void save()}
        onClose={() => setAsk(false)}
      />
    </MScreen>
  )
}
