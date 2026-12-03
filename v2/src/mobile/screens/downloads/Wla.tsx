// WLA statements: the franchise uploads its monthly statement (CRM verifies it), replaces a returned one, and
// downloads accepted ones. Same validation and calls as v1 (uploadWla / uploadWlaAsync, logWlaAccess*).
import { useMemo, useState } from 'react'
import { Download, FileText, UploadCloud } from 'lucide-react'
import { useSites } from '@/data/network'
import { WLA_MAX_MB, logWlaAccess, logWlaAccessAsync, periodLabel, uploadWla, uploadWlaAsync, useWlaStatements, wlaFrUser, type WlaStatement } from '@/data/wlaStatements'
import { apiEnabled } from '@/lib/api'
import { dt, useMobileFr } from '@/pages/operations/eod2/fmt'
import { useToast } from '~/ds/useToast'
import { MActionBar, MBanner, MButton, MCard, MConfirm, MEmpty, MField, MInput, MFilePick, MPill, MScreen, MSelect, type Tone } from '../../ui'

export const wlaTone = (s: string): Tone => (s === 'Accepted' || s === 'Processed' ? 'emerald' : s === 'Rejected' ? 'rose' : s === 'Returned' ? 'amber' : s === 'Replaced' || s === 'Withdrawn' ? 'slate' : 'sky')
const RANK: Record<string, number> = { Returned: 0, Rejected: 1, 'Pending Verification': 2 }

export function WlaList({ onUpload }: { onUpload: (replacingId?: string) => void }) {
  const toast = useToast()
  const frId = useMobileFr()
  const list = useWlaStatements()
  const mine = list.filter((x) => x.frId === frId).sort((a, b) => (RANK[a.status] ?? 3) - (RANK[b.status] ?? 3) || b.uploadedAt.localeCompare(a.uploadedAt))
  const download = (x: WlaStatement) => {
    if (apiEnabled) void logWlaAccessAsync(x.id, wlaFrUser(frId), 'Download')
    else logWlaAccess(x.id, wlaFrUser(frId), 'Download')
    toast.success('Downloaded', x.file.name)
  }
  return (
    <div className="space-y-3">
      <MButton block icon={UploadCloud} onClick={() => onUpload()}>
        Upload WLA statement
      </MButton>
      {!mine.length ? (
        <MCard>
          <MEmpty icon={FileText} title="No statements uploaded yet" text="Upload last month’s WLA bank statement for each ATM." />
        </MCard>
      ) : (
        mine.map((x) => (
          <MCard key={x.id} className="space-y-2 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-semibold text-slate-900">
                {periodLabel(x.period)} · {x.atmId}
              </span>
              <MPill tone={wlaTone(x.status)}>{x.status}</MPill>
            </div>
            <p className="flex items-center gap-1.5 text-[12px] text-slate-500">
              <FileText size={13} className="shrink-0" />
              <span className="truncate">
                {x.file.name} · v{x.version} · {x.bank} {x.wlaAccount}
              </span>
            </p>
            {x.reason ? <MBanner tone={x.status === 'Returned' ? 'warning' : 'error'}>Reason: {x.reason}</MBanner> : null}
            {x.verifiedBy ? (
              <p className="text-[11px] text-slate-400">
                {x.status} by {x.verifiedBy} · {dt(x.verifiedAt)}
              </p>
            ) : null}
            {x.status === 'Returned' ? (
              <MButton block size="md" variant="primary" icon={UploadCloud} onClick={() => onUpload(x.id)}>
                Upload replacement
              </MButton>
            ) : null}
            {x.status === 'Accepted' ? (
              <MButton block size="md" variant="secondary" icon={Download} onClick={() => download(x)}>
                Download
              </MButton>
            ) : null}
          </MCard>
        ))
      )}
    </div>
  )
}

export function WlaForm({ replacingId, onDone }: { replacingId?: string; onDone: () => void }) {
  const toast = useToast()
  const frId = useMobileFr()
  const list = useWlaStatements()
  const replacing = replacingId ? list.find((x) => x.id === replacingId) : undefined
  const { sites } = useSites()
  const mySites = useMemo(() => sites.filter((s) => s.frId === frId), [sites, frId])
  const [siteId, setSiteId] = useState(replacing?.siteId ?? mySites[0]?.siteId ?? '')
  const [period, setPeriod] = useState(replacing?.period ?? '')
  const [raw, setRaw] = useState<File | null>(null)
  const [pwd, setPwd] = useState(false)
  const [password, setPassword] = useState('')
  const [readable, setReadable] = useState(false)
  const [err, setErr] = useState('')
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)

  const submit = () => {
    setBusy(true)
    const input = { siteId: replacing?.siteId ?? siteId, period: replacing?.period ?? period, file: raw ? { name: raw.name, size: raw.size } : null, passwordProtected: pwd, password, readable, remarks: '', replacingId: replacing?.id }
    const finish = (r: { error?: string; rec?: WlaStatement }) => {
      setBusy(false)
      setAsk(false)
      if (r.error) return setErr(r.error)
      toast.success(`${r.rec?.id ?? 'Statement'} uploaded`, 'Sent to CRM for verification.')
      onDone()
    }
    if (apiEnabled) void uploadWlaAsync(input, 'Mobile App', raw).then(finish)
    else finish(uploadWla(input, 'Mobile App'))
  }

  return (
    <MScreen>
      <div className="px-0.5">
        <h2 className="text-[17px] font-bold text-slate-900">{replacing ? 'Replace returned statement' : 'Upload a WLA statement'}</h2>
        <p className="text-[13px] text-slate-500">{replacing ? `${replacing.id} · ${periodLabel(replacing.period)} · ${replacing.atmId}` : 'Your CRM checks it, usually within two working days.'}</p>
      </div>
      {replacing?.reason ? <MBanner tone="warning" title="Why it was returned">{replacing.reason}</MBanner> : null}
      <MCard className="space-y-4 p-4">
        <MField label="ATM / site" required htmlFor="wla-site">
          <MSelect id="wla-site" value={replacing?.siteId ?? siteId} onChange={(e) => setSiteId(e.target.value)} disabled={!!replacing}>
            {!mySites.length ? <option value="">No site mapped</option> : null}
            {mySites.map((s) => (
              <option key={s.siteId} value={s.siteId}>
                {s.atmId} · {s.siteId}
              </option>
            ))}
          </MSelect>
        </MField>
        <MField label="Statement month" required htmlFor="wla-month" hint="A completed month">
          <MInput id="wla-month" type="month" value={replacing?.period ?? period} onChange={(e) => setPeriod(e.target.value)} disabled={!!replacing} />
        </MField>
        <MField label="Statement file" required>
          <MFilePick file={raw} onPick={setRaw} onClear={() => setRaw(null)} accept=".pdf,.xlsx,.xls,.csv,.jpg,.jpeg,.png" hint={`PDF, Excel or image, up to ${WLA_MAX_MB} MB`} label="Choose the statement" />
        </MField>
        <label className="flex min-h-11 items-center gap-3 text-[14px] font-semibold text-slate-800">
          <input type="checkbox" checked={pwd} onChange={(e) => setPwd(e.target.checked)} className="h-5 w-5 rounded accent-[#1e3f95]" />
          The file has a password
        </label>
        {pwd ? (
          <MField label="File password" required htmlFor="wla-pwd" hint="So the CRM can open the file.">
            <MInput id="wla-pwd" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          </MField>
        ) : null}
        <label className="flex min-h-11 items-center gap-3 rounded-xl bg-slate-50 px-3 text-[14px] font-semibold text-slate-800">
          <input type="checkbox" checked={readable} onChange={(e) => setReadable(e.target.checked)} className="h-5 w-5 rounded accent-[#1e3f95]" />
          The statement is clear and readable
        </label>
      </MCard>
      {err ? <MBanner tone="error" title="Could not upload">{err}</MBanner> : null}
      <MActionBar>
        <MButton block icon={UploadCloud} disabled={!raw} onClick={() => (setErr(''), setAsk(true))}>
          {replacing ? 'Upload replacement' : 'Upload statement'}
        </MButton>
      </MActionBar>
      <MConfirm open={ask} busy={busy} title="Upload this statement?" text={`“${raw?.name}” goes to your CRM for verification.`} confirmLabel="Upload" onConfirm={submit} onClose={() => setAsk(false)} />
    </MScreen>
  )
}
