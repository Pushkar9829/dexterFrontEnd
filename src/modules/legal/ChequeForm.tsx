import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { get, patch, post } from '@/lib/api'
import {
  CRISP_SCOPE,
  FORM_BAR,
  Alert,
  Button,
  Card,
  CardHeader,
  ErrorState,
  Field,
  FormGrid,
  Input,
  Loading,
  PageHeader,
  Select,
  Textarea,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { useMasterOptions } from '@/lib/masters'
import { useEmployees } from '@/modules/finance/lookup'
import { CHEQUE_ACK, CHEQUE_BASE, CHEQUE_DISPATCH_TO, CHEQUE_NEW_TYPES } from './ChequeList'
import {
  FilePicker,
  SitePicker,
  ViewOnlyNote,
  enc,
  errText,
  uploadLegal,
  useLegalAccess,
  type ChequeRec,
  type FileRef,
  type SiteInfo,
} from './shared'
import { Table } from '@/ds/Table'

const ALLOTTED = ['Hitachi', 'Dexter', 'Bank', 'Both']
const MIN_ENTRIES = 5
type Entry = { bankName: string; accountNumber: string; chequeNumber: string; allottedTo: string }
const blank = (from?: Entry): Entry => ({
  bankName: from?.bankName ?? '',
  accountNumber: from?.accountNumber ?? '',
  chequeNumber: '',
  allottedTo: 'Hitachi',
})
const v = (e: { target: { value: string } }) => e.target.value

/** Add / edit a cheque collection record (POST /legal/cheques, PATCH /legal/cheques/:id). */
export default function ChequeForm() {
  const { id } = useParams()
  const existing = useApi(() => (id ? get<ChequeRec>(`/legal/cheques/${enc(id)}`) : Promise.resolve(null)), [id])
  if (id && existing.error)
    return <ErrorState title="Could not load this cheque record" message={existing.error} onRetry={existing.reload} />
  // useApi keeps the previous record while the next id loads; the body seeds its state once, so wait for this id's record.
  const rec = existing.data && existing.data.chequeId === id ? existing.data : null
  if (id && !rec) return <Loading />
  return <ChequeFormBody key={id ?? 'new'} rec={rec} />
}

function ChequeFormBody({ rec }: { rec: ChequeRec | null }) {
  const navigate = useNavigate()
  const toast = useToast()
  const a = useLegalAccess()
  const staff = useEmployees()
  const [params] = useSearchParams()
  const [site, setSite] = useState(rec?.siteId ?? params.get('site') ?? '')
  const [resolved, setResolved] = useState<SiteInfo | null>(null)
  // admin-editable masters (the record's stored values stay listed, marked inactive); consts = offline fallback
  const typeOptions = useMasterOptions('chequePartyTypes', { current: rec?.type, fallback: CHEQUE_NEW_TYPES }).options
  const dispatchOptions = useMasterOptions('chequeDispatchTo', {
    current: rec?.dispatchedTo || undefined,
    fallback: CHEQUE_DISPATCH_TO,
  }).options
  const docTypeOptions = useMasterOptions('chequeDocTypes', {
    current: rec?.documentType,
    fallback: ['Cheque Scan PDF', 'Email Acknowledgment'],
  }).options
  const bankOptions = useMasterOptions('banks').options
  const [f, setF] = useState({
    franchiseeName: rec?.franchiseeName ?? '',
    mobileNumber: rec?.mobileNumber ?? '',
    model: rec?.model ?? '',
    type: rec?.type ?? '',
    dispatchedBy: rec?.dispatchedBy ?? '',
    receivedBy: rec?.receivedBy ?? '',
    courierName: rec?.courierName ?? '',
    dispatchCourier: rec?.dispatchCourier ?? '',
    dispatchedTo: rec?.dispatchedTo ?? '',
    podToBank: rec?.podToBank ?? '',
    bankPodDate: rec?.bankPodDate ?? '',
    frPod: rec?.frPod ?? '',
    frPodDate: rec?.frPodDate ?? '',
    acknowledgement: rec?.acknowledgement ?? 'Pending', // server default for a new record
    documentType: rec?.documentType ?? 'Cheque Scan PDF',
    handoverStaff: rec?.handoverStaff ?? '',
    remark: rec?.remark ?? '',
  })
  const [entries, setEntries] = useState<Entry[]>(() => {
    const e = (rec?.chequeEntries ?? []).map(({ bankName, accountNumber, chequeNumber, allottedTo }) => ({
      bankName,
      accountNumber,
      chequeNumber,
      allottedTo,
    }))
    // an existing record keeps its own number of cheques: a single cheque sent from the app must stay one cheque
    while (e.length < (rec ? 1 : MIN_ENTRIES)) e.push(blank(e[0]))
    return e
  })
  const minEntries = rec ? Math.min(MIN_ENTRIES, Math.max(1, rec.chequeEntries?.length ?? 0)) : MIN_ENTRIES
  const [stored, setStored] = useState<FileRef[]>(rec?.documents ?? [])
  const [files, setFiles] = useState<File[]>([])
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: v(e) }))

  useEffect(() => {
    if (!resolved || rec) return
    setF((x) => ({
      ...x,
      franchiseeName: x.franchiseeName || resolved.franchiseName || '',
      mobileNumber: x.mobileNumber || resolved.contact?.phone || '',
      model: x.model || resolved.model || '',
    }))
  }, [resolved, rec])

  const setEntry = (i: number, k: keyof Entry, value: string) => setEntries((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: value } : x)))
  const mobile10 = (s: string) => s.replace(/\D/g, '').slice(-10)

  const allowed = rec ? a.edit : a.create
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const x: Record<string, string> = {}
    if (!rec && !resolved) x.site = site.trim() ? 'This site is not in Site Master' : 'Enter a Site ID or ATM ID'
    if (!f.type) x.type = 'Choose the collection type'
    if (!f.handoverStaff.trim()) x.handoverStaff = 'Enter the handover staff name'
    if (f.mobileNumber && !/^[6-9]\d{9}$/.test(mobile10(f.mobileNumber)))
      x.mobileNumber = 'Enter a 10-digit Indian mobile number or leave it empty'
    if (entries.length < minEntries) x.entries = `At least ${minEntries} cheque ${minEntries === 1 ? 'entry is' : 'entries are'} required`
    entries.forEach((en, i) => {
      if (en.bankName.trim().length < 2) x[`e${i}bank`] = 'Bank name'
      if (!/^\d{6,18}$/.test(en.accountNumber.replace(/\D/g, ''))) x[`e${i}acc`] = '6–18 digits'
      if (!/^\d{6}$/.test(en.chequeNumber.trim())) x[`e${i}chq`] = '6 digits'
    })
    if (Object.keys(x).some((k) => k.startsWith('e') && k !== 'entries')) x.entries = 'Fix the highlighted cheque entries'
    setErr(x)
    if (Object.keys(x).length) return
    setBusy(true)
    try {
      const uploaded: FileRef[] = []
      for (const file of files) uploaded.push(await uploadLegal(file, { entity: 'LegalCheque', ref: rec?.chequeId ?? resolved?.siteId }))
      const chequeEntries = entries.map((en, i) => ({
        sn: i + 1,
        bankName: en.bankName.trim(),
        accountNumber: en.accountNumber.replace(/\D/g, ''),
        chequeNumber: en.chequeNumber.trim(),
        allottedTo: en.allottedTo,
      }))
      // Same derivation as the current form: FR bank = first entry; Hitachi / Dexter cheque = first entry allotted to each.
      const hitachi = chequeEntries.find((c) => c.allottedTo === 'Hitachi')?.chequeNumber ?? chequeEntries[0]?.chequeNumber ?? ''
      const dexter = chequeEntries.find((c) => c.allottedTo === 'Dexter')?.chequeNumber ?? chequeEntries[1]?.chequeNumber ?? ''
      const body = {
        franchiseeName: f.franchiseeName.trim(),
        mobileNumber: f.mobileNumber ? mobile10(f.mobileNumber) : '',
        model: f.model.trim(),
        type: f.type,
        frBankName: chequeEntries[0]?.bankName ?? '',
        frPod: f.frPod.trim(),
        frPodDate: f.frPodDate,
        hitachiChequeNumber: hitachi,
        dexterChequeNumber: dexter,
        podToBank: f.podToBank.trim(),
        bankPodDate: f.bankPodDate,
        acknowledgement: f.acknowledgement,
        dispatchedBy: f.dispatchedBy.trim(),
        receivedBy: f.receivedBy.trim(),
        courierName: f.courierName.trim(),
        dispatchCourier: f.dispatchCourier.trim(),
        dispatchedTo: f.dispatchedTo,
        documentType: f.documentType,
        documents: [...stored, ...uploaded].map((d) => ({
          fileId: d.fileId,
          name: d.name,
          sizeKb: Math.max(0, Math.round(d.sizeKb || 0)),
          type: d.type || 'application/pdf',
        })),
        handoverStaff: f.handoverStaff.trim(),
        remark: f.remark.trim(),
        chequeEntries,
      }
      const saved = rec
        ? await patch<ChequeRec>(`/legal/cheques/${enc(rec.chequeId)}`, body)
        : await post<ChequeRec>('/legal/cheques', { siteId: resolved!.siteId, ...body })
      toast.success(rec ? 'Cheque record updated' : 'Cheque record created')
      navigate(`${CHEQUE_BASE}/${enc(saved.chequeId)}`)
    } catch (y) {
      setErr({ form: errText(y) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        breadcrumbs={[
          { label: 'Cheques (FM checks)', to: CHEQUE_BASE },
          ...(rec ? [{ label: `Cheque collection · ${rec.siteId}`, to: `${CHEQUE_BASE}/${enc(rec.chequeId)}` }] : []),
        ]}
        title={rec ? 'Edit cheque record' : 'New cheque record'}
      />
      <ViewOnlyNote />
      {err.form ? <Alert className="mb-3">{err.form}</Alert> : null}
      <div className="grid gap-4">
        {/* client 13.12.2026: 1 Sender details (site, ATM, franchise, mobile, model + Type) › 2 Cheque collection & dispatch
            details › 3 Dispatched to Hitachi / BOI / BOB › 4 Cheque details › 5 Upload documents › 6 Remark */}
        <Card>
          <CardHeader title="1. Sender details" icon="atm" />
          <FormGrid page>
            <div className="sm:col-span-2">
              <SitePicker
                id="chq-site"
                label="Site ID"
                value={site}
                onChange={setSite}
                onResolved={setResolved}
                error={err.site}
                disabled={!!rec}
              />
            </div>
            <Field label="Type" required htmlFor="chq-type" error={err.type}>
              <Select id="chq-type" value={f.type} invalid={!!err.type} onChange={set('type')}>
                <option value="">Select type</option>
                {typeOptions.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="ATM ID" htmlFor="chq-atm">
              <Input id="chq-atm" value={resolved?.atmId ?? rec?.atmId ?? ''} readOnly disabled />
            </Field>
            <Field label="Franchise Name" htmlFor="chq-fr">
              <Input id="chq-fr" maxLength={150} value={f.franchiseeName} onChange={set('franchiseeName')} />
            </Field>
            <Field label="Mobile Number" htmlFor="chq-mob" error={err.mobileNumber}>
              <Input
                id="chq-mob"
                inputMode="tel"
                maxLength={14}
                value={f.mobileNumber}
                invalid={!!err.mobileNumber}
                onChange={set('mobileNumber')}
              />
            </Field>
            <Field label="Model" htmlFor="chq-model">
              <Input id="chq-model" maxLength={20} value={f.model} onChange={set('model')} />
            </Field>
          </FormGrid>
        </Card>
        <Card>
          <CardHeader title="2. Cheque collection & dispatch details" icon="truck" />
          <div className="grid gap-4 p-4 lg:grid-cols-2">
            <div className="rounded-lg border border-line p-3">
              <p className="mb-2 text-caption font-bold tracking-wider text-ink-soft uppercase">Collection details</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="POD Date" htmlFor="chq-fpd">
                  <Input id="chq-fpd" type="date" value={f.frPodDate} onChange={set('frPodDate')} />
                </Field>
                <Field label="POD Number" htmlFor="chq-fp">
                  <Input id="chq-fp" maxLength={60} value={f.frPod} onChange={set('frPod')} />
                </Field>
                <Field label="Postal Service Name" htmlFor="chq-cps">
                  <Input id="chq-cps" maxLength={100} placeholder="e.g. India Post" value={f.courierName} onChange={set('courierName')} />
                </Field>
                <Field label="Received By" htmlFor="chq-rby">
                  <Input id="chq-rby" maxLength={100} value={f.receivedBy} onChange={set('receivedBy')} />
                </Field>
              </div>
            </div>
            <div className="rounded-lg border border-line p-3">
              <p className="mb-2 text-caption font-bold tracking-wider text-ink-soft uppercase">Dispatched details</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="POD Date" htmlFor="chq-pbd">
                  <Input id="chq-pbd" type="date" value={f.bankPodDate} onChange={set('bankPodDate')} />
                </Field>
                <Field label="POD Number" htmlFor="chq-pb">
                  <Input id="chq-pb" maxLength={60} value={f.podToBank} onChange={set('podToBank')} />
                </Field>
                <Field label="Postal Service Name" htmlFor="chq-dps">
                  <Input
                    id="chq-dps"
                    maxLength={100}
                    placeholder="e.g. DTDC Courier"
                    value={f.dispatchCourier}
                    onChange={set('dispatchCourier')}
                  />
                </Field>
                <Field label="Dispatched By" htmlFor="chq-dby">
                  <Input id="chq-dby" maxLength={100} value={f.dispatchedBy} onChange={set('dispatchedBy')} />
                </Field>
              </div>
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader title="3. Dispatched to: Hitachi / BOI / BOB" icon="send" />
          <FormGrid page>
            <Field label="Dispatched To" htmlFor="chq-dto">
              <Select id="chq-dto" value={f.dispatchedTo} onChange={set('dispatchedTo')}>
                <option value="">Select</option>
                {dispatchOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Acknowledgement" htmlFor="chq-ack">
              <Select id="chq-ack" value={f.acknowledgement} onChange={set('acknowledgement')}>
                {CHEQUE_ACK.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </Field>
          </FormGrid>
        </Card>
        <Card>
          <CardHeader
            title="4. Cheque details — minimum 05 entries"
            icon="banknote"
            description={`At least ${minEntries}. FR bank and the Hitachi / Dexter cheque numbers come from these rows.`}
            action={
              <Button
                size="sm"
                variant="secondary"
                icon="plus"
                disabled={entries.length >= 20}
                onClick={() => setEntries((xs) => [...xs, blank(xs[0])])}
              >
                Add row
              </Button>
            }
          />
          <div className="overflow-x-auto">
            <Table dense minWidth={760}>
              <thead>
                <tr>
                  {['S.N.', 'FR Bank Name', 'Account Number', 'Cheque Number', 'Allotted to', 'Actions'].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {entries.map((en, i) => (
                  <tr key={i}>
                    <td className="text-muted tabular-nums">{i + 1}</td>
                    <td>
                      <Input
                        aria-label={`Bank name, row ${i + 1}`}
                        list="chq-banks"
                        autoComplete="off"
                        maxLength={100}
                        value={en.bankName}
                        invalid={!!err[`e${i}bank`]}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEntry(i, 'bankName', v(e))}
                      />
                    </td>
                    <td>
                      <Input
                        aria-label={`Account number, row ${i + 1}`}
                        inputMode="numeric"
                        maxLength={18}
                        value={en.accountNumber}
                        invalid={!!err[`e${i}acc`]}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEntry(i, 'accountNumber', v(e))}
                      />
                    </td>
                    <td>
                      <Input
                        aria-label={`Cheque number, row ${i + 1}`}
                        inputMode="numeric"
                        maxLength={6}
                        value={en.chequeNumber}
                        invalid={!!err[`e${i}chq`]}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEntry(i, 'chequeNumber', v(e))}
                      />
                    </td>
                    <td>
                      <Select
                        className="min-w-32"
                        aria-label={`Allotted to, row ${i + 1}`}
                        value={en.allottedTo}
                        onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setEntry(i, 'allottedTo', v(e))}
                      >
                        {ALLOTTED.map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </Select>
                    </td>
                    <td>
                      <Button
                        size="sm"
                        variant="danger-outline"
                        icon="trash"
                        aria-label={`Remove row ${i + 1}`}
                        disabled={entries.length <= minEntries}
                        onClick={() => setEntries((xs) => xs.filter((_, j) => j !== i))}
                      >
                        Remove
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          {err.entries ? (
            <p className="px-4 py-2 text-xs text-danger-700">
              {err.entries}: bank name, account number (6–18 digits) and cheque number (6 digits) on every row.
            </p>
          ) : null}
        </Card>
        <Card>
          <CardHeader title="5. Upload documents" icon="file" />
          <FormGrid page>
            <Field label="Documents Type" required htmlFor="chq-dt">
              <Select id="chq-dt" value={f.documentType} onChange={set('documentType')}>
                {docTypeOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Handover · Staff Name" required htmlFor="chq-hs" error={err.handoverStaff}>
              <Input
                id="chq-hs"
                list="chq-staff"
                maxLength={100}
                value={f.handoverStaff}
                invalid={!!err.handoverStaff}
                onChange={set('handoverStaff')}
              />
              <datalist id="chq-banks">
                {bankOptions.map((b) => (
                  <option key={b.value} value={b.value} />
                ))}
              </datalist>
              <datalist id="chq-staff">
                {(staff.data ?? []).map((s) => (
                  <option key={s.employeeId} value={s.name}>
                    {[s.employeeId, s.designation].filter(Boolean).join(' · ')}
                  </option>
                ))}
              </datalist>
            </Field>
            <div className="col-span-full">
              <FilePicker
                id="chq-files"
                label="Uploaded documents"
                multiple
                files={files}
                onFiles={setFiles}
                stored={stored}
                onRemoveStored={(i) => setStored((s) => s.filter((_, j) => j !== i))}
              />
            </div>
          </FormGrid>
        </Card>
        <Card>
          <CardHeader title="6. Remark" icon="file" />
          <div className="p-4">
            <Field label="Remark" htmlFor="chq-rm">
              <Textarea id="chq-rm" rows={3} maxLength={500} value={f.remark} onChange={set('remark')} />
            </Field>
          </div>
        </Card>
        {/* 19.12.2026: Cancel / save pinned to the bottom while the sections scroll (as the HR forms' bottom bar) */}
        <div className={FORM_BAR}>
          <Button
            icon="x"
            onClick={() => navigate(rec ? `${CHEQUE_BASE}/${enc(rec.chequeId)}` : CHEQUE_BASE)}
            disabled={busy}
            variant="danger-outline"
          >
            Cancel
          </Button>
          <Button type="submit" icon="check" loading={busy} disabled={!allowed}>
            {rec ? 'Save changes' : 'Create record'}
          </Button>
        </div>
      </div>
    </form>
  )
}
