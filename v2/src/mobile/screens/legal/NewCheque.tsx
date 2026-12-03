// Add a security cheque (mock / staff preview only — franchisees in API mode see the read-only note instead).
import { useState } from 'react'
import { Plus } from 'lucide-react'
import { addChequeRecord, updateChequeRecord, type ChequeAllottedTo } from '@/data/legalCheques'
import { useToast } from '~/ds/useToast'
import { MActionBar, MBanner, MButton, MCard, MConfirm, MField, MFilePick, MInput, MScreen, MSelect } from '../../ui'
import { READ_ONLY_NOTE, type LegalData } from './useLegalData'

export default function NewCheque({ data, onDone }: { data: LegalData; onDone: () => void }) {
  const toast = useToast()
  const [num, setNum] = useState('')
  const [bank, setBank] = useState(() => (data.bank.bankName !== '—' ? data.bank.bankName : ''))
  const [acc, setAcc] = useState('')
  const [allotted, setAllotted] = useState<ChequeAllottedTo>('Hitachi')
  const [amount, setAmount] = useState('')
  const [purpose, setPurpose] = useState('Security Deposit Guarantee')
  const [file, setFile] = useState<File | null>(null)
  const [err, setErr] = useState('')
  const [ask, setAsk] = useState(false)
  const no = `Cheque ${data.cheques.length + 1 < 10 ? '0' : ''}${data.cheques.length + 1}`

  const check = () => {
    if (!num.trim()) return setErr('Enter the cheque number.')
    if (amount && !(Number(amount) > 0)) return setErr('Enter the amount in rupees, or leave it empty.')
    if (!data.isFranchisee && !data.sites[0]) return setErr('No site is mapped to your franchise yet.')
    setErr('')
    setAsk(true)
  }
  const save = () => {
    setAsk(false)
    if (data.isFranchisee) {
      toast.info(`Cheque #${num.trim()}`, READ_ONLY_NOTE)
      return onDone()
    }
    const site = data.sites[0]
    if (!site) return setErr('No site is mapped to your franchise yet.')
    const doc = file ? [{ name: file.name, sizeKb: Math.max(1, Math.round(file.size / 1024)), type: file.type || 'application/pdf' }] : []
    const note = `${purpose.trim()}${amount ? ` · ₹${Number(amount).toLocaleString('en-IN')}` : ''} (franchise app)`
    const entry = { id: `E${Date.now().toString(36)}`, bankName: bank.trim(), accountNumber: acc.trim(), chequeNumber: num.trim(), allottedTo: allotted }
    const rec = data.chequeRecords.find((r) => r.siteId === site.siteId)
    if (rec) updateChequeRecord(rec.id, { chequeEntries: [...rec.chequeEntries, { ...entry, sn: rec.chequeEntries.length + 1 }], documents: [...rec.documents, ...doc], acknowledgement: 'Pending', remark: note })
    else
      addChequeRecord({
        siteId: site.siteId, atmId: site.atmId, franchiseeName: data.franchise?.name ?? data.frId, mobileNumber: data.user?.phone ?? '', model: site.machineType, type: 'FR',
        frBankName: bank.trim(), frPod: '', frPodDate: '', hitachiChequeNumber: allotted === 'Hitachi' || allotted === 'Both' ? num.trim() : '', dexterChequeNumber: allotted === 'Dexter' || allotted === 'Both' ? num.trim() : '',
        podToBank: '', bankPodDate: '', acknowledgement: 'Pending', dispatchedBy: data.user?.name ?? '', receivedBy: '', documentType: 'Cheque Scan PDF', documents: doc, handoverStaff: '', remark: note,
        chequeEntries: [{ ...entry, sn: 1 }],
      })
    toast.success(`Cheque #${num.trim()} recorded`, 'The Legal team will acknowledge it when they receive it.')
    onDone()
  }

  return (
    <MScreen>
      <div className="px-0.5">
        <h2 className="text-[17px] font-bold text-slate-900">Add a cheque ({no})</h2>
        <p className="text-[13px] text-slate-500">Cheque details and a scanned copy.</p>
      </div>
      {data.isFranchisee ? <MBanner tone="info">{READ_ONLY_NOTE}</MBanner> : null}
      <MCard className="space-y-4 p-4">
        <MField label="Cheque number" required htmlFor="chq-no" error={err && !num.trim() ? err : undefined}>
          <MInput id="chq-no" inputMode="numeric" value={num} invalid={!!err && !num.trim()} onChange={(e) => setNum(e.target.value)} placeholder="e.g. 449105" />
        </MField>
        <MField label="Bank name" htmlFor="chq-bank">
          <MInput id="chq-bank" value={bank} onChange={(e) => setBank(e.target.value)} />
        </MField>
        <MField label="Account number" htmlFor="chq-acc">
          <MInput id="chq-acc" inputMode="numeric" value={acc} onChange={(e) => setAcc(e.target.value)} />
        </MField>
        <div className="grid grid-cols-2 gap-3">
          <MField label="Allotted to" htmlFor="chq-to">
            <MSelect id="chq-to" value={allotted} onChange={(e) => setAllotted(e.target.value as ChequeAllottedTo)}>
              <option>Hitachi</option>
              <option>Dexter</option>
              <option>Bank</option>
              <option>Both</option>
            </MSelect>
          </MField>
          <MField label="Amount (₹)" htmlFor="chq-amt">
            <MInput id="chq-amt" type="number" inputMode="numeric" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </MField>
        </div>
        <MField label="Purpose" htmlFor="chq-purpose">
          <MInput id="chq-purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
        </MField>
        <MField label="Scanned copy">
          <MFilePick file={file} onPick={setFile} onClear={() => setFile(null)} accept="application/pdf,image/*" hint="PDF or photo (optional)" />
        </MField>
        {err && num.trim() ? <MBanner tone="error">{err}</MBanner> : null}
      </MCard>
      <MActionBar>
        <MButton block icon={Plus} onClick={check}>
          Add cheque
        </MButton>
      </MActionBar>
      <MConfirm open={ask} title={`Add cheque #${num.trim()}?`} text={`${bank || 'Bank not given'} · for ${allotted}${amount ? ` · ₹${Number(amount).toLocaleString('en-IN')}` : ''}. The Legal team acknowledges it on receipt.`} confirmLabel="Add cheque" onConfirm={save} onClose={() => setAsk(false)} />
    </MScreen>
  )
}
