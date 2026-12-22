// EOD helpers: rights (same §17 table + backend matrix as the current app), the NCR / Perto "EOD done"
// dialog and the role-permission table.
import { useEffect, useMemo, useState } from 'react'
import { useRole } from '@/lib/rbac'
import { useSites } from '@/data/network'
import { actorName } from '@/data/workflow'
import { dispenserEodSites, eodFundingOf, ledgerOf, markDispenserEodAsync } from '@/data/eodStore'
import { ROLE_TABLE, opsMeLoader, personaOf, rightsFor, type OpsModule } from './access'
import { Alert, Button, Field, Input, Modal, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { MiniTable, onSelect, todayIso } from '../shared'

export function useEodRights(module: OpsModule = 'Routine EOD') {
  const role = useRole()
  opsMeLoader.use()
  return rightsFor(module, role)
}

/** §5.2: NCR and Perto dispensers have no docket or CRM request; only "EOD done" goes to the history ledger. */
export function NcrMarkModal({
  open,
  onClose,
  initialSiteId,
  initialDate,
}: {
  open: boolean
  onClose: () => void
  initialSiteId?: string
  initialDate?: string
}) {
  const toast = useToast()
  const { sites } = useSites()
  const options = useMemo(() => dispenserEodSites(sites), [sites])
  const [q, setQ] = useState('')
  const [siteId, setSiteId] = useState('')
  const [date, setDate] = useState(todayIso())
  const [remarks, setRemarks] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  // The modal stays mounted, so start each open fresh (no stale error, date or search from last time).
  useEffect(() => {
    if (!open) return
    setQ('')
    setDate(initialDate || todayIso())
    if (initialSiteId) setSiteId(initialSiteId)
    setErr('')
  }, [open, initialSiteId, initialDate])
  const pickSite = (v: string) => (setSiteId(v), setErr(''))
  const pickDate = (v: string) => (setDate(v), setErr(''))
  const site = options.find((s) => s.siteId === siteId)
  const shown = options.filter((s) => !q.trim() || `${s.atmId} ${s.siteId}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 60)
  const save = async () => {
    setBusy(true)
    const e = await markDispenserEodAsync(siteId, date, `${actorName()} (on behalf of franchise)`, remarks)
    setBusy(false)
    if (e) return setErr(e)
    toast.success(`EOD marked done for ${site?.atmId} on ${date}. Written to the ${site ? ledgerOf(eodFundingOf(site)!) : 'history'}.`)
    setSiteId('')
    setRemarks('')
    onClose()
  }
  return (
    <Modal
      open={open}
      size="lg"
      title="Mark EOD done (NCR / Perto)"
      description="Dispenser machines need no docket number or CRM request."
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} disabled={!siteId} onClick={() => void save()}>
            Mark EOD done
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Find the ATM" hint={`${options.length} NCR / Perto sites on CBR or cash loading funding`}>
          <Input value={q} onChange={onSelect(setQ)} placeholder="ATM ID or site ID" />
        </Field>
        <Field label="ATM" required>
          <Select value={siteId} onChange={onSelect(pickSite)}>
            <option value="">Select an ATM</option>
            {shown.map((s) => (
              <option key={s.siteId} value={s.siteId}>
                {s.atmId} · {s.siteId} · {s.machineType} · {eodFundingOf(s)}
              </option>
            ))}
          </Select>
        </Field>
        {site ? (
          <Alert tone="info">
            {site.machineType} machine on a {eodFundingOf(site)} site: the mark goes to the {ledgerOf(eodFundingOf(site)!)} only.
          </Alert>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="EOD date" required>
            <Input type="date" max={todayIso()} value={date} onChange={onSelect(pickDate)} />
          </Field>
          <Field label="Remarks">
            <Input value={remarks} onChange={onSelect(setRemarks)} placeholder="Optional" />
          </Field>
        </div>
        {err ? <Alert tone="error">{err}</Alert> : null}
      </div>
    </Modal>
  )
}

/** Spec §17 role table, with the signed-in persona marked. */
export function RolesModal({ open, modules, onClose }: { open: boolean; modules: OpsModule[]; onClose: () => void }) {
  const role = useRole()
  const me = personaOf(role)
  const cols = ['Franchise', 'CRM', 'Finance', 'Operations', 'Admin'] as const
  const head = (c: (typeof cols)[number]) =>
    `${c === 'CRM' ? 'CRM executive' : c === 'Admin' || c === 'Franchise' ? c : `${c} executive`}${me === c ? ' (you)' : ''}`
  return (
    <Modal
      open={open}
      size="2xl"
      title="Who can do what"
      description={`You are signed in as ${role}${me === 'None' ? ' (no EOD access)' : ''}.`}
      onClose={onClose}
      footer={
        <Button icon="check" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="overflow-hidden rounded-lg border border-line">
        <MiniTable
          heads={['Module', ...cols.map(head)]}
          rows={modules.map((m) => [
            <span key="m" className="font-medium">
              {m}
            </span>,
            ...cols.map((c) => ROLE_TABLE[m][c]),
          ])}
          empty=""
        />
      </div>
    </Modal>
  )
}
