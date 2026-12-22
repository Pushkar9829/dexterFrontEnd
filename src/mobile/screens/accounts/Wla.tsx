// WLA statements: upload the monthly statement per WLA-mapped ATM, see history, download, withdraw.
// Same calls as v1: API mode → uploadWlaAsync (POST /files + /wla-statements); demo → uploadWla. Withdraw → withdrawWlaAsync.
import { useState } from 'react'
import { Download, FileBarChart, Undo2, Upload } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { apiEnabled } from '@/lib/api'
import { periodLabel, uploadWla, uploadWlaAsync, withdrawWlaAsync } from '@/data/wlaStatements'
import {
  MActionBar,
  MBanner,
  MButton,
  MCard,
  MConfirm,
  MEmpty,
  MFacts,
  MField,
  MFilePick,
  MInput,
  MList,
  MPill,
  MRow,
  MScreen,
  MSection,
  MSegment,
  MSelect,
  MSheet,
  MTextarea,
  toneOfStatus,
} from '@/mobile/ui'
import { lastMonth, MPassword, type AccountsData } from './shared'
import { useActionAccess } from '@/mobile/nav'

type Stmt = AccountsData['wlaStatements'][number]

export default function Wla({ d }: { d: AccountsData }) {
  const toast = useToast()
  const [upOpen, setUpOpen] = useState(false)
  const [siteId, setSiteId] = useState(() => d.wlaSites[0]?.siteId ?? '')
  const site = d.wlaSites.find((x) => x.siteId === siteId) ?? d.wlaSites[0]
  const [period, setPeriod] = useState(lastMonth)
  const [pwd, setPwd] = useState<'yes' | 'no'>('no')
  const [password, setPassword] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sel, setSel] = useState<Stmt | null>(null)
  const [wd, setWd] = useState<Stmt | null>(null)
  const [reason, setReason] = useState('')
  const [wdBusy, setWdBusy] = useState(false)
  const [ask, setAsk] = useState(false)
  // RBAC: upload / withdraw = WLA statements · Upload (the server also takes Verify); legacy: always shown, as today
  const canUpload = useActionAccess()('ops.wla-statement', ['Upload', 'Verify'], true)
  const monthYear = periodLabel(period)
  const bad = d.wlaStatements.filter((w) => w.status === 'Returned' || w.status === 'Rejected')
  const rest = d.wlaStatements.filter((w) => !bad.includes(w))

  // Check the form, then ask before sending (an uploaded statement can only be withdrawn, not edited).
  const review = () => {
    if (!file) return setError('Choose the statement PDF first.')
    if (pwd === 'yes' && !password.trim()) return setError('Please enter the document password to upload a password-protected statement.')
    setError('')
    setAsk(true)
  }

  const upload = async () => {
    setAsk(false)
    if (pwd === 'yes' && !password.trim()) return setError('Please enter the document password to upload a password-protected statement.')
    const input = {
      siteId: site?.siteId ?? '',
      period,
      file: file ? { name: file.name, size: file.size } : null,
      passwordProtected: pwd === 'yes',
      password,
      readable: true,
      remarks: '',
    }
    setError('')
    if (apiEnabled) {
      setBusy(true)
      const r = await uploadWlaAsync(input, 'Mobile App', file)
      setBusy(false)
      if (r.error) return setError(r.error)
    } else {
      const r = uploadWla(input, 'Mobile App')
      if (r.error) return setError(r.error)
    }
    setFile(null)
    setPassword('')
    setUpOpen(false)
    toast.success('Statement uploaded', `WLA statement for ${monthYear} is waiting for CRM verification.`)
  }

  const withdraw = async () => {
    if (!wd) return
    setWdBusy(true)
    const e = await withdrawWlaAsync(wd.id, reason)
    setWdBusy(false)
    if (e) return toast.error('Could not withdraw', e)
    toast.success(`${wd.id} withdrawn`, 'You can upload a replacement now.')
    setWd(null)
    setSel(null)
    setReason('')
  }

  const row = (s: Stmt) => (
    <MRow
      key={s.id}
      icon={FileBarChart}
      tone={toneOfStatus(s.status) === 'rose' ? 'rose' : 'indigo'}
      title={s.month}
      subtitle={s.remarks || s.file}
      right={<MPill>{s.status}</MPill>}
      onClick={() => setSel(s)}
    />
  )

  return (
    <MScreen>
      {d.wlaSites.length === 0 ? (
        <MBanner tone="warning" title="No WLA account mapped">
          None of your ATMs has a WLA account yet, so there is nothing to upload. Call the help desk if this is wrong.
        </MBanner>
      ) : null}
      {bad.length ? (
        <MSection title="Returned to you">
          <MList>{bad.map(row)}</MList>
        </MSection>
      ) : null}
      <MSection title="Statement history">
        {rest.length ? (
          <MList>{rest.map(row)}</MList>
        ) : (
          <MCard>
            <MEmpty icon={FileBarChart} title="No statements uploaded yet" text="Upload last month’s WLA bank statement as a PDF." />
          </MCard>
        )}
      </MSection>

      {canUpload ? (
        <MActionBar>
          <MButton block icon={Upload} disabled={!d.wlaSites.length} onClick={() => (setError(''), setUpOpen(true))}>
            Upload statement
          </MButton>
        </MActionBar>
      ) : null}

      <MSheet
        open={upOpen}
        title="Upload WLA statement"
        subtitle="PDF only. Checked by the CRM team."
        onClose={() => !busy && setUpOpen(false)}
        footer={
          <MButton block icon={Upload} loading={busy} onClick={review}>
            Upload
          </MButton>
        }
      >
        {error ? <MBanner tone="error">{error}</MBanner> : null}
        <MField label="ATM ID" htmlFor="wla-atm">
          <MSelect id="wla-atm" value={site?.siteId ?? ''} onChange={(e) => (setSiteId(e.target.value), setError(''))}>
            {d.wlaSites.map((x) => (
              <option key={x.siteId} value={x.siteId}>
                {x.atmId}
              </option>
            ))}
          </MSelect>
        </MField>
        <MField label="Month" htmlFor="wla-month" hint={monthYear}>
          <MInput
            id="wla-month"
            type="month"
            value={period}
            max={new Date().toISOString().slice(0, 7)}
            onChange={(e) => (setPeriod(e.target.value), setError(''))}
          />
        </MField>
        <MField label="Statement (PDF)">
          <MFilePick
            file={file}
            onPick={(f) => (setFile(f), setError(''))}
            onClear={() => setFile(null)}
            accept=".pdf"
            hint="PDF only"
            label="Upload PDF"
          />
        </MField>
        <MField label="Is the PDF password protected?">
          <MSegment
            value={pwd}
            onChange={(v) => (setPwd(v), v === 'no' && setPassword(''))}
            options={[
              { value: 'no', label: 'No' },
              { value: 'yes', label: 'Yes' },
            ]}
          />
        </MField>
        {pwd === 'yes' ? (
          <MField label="Document password" required htmlFor="wla-pwd">
            <MPassword id="wla-pwd" value={password} onChange={setPassword} placeholder="PDF password (e.g. DOB / PAN)" />
          </MField>
        ) : null}
      </MSheet>
      <MConfirm
        open={ask}
        title="Upload this statement?"
        text={`${file?.name ?? ''} for ${site?.atmId ?? ''}, ${monthYear}. The CRM team will check it; you can withdraw it later but not edit it.`}
        confirmLabel="Upload"
        onConfirm={() => void upload()}
        onClose={() => setAsk(false)}
      />

      <MSheet
        open={!!sel && !wd}
        title={sel?.month ?? ''}
        subtitle={sel?.id}
        onClose={() => setSel(null)}
        footer={
          <>
            {sel?.canWithdraw && canUpload ? (
              <MButton variant="danger-soft" block icon={Undo2} onClick={() => setWd(sel)}>
                Withdraw
              </MButton>
            ) : null}
            <MButton
              block
              variant="secondary"
              icon={Download}
              onClick={() => sel && toast.info(sel.file, `${sel.id} — demo: no file server`)}
            >
              Download
            </MButton>
          </>
        }
      >
        {sel ? (
          <MFacts
            items={[
              { label: 'Status', value: <MPill>{sel.status}</MPill> },
              { label: 'ATM ID', value: sel.atmId },
              { label: 'File', value: sel.file },
              { label: 'Remarks', value: sel.remarks },
            ]}
          />
        ) : null}
      </MSheet>

      <MSheet
        open={!!wd}
        title={`Withdraw ${wd?.id ?? ''}?`}
        subtitle="You can upload a replacement afterwards."
        onClose={() => !wdBusy && setWd(null)}
        footer={
          <>
            <MButton variant="secondary" block disabled={wdBusy} onClick={() => setWd(null)}>
              Cancel
            </MButton>
            <MButton variant="danger" block loading={wdBusy} onClick={() => void withdraw()}>
              Withdraw
            </MButton>
          </>
        }
      >
        <MField label="Reason" htmlFor="wla-reason">
          <MTextarea
            id="wla-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why are you withdrawing this statement?"
          />
        </MField>
      </MSheet>
    </MScreen>
  )
}
