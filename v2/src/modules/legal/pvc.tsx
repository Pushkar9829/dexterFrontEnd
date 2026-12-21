// Person-level PVC compliance (v2): types, API, status tones, the PVC page switch and the certificate form.
// Backend: /legal/pvc-compliance/* (staff, Legal rights) and /my/pvc (self-service for every signed-in user).
import { useEffect, useState } from 'react'
import { get, post } from '@/lib/api'
import { accessCan, useAccess } from '@/lib/access'
import { useRole, type Role } from '@/lib/rbac'
import { Alert, Badge, Button, Field, Input, Modal } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'
import type { SwitchItem } from '~/shell/PageSwitch'
import { FilePicker, enc, errText, fileProblem, istDay, uploadLegal, type LegalEvent } from './shared'

export const PVC_API = '/legal/pvc-compliance'

/** One PVC box in the sidebar (Legal & Compliance › Police verification): these pages share it via the page switch. */
export const PVC_PAGES: SwitchItem[] = [
  { to: '/legal/pvc/compliance', label: 'Compliance dashboard' },
  { to: '/legal/pvc/persons', label: 'Person register' },
  { to: '/legal/pvc', label: 'Site register' },
  { to: '/legal/pvc/reminders', label: 'Reminders' },
  { to: '/legal/pvc/overrides', label: 'Overrides' },
  { to: '/legal/pvc/policy', label: 'Policy' },
]

// client 13.12.2026: police verification type
export const PERSON_TYPES = ['FR', 'MF', 'SMF', 'Employee', 'Vendor'] as const
export const PERSON_TYPE_LABEL: Record<string, string> = { FR: 'FR (Franchisee)', MF: 'MF (Master Franchisee)', SMF: 'SMF (Super Master Franchisee)', Employee: 'Employee', Vendor: 'Vendor' }
export const MODIFICATION_REASONS = ['WRONG_DOCUMENT', 'WRONG_PERSON', 'UNCLEAR_DOCUMENT', 'INCORRECT_DETAILS', 'INVALID_CERTIFICATE', 'EXPIRED_CERTIFICATE', 'VERIFICATION_ISSUE', 'OTHER'] as const
export const reasonLabel = (code: string) => code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ')

export type Stamp = { userId: string; name: string; role: string; at: string }
export type Compliance = {
  personId: string | null
  required: boolean
  pvcMandatory: boolean
  compliant: boolean
  complianceStatus: 'COMPLIANT' | 'WARNING' | 'NON_COMPLIANT' | 'NOT_REQUIRED' | 'EXITED' | 'WAIVED'
  status: string
  reason: string | null
  message: string
  daysRemaining: number | null
  expiryDate: string | null
  currentPvcId: string | null
  pendingPvcId: string | null
  actionRequired: string | null
  level: 'None' | 'Warning' | 'Restricted' | 'Hard block'
  restricted: boolean
  override: { overrideId: string; kind: string; endDate: string; reason: string } | null
}
export type Cert = {
  certId: string
  personId: string
  versionNo: number
  isCurrent: boolean
  certificateNumber: string
  issuingAuthority: string
  policeStation: string
  issueDate: string
  expiryDate: string
  fileId?: string
  fileName: string
  fileSizeKb?: number
  status: string
  displayStatus: string
  daysRemaining: number | null
  verificationStatus: string
  approvalStatus: string
  locked: boolean
  source: string
  submitted?: Stamp
  verificationStarted?: Stamp
  verified?: Stamp
  approved?: Stamp
  rejectionReason?: string
  modificationCode?: string
  modificationReason?: string
  modificationRequested?: Stamp
  replaces?: string
  supersededBy?: string
  remark?: string
  createdAt?: string
}
export type Person = {
  personId: string
  personType: string
  name: string
  mobile?: string
  email?: string
  employeeId?: string
  userId?: string
  frId?: string
  masterFrId?: string
  franchiseName?: string
  managerEmployeeId?: string
  status: 'Active' | 'Exited'
  pvcMandatory: boolean
  reuploadAllowed: boolean
  exitedAt?: string
  exitReason?: string
  joinedAt?: string
}
export type PersonRow = Person & { compliance: Compliance; current: Cert | null; pending: Cert | null; lastNotification: { type: string; sentAt?: string; status: string } | null; ackPending: number }
export type Override = { overrideId: string; personId: string; kind: 'Override' | 'Waiver'; reason: string; remarks?: string; startDate: string; endDate: string; approvedBy: Stamp; status: string; revoked?: Stamp & { reason: string }; createdAt: string; person?: { name: string; personType: string; franchiseName?: string } | null }
export type Reminder = {
  notificationId: string
  personId: string
  certId?: string
  type: string
  priority: string
  daysRemaining?: number
  text: string
  recipients: { userId?: string; email?: string; name?: string }[]
  scheduledAt: string
  sentAt?: string
  deliveredAt?: string
  viewedAt?: string
  acknowledgedAt?: string
  acknowledgedBy?: string
  acknowledgedNote?: string
  status: string
  escalationLevel: number
  escalations: { level: number; at: string; to: string[] }[]
  person?: { name: string; personType: string; franchiseName?: string } | null
}
export type PersonDetail = Person & { compliance: Compliance; certificates: Cert[]; overrides: Override[]; notifications: Reminder[]; events: LegalEvent[]; sitePvc: { pvcId: string; siteId: string; atmId: string; status: string; expiryDate: string }[] }
export type Policy = {
  name: string
  active: boolean
  mandatory: boolean
  applicablePersonTypes: string[]
  reminders: { d30: boolean; d15: boolean; d7: boolean; daily: boolean; afterExpiry: boolean; notSubmitted: boolean }
  expiringSoonDays: number
  escalationEnabled: boolean
  escalateAfterDays: number
  acknowledgementRequired: boolean
  reuploadAfterApprovalRestricted: boolean
  overrideAllowed: boolean
  maxOverrideDays: number
  waiverCountsAsCompliant: boolean
  blockingEnabled: boolean
  levels: Record<'notSubmitted' | 'pendingVerification' | 'rejected' | 'modificationRequired' | 'expired' | 'expiringSoon', string>
  restrictedOperations: string[]
  verifierRoles: Role[]
  approverRoles: Role[]
  overrideRoles: Role[]
  complianceEmployeeIds: string[]
  updatedBy?: string
  updatedAt?: string
}

export const COMPLIANCE_LABEL: Record<string, string> = { COMPLIANT: 'Compliant', WARNING: 'Compliant (expiring)', NON_COMPLIANT: 'Non-compliant', NOT_REQUIRED: 'Not required', EXITED: 'Person exited', WAIVED: 'Waived' }
const COMPLIANCE_TONE: Record<string, string> = { COMPLIANT: 'success', WARNING: 'warning', NON_COMPLIANT: 'danger', NOT_REQUIRED: 'neutral', EXITED: 'neutral', WAIVED: 'violet' }
const CERT_TONE: Record<string, string> = {
  Active: 'success', Approved: 'success', 'Expiring soon': 'warning', 'Renewal required': 'warning', Expired: 'danger', Draft: 'neutral', Submitted: 'info', 'Under verification': 'info', Verified: 'teal',
  'Verified (pending approval)': 'teal', Rejected: 'danger', 'Modification required': 'warning', Superseded: 'neutral', 'Not submitted': 'danger', 'Person exited': 'neutral', Waived: 'violet', 'Not required': 'neutral',
  Delivered: 'info', Viewed: 'sky', Acknowledged: 'success', Pending: 'warning', Sent: 'info', Cancelled: 'neutral', Scheduled: 'info', Revoked: 'neutral',
}
export function ComplianceBadge({ c }: { c: Pick<Compliance, 'complianceStatus'> }) {
  return (
    <Badge tone={COMPLIANCE_TONE[c.complianceStatus] ?? 'neutral'} dot>
      {COMPLIANCE_LABEL[c.complianceStatus] ?? c.complianceStatus}
    </Badge>
  )
}
/** PVC status words are already in sentence case (acronyms kept). */
export function PvcPill({ status }: { status: string }) {
  return (
    <Badge tone={CERT_TONE[status] ?? 'neutral'} dot>
      {status}
    </Badge>
  )
}
export const daysLabel = (d: number | null | undefined) => (d === null || d === undefined ? '—' : d < 0 ? `${-d} day${d === -1 ? '' : 's'} ago` : d === 0 ? 'today' : `${d} day${d === 1 ? '' : 's'}`)
export const LEVEL_TONE: Record<string, string> = { None: 'neutral', Warning: 'warning', Restricted: 'danger', 'Hard block': 'danger' }
export const REASON_TEXT: Record<string, string> = {
  PVC_NOT_SUBMITTED: 'Not submitted', PVC_PENDING_VERIFICATION: 'Waiting for verification', PVC_PENDING_APPROVAL: 'Waiting for approval', PVC_NOT_YET_VALID: 'Not yet valid', PVC_REJECTED: 'Rejected',
  PVC_MODIFICATION_REQUIRED: 'Modification required', PVC_EXPIRED: 'Expired', PVC_EXPIRING_SOON: 'Expiring soon', PERSON_INACTIVE: 'Person exited',
}
export const NOTE_TYPE: Record<string, string> = { '30_DAY': '30-day reminder', '15_DAY': '15-day reminder', '7_DAY': '7-day alert', DAILY: 'Daily alert', EXPIRY_DAY: 'Expiry day', EXPIRED_DAILY: 'Expired (daily)', NOT_SUBMITTED: 'PVC pending', MANUAL: 'Manual reminder' }

/** The PVC policy (who verifies / approves / overrides) — loaded once per page. */
export function usePvcPolicy() {
  return useApi(() => get<Policy>(`${PVC_API}/policy`), [])
}
/**
 * Which PVC steps the signed-in role may take under the policy (the server re-checks everything). With the new access
 * engine the approval chain legal.pvc.policy answers (Verify / Approve / Override; modify = Verify or Approve).
 */
export function usePvcRoles(policy: Policy | null) {
  const role = useRole()
  const { canChain } = useAccess()
  const C = 'legal.pvc.policy'
  return {
    role,
    verify: canChain(C, 'Verify', () => !!policy?.verifierRoles.includes(role)),
    approve: canChain(C, 'Approve', () => !!policy?.approverRoles.includes(role)),
    override: canChain(C, 'Override', () => !!policy?.overrideRoles.includes(role)) && !!policy?.overrideAllowed,
    modify: canChain(C, ['Verify', 'Approve'], () => !!policy && (policy.verifierRoles.includes(role) || policy.approverRoles.includes(role))),
    admin: accessCan('legal.pvc-policy', 'Edit', role === 'Super Admin' || role === 'Admin', role),
  }
}

export type CertFields = { certificateNumber: string; issuingAuthority: string; policeStation: string; issueDate: string; expiryDate: string }
const EMPTY: CertFields = { certificateNumber: '', issuingAuthority: '', policeStation: '', issueDate: '', expiryDate: '' }

/**
 * Upload a PVC certificate (number, authority, police station, dates, file). `send` posts it; used by the staff
 * person record (on behalf) and by My PVC (self-service).
 */
export function CertUploadDialog({ open, title, description, onClose, send, onDone, allowDraft = false }: { open: boolean; title: string; description?: string; onClose: () => void; send: (body: Record<string, unknown>) => Promise<unknown>; onDone: () => void; allowDraft?: boolean }) {
  const toast = useToast()
  const [f, setF] = useState<CertFields>(EMPTY)
  const [files, setFiles] = useState<File[]>([])
  const [errs, setErrs] = useState<Partial<Record<keyof CertFields | 'file', string>>>({})
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setF(EMPTY)
    setFiles([])
    setErrs({})
    setErr(null)
  }, [open])
  const set = (k: keyof CertFields) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }))
  const submit = async (draft: boolean) => {
    const today = istDay()
    const e: typeof errs = {}
    if (!draft) {
      if (!f.certificateNumber.trim()) e.certificateNumber = 'Enter the certificate number'
      if (!f.issueDate) e.issueDate = 'Enter the issue date'
      if (!f.expiryDate) e.expiryDate = 'Enter the expiry date'
      if (!files[0]) e.file = 'Attach the certificate'
    }
    if (f.issueDate && f.issueDate > today) e.issueDate = 'Issue date cannot be in the future'
    if (f.issueDate && f.expiryDate && f.expiryDate < f.issueDate) e.expiryDate = 'Expiry cannot be before the issue date'
    if (!draft && f.expiryDate && f.expiryDate < today) e.expiryDate = 'This certificate has already expired'
    if (files[0]) {
      const p = fileProblem(files[0])
      if (p) e.file = p
    }
    setErrs(e)
    if (Object.keys(e).length) return
    setBusy(true)
    setErr(null)
    try {
      const ref = files[0] ? await uploadLegal(files[0], { entity: 'LegalPvc' }) : null
      await send({ ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || undefined])), fileId: ref?.fileId, fileName: ref?.name, fileSizeKb: ref?.sizeKb, ...(allowDraft ? { submit: !draft } : {}) })
      toast.success(draft ? 'Draft saved' : 'PVC submitted', draft ? undefined : 'It goes to the verifier, then to final approval.')
      onDone()
    } catch (x) {
      setErr(errText(x))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      size="lg"
      title={title}
      description={description}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {allowDraft ? (
            <Button variant="brand-outline" icon="file" onClick={() => submit(true)} disabled={busy}>
              Save draft
            </Button>
          ) : null}
          <Button icon="send" loading={busy} onClick={() => submit(false)}>
            Submit for verification
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {err ? <Alert className="sm:col-span-2">{err}</Alert> : null}
        <Field label="Certificate number" required htmlFor="pvc-no" error={errs.certificateNumber}>
          <Input id="pvc-no" value={f.certificateNumber} onChange={set('certificateNumber')} maxLength={100} invalid={!!errs.certificateNumber} />
        </Field>
        <Field label="Issuing authority" htmlFor="pvc-auth" hint="For example the SSP / Commissioner office">
          <Input id="pvc-auth" value={f.issuingAuthority} onChange={set('issuingAuthority')} maxLength={200} />
        </Field>
        <Field label="Police station" htmlFor="pvc-ps">
          <Input id="pvc-ps" value={f.policeStation} onChange={set('policeStation')} maxLength={200} />
        </Field>
        <span className="hidden sm:block" />
        <Field label="Issue date" required htmlFor="pvc-iss" error={errs.issueDate}>
          <Input id="pvc-iss" type="date" value={f.issueDate} max={istDay()} onChange={set('issueDate')} invalid={!!errs.issueDate} />
        </Field>
        <Field label="Expiry date" required htmlFor="pvc-exp" error={errs.expiryDate} hint="As printed on the certificate (no fixed one-year rule)">
          <Input id="pvc-exp" type="date" value={f.expiryDate} min={f.issueDate || undefined} onChange={set('expiryDate')} invalid={!!errs.expiryDate} />
        </Field>
        <div className="sm:col-span-2">
          <FilePicker id="pvc-file" files={files} onFiles={setFiles} required label="Certificate (PDF, JPG or PNG)" error={errs.file} />
        </div>
      </div>
    </Modal>
  )
}

/** Acknowledge a reminder from self-service (My PVC). */
export const ackMine = (notificationId: string) => post<Reminder>(`/my/pvc/notifications/${enc(notificationId)}/acknowledge`, {})
