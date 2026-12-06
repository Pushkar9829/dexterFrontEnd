// Site installation in parallel with KYC (client, 07.12.2026): after the admin's "Verify & approve" (status KYC
// pending) a unit franchise application can start its site installation before KYC / final approval. Site ID and ATM
// ID are both required; the server creates the franchise (Pending Approval) and the site, which then shows in Site
// master. API: POST /onboarding/applications/:id/start-installation { siteId, atmId }.
import { useState } from 'react'
import { post } from '@/lib/api'
import { Button, Field, Input, Modal } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { message } from './shared'

const SITE_RX = /^[A-Za-z0-9-]{4,40}$/
const ATM_RX = /^[A-Z0-9]{4,20}$/

export function StartInstallation({ appId, initialSiteId, initialAtmId, onClose, onStarted }: { appId: string; initialSiteId?: string; initialAtmId?: string; onClose: () => void; onStarted: (siteId: string) => void }) {
  const toast = useToast()
  const [siteId, setSiteId] = useState(initialSiteId ?? '')
  const [atmId, setAtmId] = useState((initialAtmId ?? '').toUpperCase())
  const [err, setErr] = useState<{ siteId?: string; atmId?: string }>({})
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const e: typeof err = {}
    if (!SITE_RX.test(siteId.trim())) e.siteId = siteId.trim() ? 'Site ID: 4–40 letters, digits or hyphens' : 'Site ID is required'
    if (!ATM_RX.test(atmId.trim())) e.atmId = atmId.trim() ? 'ATM ID: 4–20 letters or digits' : 'ATM ID is required'
    setErr(e)
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      await post(`/onboarding/applications/${encodeURIComponent(appId)}/start-installation`, { siteId: siteId.trim(), atmId: atmId.trim() })
      toast.success('Site installation started', `Site ${siteId.trim()} is now in Site master. KYC continues in parallel.`)
      onStarted(siteId.trim())
    } catch (x) {
      toast.error('Could not start the installation', message(x))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Start site installation"
      description="Runs in parallel with KYC. The site is created now and shows in Site master; the franchise is added with status Pending Approval. Final approval of the application does not create them again."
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
      </div>
    </Modal>
  )
}
