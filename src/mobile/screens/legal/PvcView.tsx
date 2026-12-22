// Police Verification Certificate: latest record, validity, file on record, renewal upload, status per ATM.
// With the API on, the screen shows the person-level PVC compliance (GET /my/pvc) and uploads through POST /my/pvc/upload
// (own PVC, or a franchise staff member's); the Legal team then verifies and management approves on the web.
import { useState } from 'react'
import { Check, Eye, ShieldCheck, UploadCloud, UserPlus } from 'lucide-react'
import { addPvcRecord, updatePvcRecord } from '@/data/legalPvc'
import { apiEnabled, get, post, uploadFile } from '@/lib/api'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import type { Cert, Compliance, Reminder } from '@/modules/legal/pvc'
import {
  MBanner,
  MButton,
  MCard,
  MConfirm,
  MEmpty,
  MFacts,
  MField,
  MFilePick,
  MHero,
  MInput,
  MList,
  MPill,
  MRow,
  MScreen,
  MSection,
  MSheet,
  MSkeleton,
  type Tone,
} from '@/mobile/ui'
import { DocCard, SiteTracks } from './DocView'
import type { LegalData } from './useLegalData'

export default function PvcView({ data }: { data: LegalData }) {
  return apiEnabled ? <ApiPvcView data={data} /> : <LocalPvcView data={data} />
}

function LocalPvcView({ data }: { data: LegalData }) {
  const toast = useToast()
  const rec = data.pvcRec
  const [file, setFile] = useState<File | null>(null)
  const [issue, setIssue] = useState('')
  const [expiry, setExpiry] = useState('')
  const [ask, setAsk] = useState(false)
  const originals = data.legalDocs.filter((d) => d.kind === 'PVC')
  const tone = !rec ? 'slate' : rec.status === 'Active' ? 'emerald' : 'amber'

  const send = () => {
    if (!file) return
    const site = data.sites.find((x) => x.siteId === rec?.siteId) ?? data.sites[0]
    setAsk(false)
    if (!site) return toast.error('No site is mapped to your franchise yet.')
    const sizeKb = Math.max(1, Math.round(file.size / 1024))
    if (rec)
      updatePvcRecord(rec.id, {
        fileName: file.name,
        fileSizeKb: sizeKb,
        pvcDate: issue,
        expiryDate: expiry,
        status: 'Pending',
        remark: 'Renewal uploaded from the franchise app',
      })
    else
      addPvcRecord({
        siteId: site.siteId,
        siteLoi: `LOI-${site.siteId.replace(/^SITE-/, '')}`,
        atmId: site.atmId,
        franchiseName: data.franchise?.name ?? data.frId,
        mobileNumber: data.user?.phone ?? '',
        model: site.machineType,
        email: data.user?.email ?? '',
        pvcDate: issue,
        expiryDate: expiry,
        status: 'Pending',
        fileName: file.name,
        fileSizeKb: sizeKb,
        remark: 'Uploaded from the franchise app',
      })
    toast.success('PVC sent', `“${file.name}” went to the Legal team for verification.`)
    setFile(null)
    setIssue('')
    setExpiry('')
  }

  return (
    <MScreen>
      <MHero
        tone={tone}
        icon={ShieldCheck}
        eyebrow="Police verification (PVC)"
        title={rec ? rec.status : 'No PVC on record'}
        subtitle={rec?.remark || (rec ? `ATM ${rec.atmId}` : 'Upload your police verification certificate.')}
      />

      {rec ? (
        <MCard className="space-y-4 p-4">
          <MFacts
            items={[
              { label: 'Issue date', value: rec.pvcDate || '—' },
              { label: 'Valid till', value: rec.expiryDate || '—' },
              { label: 'ATM', value: rec.atmId },
              { label: 'Site', value: rec.siteId },
              { label: 'File on record', value: rec.fileName ? `${rec.fileName}${rec.fileSizeKb ? ` · ${rec.fileSizeKb} KB` : ''}` : '—' },
            ]}
          />
          <MButton
            block
            variant="secondary"
            icon={Eye}
            onClick={() =>
              rec.fileName
                ? toast.info(rec.fileName, `${rec.fileSizeKb ?? 0} KB (demo: no file server)`)
                : toast.info('No PVC certificate on file yet.')
            }
          >
            View certificate
          </MButton>
        </MCard>
      ) : null}

      <MSection title={rec ? 'Renew your PVC' : 'Upload your PVC'}>
        {/* UAT 04.12.2026: the franchisee uploads the yearly PVC with its issue and expiry dates; Legal verifies it. */}
        <MCard className="space-y-3 p-4">
          <p className="text-[13px] text-slate-600">
            Upload the new annual police verification certificate with its issue and expiry dates. The Legal team checks it and you get an
            alert when it is approved.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <MField label="Issue date" required htmlFor="l-pvc-issue">
              <MInput id="l-pvc-issue" type="date" value={issue} onChange={(e) => setIssue(e.target.value)} />
            </MField>
            <MField label="Expiry date" required htmlFor="l-pvc-exp">
              <MInput id="l-pvc-exp" type="date" min={issue || undefined} value={expiry} onChange={(e) => setExpiry(e.target.value)} />
            </MField>
          </div>
          <MFilePick
            file={file}
            onPick={setFile}
            onClear={() => setFile(null)}
            accept="application/pdf,image/*"
            hint="PDF or photo of the certificate"
            label="Choose the PVC certificate"
          />
          <MButton block icon={UploadCloud} disabled={!file || !issue || !expiry || expiry <= issue} onClick={() => setAsk(true)}>
            Upload new PVC
          </MButton>
        </MCard>
      </MSection>

      {data.pvcRecords.length > 1 ? (
        <MSection title="All PVC records">
          <MList>
            {data.pvcRecords.map((r) => (
              <MRow
                key={r.id}
                title={`${r.atmId} · ${r.id}`}
                subtitle={`${r.pvcDate || '—'} to ${r.expiryDate || '—'}`}
                right={<MPill>{r.status}</MPill>}
              />
            ))}
          </MList>
        </MSection>
      ) : null}

      {originals.length ? (
        <MSection title="PVC from the Legal team">
          <div className="space-y-3">
            {originals.map((d) => (
              <DocCard key={d.id} d={d} data={data} />
            ))}
          </div>
        </MSection>
      ) : null}

      <SiteTracks data={data} kind="PVC" />
      <MConfirm
        open={ask}
        title="Send this PVC?"
        text={`“${file?.name}” goes to the Legal team for verification.`}
        confirmLabel="Send"
        onConfirm={send}
        onClose={() => setAsk(false)}
      />
    </MScreen>
  )
}

type MyPerson = {
  personId: string
  name: string
  personType: string
  status: string
  reuploadAllowed: boolean
  compliance: Compliance
  certificates?: Cert[]
}
type Mine = {
  policy: { mandatory: boolean; expiringSoonDays: number; acknowledgementRequired: boolean; applicable: boolean }
  person: MyPerson | null
  team: MyPerson[]
  notifications: Reminder[]
}
const IN_FLIGHT = ['Draft', 'Submitted', 'Under verification', 'Verified']
const days = (n: number | null) =>
  n === null ? '—' : n < 0 ? `expired ${-n} day${n === -1 ? '' : 's'} ago` : `${n} day${n === 1 ? '' : 's'} left`
const toneOf = (c: Compliance): Tone =>
  !c.required ? 'slate' : c.compliant ? (c.status === 'Expiring soon' ? 'amber' : 'emerald') : 'rose'

/** One person's PVC state and whether a new certificate can be sent now (same rules the server applies). */
function uploadState(p: MyPerson, soonDays: number) {
  const certs = p.certificates ?? []
  const current = certs.find((x) => x.certId === p.compliance.currentPvcId) ?? null
  const inFlight = certs.some((x) => IN_FLIGHT.includes(x.status))
  const locked = !!current && current.status === 'Approved' && !p.reuploadAllowed && (current.daysRemaining ?? 0) > soonDays
  return { current, inFlight, locked, canUpload: !inFlight && !locked && p.status !== 'Exited' }
}

function ApiPvcView({ data }: { data: LegalData }) {
  const toast = useToast()
  const res = useApi(() => get<Mine>('/my/pvc'), [])
  const [target, setTarget] = useState<{ personId?: string; name: string } | null>(null)
  const [adding, setAdding] = useState(false)
  if (res.error && !res.data)
    return (
      <MScreen>
        <MBanner tone="error" title="Could not load your PVC">
          {res.error}
        </MBanner>
      </MScreen>
    )
  if (!res.data)
    return (
      <MScreen>
        <MSkeleton />
      </MScreen>
    )
  const { person, team, notifications, policy } = res.data
  const c = person?.compliance
  const me = person ? uploadState(person, policy.expiringSoonDays) : null
  const open = notifications.filter((n) => !['Acknowledged', 'Cancelled'].includes(n.status))
  const ack = async (n: Reminder) => {
    try {
      await post(`/my/pvc/notifications/${encodeURIComponent(n.notificationId)}/acknowledge`, {})
      toast.success('Reminder acknowledged')
      res.reload()
    } catch (e) {
      toast.error('Could not acknowledge', e instanceof Error ? e.message : String(e))
    }
  }
  return (
    <MScreen>
      <MHero
        tone={c ? toneOf(c) : 'slate'}
        icon={ShieldCheck}
        eyebrow="Police verification (PVC)"
        title={c ? c.status : 'No PVC on record'}
        subtitle={
          c
            ? c.required
              ? c.compliant
                ? 'PVC compliant'
                : c.message
              : 'PVC not mandatory for you'
            : policy.mandatory
              ? 'A PVC is mandatory. Upload it below.'
              : 'Upload your police verification certificate.'
        }
      />
      {c && c.required && !c.compliant ? (
        <MBanner tone="error" title={c.reason === 'PVC_EXPIRED' ? 'Your PVC has expired' : 'PVC compliance required'}>
          {c.restricted ? 'Some work is blocked until a valid PVC is approved.' : c.message}
        </MBanner>
      ) : null}
      {c && c.daysRemaining !== null && c.daysRemaining >= 0 && c.daysRemaining <= 7 ? (
        <MBanner tone="warning" title={`Your PVC expires in ${c.daysRemaining} day${c.daysRemaining === 1 ? '' : 's'}`}>
          Renewal is mandatory. Please upload your new PVC.
        </MBanner>
      ) : null}

      {person && c ? (
        <MCard className="space-y-4 p-4">
          <MFacts
            items={[
              { label: 'Requirement', value: c.required ? 'Mandatory' : 'Not mandatory' },
              { label: 'Status', value: c.status },
              { label: 'Certificate', value: me?.current?.certificateNumber || '—' },
              { label: 'Valid till', value: c.expiryDate || '—' },
              { label: 'Days', value: days(c.daysRemaining) },
              { label: 'Verified', value: me?.current ? me.current.verificationStatus : '—' },
              { label: 'Approved', value: me?.current ? me.current.approvalStatus : '—' },
              { label: 'Locked', value: me?.current?.locked ? 'Yes' : 'No' },
            ]}
          />
          {me?.current?.fileName ? (
            <MButton
              block
              variant="secondary"
              icon={Eye}
              onClick={() => toast.info(me.current!.fileName!, 'Open the certificate from the web portal or ask the Legal team.')}
            >
              Certificate on file
            </MButton>
          ) : null}
        </MCard>
      ) : null}

      <MSection title={me?.current ? 'Renew your PVC' : 'Upload your PVC'}>
        {me?.inFlight ? (
          <MBanner tone="info" title="With the Legal team">
            Your new PVC is waiting for verification and approval.
          </MBanner>
        ) : me?.locked ? (
          <MBanner tone="info" title="Approved and locked">
            You can upload the renewal from {policy.expiringSoonDays} days before expiry.
          </MBanner>
        ) : person?.status === 'Exited' ? (
          <MBanner tone="info">PVC monitoring has stopped for you.</MBanner>
        ) : (
          <MCard className="space-y-3 p-4">
            <p className="text-[13px] text-slate-600">
              Upload your police verification certificate. The Legal team verifies it and management approves it.
            </p>
            <MButton block icon={UploadCloud} onClick={() => setTarget({ name: person?.name ?? 'Your PVC' })}>
              {me?.current ? 'Upload new PVC' : 'Upload PVC'}
            </MButton>
          </MCard>
        )}
      </MSection>

      {data.isFranchisee ? (
        <MSection
          title="Staff PVC"
          action={
            <MButton size="md" variant="secondary" icon={UserPlus} onClick={() => setAdding(true)}>
              Add staff
            </MButton>
          }
        >
          {team.length ? (
            <MList>
              {team.map((t) => {
                const st = uploadState(t, policy.expiringSoonDays)
                return (
                  <MRow
                    key={t.personId}
                    title={t.name}
                    subtitle={`${t.compliance.status}${t.compliance.expiryDate ? ` · till ${t.compliance.expiryDate}` : ''}`}
                    right={
                      st.canUpload ? (
                        <MButton
                          size="md"
                          variant="secondary"
                          icon={UploadCloud}
                          onClick={() => setTarget({ personId: t.personId, name: t.name })}
                        >
                          Upload
                        </MButton>
                      ) : (
                        <MPill tone={toneOf(t.compliance)}>{t.compliance.compliant ? 'Compliant' : t.compliance.status}</MPill>
                      )
                    }
                  />
                )
              })}
            </MList>
          ) : (
            <MEmpty title="No staff added" text="Add the staff who work at your ATM sites and upload their PVC." />
          )}
        </MSection>
      ) : null}

      {notifications.length ? (
        <MSection title="PVC reminders">
          <MList>
            {notifications.map((n) => (
              <MRow
                key={n.notificationId}
                title={n.text}
                subtitle={`${n.status}${n.sentAt ? ` · ${n.sentAt.slice(0, 10)}` : ''}`}
                right={
                  open.includes(n) ? (
                    <MButton size="md" variant="secondary" icon={Check} onClick={() => ack(n)}>
                      Acknowledge
                    </MButton>
                  ) : (
                    <MPill>{n.status}</MPill>
                  )
                }
              />
            ))}
          </MList>
        </MSection>
      ) : null}

      <SiteTracks data={data} kind="PVC" />
      <UploadSheet
        target={target}
        onClose={() => setTarget(null)}
        onDone={() => {
          setTarget(null)
          res.reload()
        }}
      />
      <AddStaffSheet
        open={adding}
        onClose={() => setAdding(false)}
        onDone={() => {
          setAdding(false)
          res.reload()
        }}
      />
    </MScreen>
  )
}

/** Certificate number, dates and the file → POST /my/pvc/upload (personId for a franchise staff member). */
function UploadSheet({
  target,
  onClose,
  onDone,
}: {
  target: { personId?: string; name: string } | null
  onClose: () => void
  onDone: () => void
}) {
  const toast = useToast()
  const [file, setFile] = useState<File | null>(null)
  const [number, setNumber] = useState('')
  const [station, setStation] = useState('')
  const [issue, setIssue] = useState('')
  const [expiry, setExpiry] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const reset = () => (setFile(null), setNumber(''), setStation(''), setIssue(''), setExpiry(''), setErr(null))
  const send = async () => {
    if (!file) return setErr('Choose the certificate (PDF or photo)')
    if (!issue || !expiry) return setErr('Enter the issue and expiry dates')
    if (expiry <= issue) return setErr('Expiry must be after the issue date')
    setBusy(true)
    setErr(null)
    try {
      const f = await uploadFile(file, { purpose: 'legal', entity: 'LegalPvc', ref: target?.personId })
      await post('/my/pvc/upload', {
        certificateNumber: number.trim() || undefined,
        policeStation: station.trim() || undefined,
        issueDate: issue,
        expiryDate: expiry,
        fileId: f.fileId,
        fileName: file.name,
        fileSizeKb: Math.max(1, Math.round(file.size / 1024)),
        source: 'Mobile app',
        ...(target?.personId ? { personId: target.personId } : {}),
      })
      toast.success('PVC sent', 'It went to the Legal team for verification.')
      reset()
      onDone()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <MSheet
      open={!!target}
      title="Upload PVC"
      subtitle={target?.name}
      onClose={busy ? () => undefined : onClose}
      footer={
        <MButton block icon={UploadCloud} loading={busy} onClick={send}>
          Send to Legal team
        </MButton>
      }
    >
      <div className="space-y-3">
        {err ? <MBanner tone="error">{err}</MBanner> : null}
        <MFilePick
          file={file}
          onPick={setFile}
          onClear={() => setFile(null)}
          accept="application/pdf,image/*"
          hint="PDF or photo of the certificate"
          label="Choose the PVC certificate"
        />
        <MField label="Certificate number" htmlFor="m-pvc-no">
          <MInput id="m-pvc-no" value={number} onChange={(e) => setNumber(e.target.value)} />
        </MField>
        <MField label="Police station" htmlFor="m-pvc-ps">
          <MInput id="m-pvc-ps" value={station} onChange={(e) => setStation(e.target.value)} />
        </MField>
        <MField label="Issue date" required htmlFor="m-pvc-issue">
          <MInput id="m-pvc-issue" type="date" value={issue} onChange={(e) => setIssue(e.target.value)} />
        </MField>
        <MField label="Expiry date" required htmlFor="m-pvc-exp">
          <MInput id="m-pvc-exp" type="date" min={issue || undefined} value={expiry} onChange={(e) => setExpiry(e.target.value)} />
        </MField>
      </div>
    </MSheet>
  )
}

/** Franchisee adds a staff member to track (POST /my/pvc/staff). */
function AddStaffSheet({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (name.trim().length < 2) return setErr('Enter the staff member’s name')
    if (mobile && !/^[6-9]\d{9}$/.test(mobile)) return setErr('Mobile: 10 digits starting 6-9')
    setBusy(true)
    setErr(null)
    try {
      await post('/my/pvc/staff', { name: name.trim(), ...(mobile ? { mobile } : {}) })
      toast.success('Staff added')
      setName('')
      setMobile('')
      onDone()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <MSheet
      open={open}
      title="Add staff"
      onClose={busy ? () => undefined : onClose}
      footer={
        <MButton block loading={busy} onClick={save}>
          Add staff
        </MButton>
      }
    >
      <div className="space-y-3">
        {err ? <MBanner tone="error">{err}</MBanner> : null}
        <MField label="Name" required htmlFor="m-st-name">
          <MInput id="m-st-name" value={name} onChange={(e) => setName(e.target.value)} />
        </MField>
        <MField label="Mobile" htmlFor="m-st-mob">
          <MInput
            id="m-st-mob"
            inputMode="numeric"
            maxLength={10}
            value={mobile}
            onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))}
          />
        </MField>
      </div>
    </MSheet>
  )
}
