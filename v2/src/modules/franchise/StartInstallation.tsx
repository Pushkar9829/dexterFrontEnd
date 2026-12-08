// Site installation in parallel with KYC (client, 07.12.2026): after the admin's "Verify & approve" (status KYC
// pending) a unit franchise application can start its site installation before KYC / final approval. Site ID and ATM
// ID are both required; the server creates the franchise (Pending Approval) and the site, which then shows in Site
// master, and opens the installation record (Projects › Site installation) in the same step — so the Project Executive,
// CRM Executive and target date are picked here too (same lists as "New site installation").
// API: POST /onboarding/applications/:id/start-installation { siteId, atmId, executive, crmExecutive, targetDate }.
import { useEffect, useState } from 'react'
import { post } from '@/lib/api'
import { useExecutives } from '@/data/siteInstallation'
import { isoDaysFromNow } from '@/pages/projects/format'
import { Button, Field, Input, Modal, Select } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { message } from './shared'

const SITE_RX = /^[A-Za-z0-9-]{4,40}$/
const ATM_RX = /^[A-Z0-9]{4,20}$/

type Started = { network?: { installation?: { installId?: string } } }
type Err = { siteId?: string; atmId?: string; executive?: string; crmExecutive?: string; targetDate?: string }

export function StartInstallation({ appId, initialSiteId, initialAtmId, initialExecutive, onClose, onStarted }: { appId: string; initialSiteId?: string; initialAtmId?: string; /** employee id (e.g. the sourcing employee) preselected as Project Executive when it holds the role */ initialExecutive?: string; onClose: () => void; onStarted: (siteId: string, installId?: string) => void }) {
  const toast = useToast()
  const [siteId, setSiteId] = useState(initialSiteId ?? '')
  const [atmId, setAtmId] = useState((initialAtmId ?? '').toUpperCase())
  const pes = useExecutives('Project Executive')
  const crms = useExecutives('CRM Executive')
  const [exec, setExec] = useState('')
  const [crm, setCrm] = useState('')
  const [target, setTarget] = useState(() => isoDaysFromNow(45))
  useEffect(() => {
    if (!exec && pes.items.length) setExec((pes.items.find((e) => e.employeeId === initialExecutive) ?? pes.items[0]!).employeeId)
  }, [pes.items, exec, initialExecutive])
  useEffect(() => {
    if (!crm && crms.items.length) setCrm(crms.items[0]!.employeeId)
  }, [crms.items, crm])
  const [err, setErr] = useState<Err>({})
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const e: Err = {}
    if (!SITE_RX.test(siteId.trim())) e.siteId = siteId.trim() ? 'Site ID: 4–40 letters, digits or hyphens' : 'Site ID is required'
    if (!ATM_RX.test(atmId.trim())) e.atmId = atmId.trim() ? 'ATM ID: 4–20 letters or digits' : 'ATM ID is required'
    if (!exec) e.executive = 'Select the Project Executive'
    if (!crm) e.crmExecutive = 'Select the CRM Executive'
    if (!/^\d{4}-\d{2}-\d{2}$/.test(target)) e.targetDate = 'Target date is required'
    setErr(e)
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      const res = await post<Started>(`/onboarding/applications/${encodeURIComponent(appId)}/start-installation`, { siteId: siteId.trim(), atmId: atmId.trim(), executive: exec, crmExecutive: crm, targetDate: target })
      const installId = res?.network?.installation?.installId
      toast.success(installId ? 'Site installation started' : 'Site created — waiting for LOI', installId ? `Site ${siteId.trim()} is now in Site master and installation ${installId} is open. KYC continues in parallel.` : `Site ${siteId.trim()} is now in Site master. The installation opens automatically once Legal verifies the signed LOI.`)
      onStarted(siteId.trim(), installId)
    } catch (x) {
      toast.error('Could not start the installation', message(x))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Start site installation"
      description="Runs in parallel with KYC. The site is created now and shows in Site master and the franchise is added with status Pending Approval. The installation record (Projects › Site installation) opens with the staff picked here as soon as the signed LOI is uploaded and verified in Legal — straight away if it already is. Final approval of the application does not create them again."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="building" onClick={save} loading={busy}>
            Start installation
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Site ID" required error={err.siteId} htmlFor="si-site">
          <Input id="si-site" value={siteId} invalid={!!err.siteId} placeholder="e.g. SIT-00482" onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSiteId(e.target.value)} />
        </Field>
        <Field label="ATM ID" required error={err.atmId} htmlFor="si-atm">
          <Input id="si-atm" value={atmId} invalid={!!err.atmId} placeholder="e.g. DXUP0482" onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAtmId(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20))} />
        </Field>
        <Field label="Project Executive" required error={err.executive} htmlFor="si-pe">
          <Select id="si-pe" value={exec} invalid={!!err.executive} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setExec(e.target.value)} disabled={pes.loading}>
            {pes.items.length ? null : <option value="">{pes.loading ? 'Loading employees…' : 'No employee has the Project Executive role'}</option>}
            {pes.items.map((x) => <option key={x.employeeId} value={x.employeeId}>{x.name} · {x.employeeId}</option>)}
          </Select>
        </Field>
        <Field label="CRM Executive (verification)" required error={err.crmExecutive} htmlFor="si-crm">
          <Select id="si-crm" value={crm} invalid={!!err.crmExecutive} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setCrm(e.target.value)} disabled={crms.loading}>
            {crms.items.length ? null : <option value="">{crms.loading ? 'Loading employees…' : 'No employee has the CRM Executive role'}</option>}
            {crms.items.map((x) => <option key={x.employeeId} value={x.employeeId}>{x.name} · {x.employeeId}</option>)}
          </Select>
        </Field>
        <Field label="Target completion date" required error={err.targetDate} htmlFor="si-target">
          <Input id="si-target" type="date" value={target} invalid={!!err.targetDate} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTarget(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}
