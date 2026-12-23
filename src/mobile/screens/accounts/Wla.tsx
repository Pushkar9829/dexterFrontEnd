// WLA statements: upload the monthly statement of any ATM (client 15.12.2026), see history, download, withdraw.
// Same calls as v1: API mode → uploadWlaAsync (POST /files + /wla-statements); demo → uploadWla. Withdraw → withdrawWlaAsync.
import { useState } from 'react'
import { Download, FileBarChart, Undo2, Upload } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { apiEnabled } from '@/lib/api'
import { logWlaAccessAsync, periodLabel, uploadWla, uploadWlaAsync, withdrawWlaAsync, WLA_MAX_MB } from '@/data/wlaStatements'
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
  MSelect,
  MSheet,
  MTextarea,
  toneOfStatus,
} from '@/mobile/ui'
import { lastMonth, MCheck, MPassword, type AccountsData } from './shared'
import { useActionAccess } from '@/mobile/nav'
import { fmtDateTime } from '@/mobile/data/mobileSession'

type Stmt = AccountsData['wlaStatements'][number]

export default function Wla({ d }: { d: AccountsData }) {
  const toast = useToast()
  const [upOpen, setUpOpen] = useState(false)
  const [siteId, setSiteId] = useState(() => d.wlaSites[0]?.siteId ?? '')
  const site = d.wlaSites.find((x) => x.siteId === siteId) ?? d.wlaSites[0]
  const [period, setPeriod] = useState(lastMonth)
  const [pwd, setPwd] = useState(false)
  const [readable, setReadable] = useState(false)
  const [remark, setRemark] = useState('')
  const [dlBusy, setDlBusy] = useState(false)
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
  // A Returned / Withdrawn statement of the same ATM and month is replaced: the new file becomes its next version.
  const replacing = d.wlaStatements.find(
    (w) => w.siteId === site?.siteId && w.period === period && (w.status === 'Returned' || w.status === 'Withdrawn'),
  )
  const again = (w: Stmt) => {
    setSiteId(w.siteId)
    setPeriod(w.period)
    setSel(null)
    setError('')
    setUpOpen(true)
  }
  const bad = d.wlaStatements.filter((w) => w.status === 'Returned' || w.status === 'Rejected')
  const rest = d.wlaStatements.filter((w) => !bad.includes(w))

  // Check the form, then ask before sending (an uploaded statement can only be withdrawn, not edited).
  const review = () => {
    if (!site || !period) return setError('Select the ATM ID and the month.')
    if (!file) return setError('Choose the statement PDF first.')
    if (!/\.pdf$/i.test(file.name)) return setError('The statement must be a PDF.')
    if (file.size > WLA_MAX_MB * 1024 * 1024) return setError(`The file is larger than ${WLA_MAX_MB} MB.`)
    if (!readable) return setError('Tick "I opened the file. It is readable and not blurred." before uploading.')
    if (pwd && !apiEnabled && !password.trim()) return setError('Enter the file password.')
    setError('')
    setAsk(true)
  }

  const upload = async () => {
    setAsk(false)
    const input = {
      siteId: site?.siteId ?? '',
      period,
      file: file ? { name: file.name, size: file.size } : null,
      passwordProtected: pwd,
      // Live: the server does not take or keep the password, so it is not asked for. This text only passes the shared
      // form check in uploadWlaAsync; it is never sent.
      password: apiEnabled ? 'not collected' : password,
      readable,
      remarks: remark,
      replacingId: replacing?.id,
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
    setPwd(false)
    setReadable(false)
    setRemark('')
    setUpOpen(false)
    toast.success('Statement uploaded', `WLA statement for ${monthYear} is waiting for CRM verification.`)
  }

  const download = async (w: Stmt) => {
    if (!apiEnabled) return toast.info(w.file, `${w.id} — demo: no file server`)
    setDlBusy(true)
    try {
      await logWlaAccessAsync(w.id, d.user?.name ?? 'Franchise', 'Download')
    } catch (e) {
      toast.error('Download failed', e instanceof Error ? e.message : undefined)
    } finally {
      setDlBusy(false)
    }
  }

  const withdraw = async () => {
    if (!wd) return
    if (reason.trim().length < 3) return toast.error('Reason needed', 'Write the reason for withdrawal (at least 3 characters).')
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
      subtitle={s.reason ? `Reason: ${s.reason}` : s.file}
      right={<MPill>{s.status}</MPill>}
      onClick={() => setSel(s)}
    />
  )

  return (
    <MScreen>
      {d.wlaSites.length === 0 ? (
        <MBanner tone="warning" title="No ATM yet">
          No ATM is mapped to your franchise yet, so there is nothing to upload. Call the help desk if this is wrong.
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
        {replacing ? (
          <MBanner tone="warning" title={`Replaces ${replacing.id} (${replacing.status.toLowerCase()})`}>
            {replacing.reason ? `Reason: ${replacing.reason}. ` : ''}The new file becomes version {replacing.version + 1}.
          </MBanner>
        ) : null}
        <MField label="ATM ID" required htmlFor="wla-atm">
          <MSelect id="wla-atm" value={site?.siteId ?? ''} onChange={(e) => (setSiteId(e.target.value), setError(''))}>
            {d.wlaSites.map((x) => (
              <option key={x.siteId} value={x.siteId}>
                {x.atmId}
              </option>
            ))}
          </MSelect>
        </MField>
        <MField label="Month" required htmlFor="wla-month" hint={monthYear}>
          <MInput
            id="wla-month"
            type="month"
            value={period}
            max={new Date().toISOString().slice(0, 7)}
            onChange={(e) => (setPeriod(e.target.value), setError(''))}
          />
        </MField>
        <MField label="WLA statement (PDF)" required>
          <MFilePick
            file={file}
            onPick={(f) => (setFile(f), setError(''))}
            onClear={() => setFile(null)}
            accept=".pdf"
            hint={`PDF only, up to ${WLA_MAX_MB} MB`}
            label="Upload PDF"
          />
        </MField>
        <MCheck checked={pwd} onChange={(v) => (setPwd(v), !v && setPassword(''))}>
          File is password protected
        </MCheck>
        {pwd && apiEnabled ? (
          <MBanner tone="warning" title="The password is not sent from the app">
            Keep it ready: the CRM team needs it to open this file. If you can, upload a copy without a password.
          </MBanner>
        ) : pwd ? (
          <MField label="File password" required htmlFor="wla-pwd">
            <MPassword id="wla-pwd" value={password} onChange={setPassword} placeholder="PDF password" />
          </MField>
        ) : null}
        <MCheck checked={readable} onChange={(v) => (setReadable(v), setError(''))}>
          I opened the file. It is readable and not blurred. <span className="text-rose-500">*</span>
        </MCheck>
        <MField label="Remark" htmlFor="wla-remark">
          <MTextarea id="wla-remark" rows={2} maxLength={500} value={remark} onChange={(e) => setRemark(e.target.value)} />
        </MField>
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
            <MButton block variant="secondary" icon={Download} loading={dlBusy} onClick={() => sel && void download(sel)}>
              Download
            </MButton>
            {canUpload && sel && ['Returned', 'Withdrawn', 'Rejected'].includes(sel.status) ? (
              <MButton block icon={Upload} onClick={() => again(sel)}>
                Upload again
              </MButton>
            ) : null}
          </>
        }
      >
        {sel ? (
          <MFacts
            items={[
              { label: 'Status', value: <MPill>{sel.status}</MPill> },
              { label: 'ATM ID', value: sel.atmId },
              { label: 'Period', value: sel.periodText },
              { label: 'WLA account', value: sel.account || 'Not mapped' },
              { label: 'File', value: sel.file },
              { label: 'Password protected', value: sel.passwordProtected ? 'Yes' : 'No' },
              { label: 'Uploaded on', value: fmtDateTime(sel.uploadedAt) },
              { label: 'Uploaded by', value: sel.uploadedBy },
              { label: 'Version', value: sel.version },
              { label: 'Reason', value: sel.reason },
              { label: 'Remark', value: sel.remark },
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
        <MField label="Reason for withdrawal" required htmlFor="wla-reason" hint="At least 3 characters">
          <MTextarea
            id="wla-reason"
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why are you withdrawing this statement?"
          />
        </MField>
      </MSheet>
    </MScreen>
  )
}
