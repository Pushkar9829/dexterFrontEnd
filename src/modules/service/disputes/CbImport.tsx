// Import an NPCI / bank charge-back email or file → AI extraction → DRAFT dispute(s) (/operations/reconciliation/charge-back/new).
// Current app: pages/operations/ChargeBackDisputeForm.tsx (ImportChargeback). Same extraction helpers and import call.
import { localNow, errMsg } from '@/lib/helpers'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, apiEnabled } from '@/lib/api'
import { resolveSite, siteAt } from '@/lib/siteRef'
import { legacyCbrSite } from '@/data/cbrSites'
import {
  EXTRACT_FIELDS,
  detectSource,
  extractFromCsv,
  extractFromText,
  importChargebacksAsync,
  saveCbCommunicationAsync,
  type CbCommunication,
  type CbSource,
  type Extracted,
} from '@/data/chargeBackDisputes'
import { atmInfo } from '@/modules/operations/recon/atmDirectory'
import { canCrmAct, useOpsUser } from '@/modules/operations/recon/opsAccess'
import { FileRow, PickFile } from '@/ds/FileDrop'
import { CRISP_SCOPE, Alert, Badge, Button, Card, CardHeader, Field, Input, PageHeader, Select, Textarea } from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { CB_BASE, CbCommsFields, CbEmailPreview, EMPTY_CB_COMMS, useRep, type CbComms } from './shared'
import { Table } from '@/ds/Table'
import { SignedInAs } from '@/modules/common/SignedInAs'

type InputEv = React.ChangeEvent<HTMLInputElement>
type SelectEv = React.ChangeEvent<HTMLSelectElement>
type TextEv = React.ChangeEvent<HTMLTextAreaElement>

// Samples reference real Site Master ATMs (a Full Funding CBR site and a Self Funding site).
const SAMPLE_FFM = legacyCbrSite('DX-MH-01503')?.atmId ?? 'DX-MH-01503'
const SAMPLE_FFM2 = legacyCbrSite('DX-MH-01511')?.atmId ?? 'DX-MH-01511'
const SAMPLE_SF = siteAt(1, (s) => s.siteType === 'SF').atmId

const SAMPLE_EMAIL = `From: disputes@npci.example
To: recon@dexterindia.in
Subject: NFS Chargeback raised – Case No NPCI/CB/2026/88520

Dear Member,
A chargeback has been raised by the issuer for the transaction below.

Case No: NPCI/CB/2026/88520
ATM ID: ${SAMPLE_FFM}
RRN: 627118340912
Card No: 6522XXXXXXXX4410
Txn Date: 25-11-2026
Txn Time: 18:42:05
Dispute Amount: Rs 6,000
Reason: Cash not dispensed – customer account debited

Submit the response with EJ / CBR proof within 24 hours.`

const SAMPLE_CSV = `ATM ID,RRN,Txn Date,Dispute Amount,Reason,Card No,Case Ref
${SAMPLE_SF},627201118804,24-11-2026,2500,Partial dispense,4591XXXXXXXX1120,SBI-ATM-77188
${SAMPLE_FFM2},627201554120,25-11-2026,1000,Shutter timeout,6082XXXXXXXX7710,SBI-ATM-77190`

export default function CbImport() {
  const navigate = useNavigate()
  const rep = useRep()
  const toast = useToast()
  const u = useOpsUser()
  const allowed = canCrmAct(u)
  const [mode, setMode] = useState<'Email' | 'File' | 'Mailbox'>('Email')
  const [eml, setEml] = useState<File | null>(null)
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState('')
  const [source, setSource] = useState<CbSource>('NPCI')
  const [receivedAt, setReceivedAt] = useState(localNow)
  const [items, setItems] = useState<{ key: string; e: Extracted }[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [comms, setComms] = useState<CbComms>(EMPTY_CB_COMMS)
  const [showEmail, setShowEmail] = useState(false)

  const readFile = (f: File) => {
    setFileName(f.name)
    setItems(null)
    const reader = new FileReader()
    reader.onload = () => setText(String(reader.result ?? ''))
    reader.readAsText(f)
  }
  const extract = () => {
    if (!text.trim()) return toast.error('Paste the email text or upload a file first')
    const isCsv = mode === 'File' && (/\.csv$/i.test(fileName) || /^[^\n]*,[^\n]*,[^\n]*\n/.test(text))
    const out = isCsv ? extractFromCsv(text) : [extractFromText(text)]
    setSource(detectSource(text))
    const stamp = Date.now().toString(36)
    setItems(out.map((e, i) => ({ key: `${stamp}-${i}`, e })))
    toast.info(`AI extraction found ${out.length} dispute(s)`)
  }
  const create = async () => {
    if (!items?.length || busy) return
    const bad = items.findIndex(({ e }) => !e.atmId || !e.rrn)
    if (bad >= 0) return toast.error(`Row ${bad + 1}: ATM ID and RRN are needed`, 'Other fields can be fixed by CRM later.')
    // API mode: the server checks every ATM against the Site Master (and needs amount + txn date)
    const unknown = apiEnabled ? -1 : items.findIndex(({ e }) => !resolveSite(e.atmId))
    if (unknown >= 0)
      return toast.error(
        `Row ${unknown + 1}: ATM "${items[unknown].e.atmId}" is not in the Site Master`,
        'Correct the ATM ID before creating the draft.',
      )
    setBusy(true)
    try {
      const { ids, errors } = await importChargebacksAsync(
        items.map((x) => x.e),
        { kind: mode === 'Mailbox' ? 'Email' : mode, fileName: fileName || undefined, raw: text },
        source,
        receivedAt,
      )
      errors.forEach((m) => toast.error('Import failed', m))
      if (!ids.length) return
      // v1 "Communication & Remarks" entered with the import are saved on every created draft
      const filled = Object.fromEntries(
        (Object.keys(comms) as (keyof CbComms)[]).filter((k) => comms[k].trim()).map((k) => [k, comms[k].trim()]),
      ) as CbCommunication
      if (Object.keys(filled).length)
        for (const id of ids) {
          const res = await saveCbCommunicationAsync(id, filled)
          if (!res.ok) toast.error(`Remarks not saved on ${id}`, res.error)
        }
      toast.success(`${ids.length} draft dispute(s) created`, 'Franchise notified; CRM verification task created.')
      navigate(rep(ids.length === 1 ? `${CB_BASE}/${encodeURIComponent(ids[0])}` : CB_BASE))
    } catch (e) {
      toast.error('Import failed', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  // Server mailbox ingest (API mode): the raw .eml goes to the server, which parses the MIME message, runs the
  // configured extractor and creates the drafts (idempotent per Message-ID).
  const ingestEml = async (dryRun: boolean) => {
    if (!eml || busy) return
    setBusy(true)
    try {
      const form = new FormData()
      form.append('file', eml)
      const r = await api<{ created: string[]; drafts: { errors: string[]; extracted: Extracted }[]; subject: string }>(
        '/disputes/chargebacks/mailbox/ingest',
        { method: 'POST', form, query: { dryRun: dryRun ? 'true' : undefined, source } },
      )
      if (dryRun) {
        const stamp = Date.now().toString(36)
        setItems(null)
        const errs = r.drafts.flatMap((d) => d.errors)
        if (errs.length) toast.error('The email is missing data', errs[0])
        else
          toast.info(
            `Server extraction: ATM ${r.drafts[0]?.extracted.atmId ?? '—'}, RRN ${r.drafts[0]?.extracted.rrn ?? '—'}`,
            `${stamp} · ${r.subject}`,
          )
        return
      }
      toast.success(`${r.created.length} draft dispute(s) created from the email`, 'Franchise notified; CRM verification task created.')
      navigate(rep(r.created.length === 1 ? `${CB_BASE}/${encodeURIComponent(r.created[0]!)}` : CB_BASE))
    } catch (e) {
      toast.error('Email not ingested', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const setCell = (i: number, k: keyof Extracted, v: string) =>
    setItems((xs) => (xs ? xs.map((x, j) => (j === i ? { ...x, e: { ...x.e, [k]: v } } : x)) : xs))

  return (
    <div data-crisp-page className={`mx-auto w-full max-w-[1200px] pb-12 ${CRISP_SCOPE}`}>
      <PageHeader title="Import NPCI / bank email or file" breadcrumbs={[{ label: 'Charge-backs', to: rep(CB_BASE) }]} />
      <p className="mb-3 text-body text-muted">
        The Dexter AI agent extracts ATM ID, RRN, amount, date and reason and creates a DRAFT dispute. The franchise is notified
        immediately; CRM Operations then verifies the email data against the extraction.
      </p>
      <SignedInAs />
      {!allowed ? (
        <Alert tone="warning" className="mb-3">
          Import is done by CRM Operations / Admin.
        </Alert>
      ) : null}

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
          <Tabs
            chips
            inline
            value={mode}
            onChange={(v: 'Email' | 'File' | 'Mailbox') => setMode(v)}
            tabs={[
              { value: 'Email', label: 'Paste email text', icon: 'mail' },
              { value: 'File', label: 'Upload file (CSV / TXT / EML)', icon: 'file' },
              ...(apiEnabled ? [{ value: 'Mailbox' as const, label: 'Email file to server (.EML)', icon: 'inbox' as const }] : []),
            ]}
          />
          <Button
            icon="plus"
            size="sm"
            variant="secondary"
            className="ml-auto"
            onClick={() => {
              setText(mode === 'Email' ? SAMPLE_EMAIL : SAMPLE_CSV)
              setFileName(mode === 'File' ? 'npci_chargebacks.csv' : '')
              setItems(null)
            }}
          >
            Load sample {mode === 'Email' ? 'email' : 'CSV'}
          </Button>
        </div>
        {mode === 'Mailbox' ? (
          <div className="space-y-3 p-4">
            <p className="text-body text-muted">
              Upload the NPCI / bank email as saved from the mailbox (.EML). The server reads the message, extracts the dispute and creates
              the draft; the same email cannot be imported twice. Automatic mailbox polling is configured by Admin and is off by default.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <PickFile label={eml ? 'Replace file' : 'Choose email file'} accept=".eml,.txt" onFiles={([f]) => setEml(f)} />
              {eml ? <FileRow compact name={eml.name} size={eml.size} onRemove={() => setEml(null)} /> : null}
              <Select
                aria-label="Source"
                className="w-32!"
                value={source}
                onChange={(e: SelectEv) => setSource(e.target.value as CbSource)}
              >
                <option>NPCI</option>
                <option>Bank</option>
              </Select>
              <Button variant="secondary" icon="sparkles" disabled={!allowed || !eml || busy} onClick={() => void ingestEml(true)}>
                Check extraction
              </Button>
              <Button icon="plus" disabled={!allowed || !eml} loading={busy} onClick={() => void ingestEml(false)}>
                Create draft from email
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 p-4">
            {mode === 'File' ? (
              <div className="flex flex-wrap items-center gap-2">
                <PickFile
                  label={fileName ? 'Replace file' : 'Choose dispute file'}
                  accept=".csv,.txt,.eml"
                  onFiles={([f]) => readFile(f)}
                />
                {fileName ? <FileRow compact name={fileName} /> : null}
              </div>
            ) : null}
            <Textarea
              rows={12}
              className="font-mono text-xs"
              aria-label={mode === 'Email' ? 'Email text' : 'File contents'}
              value={text}
              placeholder={
                mode === 'Email'
                  ? 'Paste the NPCI / bank chargeback email here…'
                  : 'File contents appear here (you can also paste CSV rows)…'
              }
              onChange={(e: TextEv) => {
                setText(e.target.value)
                setItems(null)
              }}
            />
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Received at" htmlFor="cb-received">
                <Input
                  id="cb-received"
                  type="datetime-local"
                  className="w-52!"
                  value={receivedAt}
                  onChange={(e: InputEv) => setReceivedAt(e.target.value)}
                />
              </Field>
              <Field label="Source" htmlFor="cb-source">
                <Select id="cb-source" className="w-32!" value={source} onChange={(e: SelectEv) => setSource(e.target.value as CbSource)}>
                  <option>NPCI</option>
                  <option>Bank</option>
                </Select>
              </Field>
              <Button icon="sparkles" onClick={extract} disabled={!allowed}>
                Run AI extraction
              </Button>
            </div>
          </div>
        )}
      </Card>

      {items ? (
        <Card>
          <CardHeader
            title={`Extraction preview · ${items.length} draft(s)`}
            description="24 h response clock starts from the received time"
            icon="sparkles"
          />
          <div className="overflow-x-auto p-4">
            <Table dense minWidth={900}>
              <thead>
                <tr>
                  <th>#</th>
                  {EXTRACT_FIELDS.map((f) => (
                    <th key={f.key}>
                      {f.label}
                      {f.required ? ' *' : ''}
                    </th>
                  ))}
                  <th>Funding (from ATM)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map(({ key, e }, i) => {
                  const info = atmInfo(e.atmId ?? '')
                  return (
                    <tr key={key} className="align-top">
                      <td>{i + 1}</td>
                      {EXTRACT_FIELDS.map((f) => (
                        <td key={f.key}>
                          <input
                            aria-label={`${f.label} row ${i + 1}`}
                            value={e[f.key] ?? ''}
                            onChange={(ev) => setCell(i, f.key, ev.target.value)}
                            className={`h-7 w-full min-w-[90px] rounded-md border px-1.5 text-xs ${e[f.key] ? 'border-success-600/30 bg-success-50' : f.required ? 'border-danger-600/30 bg-danger-50' : 'border-line'}`}
                          />
                        </td>
                      ))}
                      <td>
                        {e.atmId ? (
                          <Badge tone={info.known ? (info.funding === 'Self Funding' ? 'violet' : 'indigo') : 'warning'}>
                            {info.known ? info.funding : 'ATM unknown'}
                          </Badge>
                        ) : (
                          '—'
                        )}
                        <div className="text-caption text-muted">{info.franchiseName}</div>
                      </td>
                      <td>
                        <button
                          type="button"
                          aria-label="Remove row"
                          onClick={() => setItems((xs) => (xs ? xs.filter((x) => x.key !== key) : xs))}
                          className="text-muted hover:text-danger-700"
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </Table>
            <p className="mt-2 text-label text-muted">
              Green = extracted, red = required but not found. Drafts keep the original email / file and the raw AI values; CRM changes
              later need a reason.
            </p>
            <div className="mt-4 rounded-lg border border-line p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <p className="text-body font-semibold text-ink">Communication & Remarks</p>
                <Button
                  size="sm"
                  variant="secondary"
                  icon="mail"
                  className="ml-auto"
                  disabled={!items.length}
                  onClick={() => setShowEmail((v) => !v)}
                  aria-expanded={showEmail}
                >
                  {showEmail ? 'Hide email' : 'Dispute email'}
                </Button>
              </div>
              <CbCommsFields value={comms} onChange={setComms} idPrefix="cbi-comms" />
              {showEmail && items[0] ? (
                <div className="mt-3 border-t border-line pt-3">
                  <p className="mb-2 text-xs font-semibold text-ink">System-Generated Dispute Email{items.length > 1 ? ' (row 1)' : ''}</p>
                  <CbEmailPreview
                    d={{
                      ...comms,
                      fundingModel: atmInfo(items[0].e.atmId ?? '').funding,
                      atmId: items[0].e.atmId ?? '',
                      cardNumber: items[0].e.cardNumber ?? '',
                      rrn: items[0].e.rrn ?? '',
                      txnDate: items[0].e.txnDate ?? '',
                      txnTime: items[0].e.txnTime ?? '',
                      txnAmount: items[0].e.amount ?? '',
                      disputeAmount: items[0].e.amount ?? '',
                      errorDescription: items[0].e.reason ?? '',
                    }}
                  />
                </div>
              ) : null}
            </div>
            <div className="mt-3 flex justify-end">
              <Button icon="plus" onClick={() => void create()} loading={busy} disabled={!items.length}>
                Create draft dispute{items.length > 1 ? 's' : ''}
              </Button>
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  )
}
