// Site record › Project: the project lifecycle of the site (current Project Site Register record): consolidated
// pending modules, LOI / dates (edit), ownership changes, close / archive / restore, linked-module status.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { COMPLETION_STEPS, useNetwork } from '@/data/network'
import { useExecutives } from '@/data/siteInstallation'
import { changeProjectOwnership, closeProjectAs, restoreProjectFrom, saveProjectFields } from './actions'
import { LIFECYCLE_MEANING, PENDING_MODULE, SITE_CATEGORIES, isLoiUnique, type OwnershipField, type SiteMasterRow } from '@/data/projects'
import { Button, Field, Input, Modal, Select, Textarea } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useMasterOptions } from '@/lib/masters'
import { useReportMode } from '@/lib/useReportMode'
import { Progress, Status, dDate, dTime, enc, withReport } from './lib'
import { Panel } from '@/ds/Panel'
import { Facts } from '@/ds/Facts'

/** siteView: the Master Data site page — no franchise details and no step list (Step status has it). */
export function ProjectTab({
  row,
  canEdit,
  canClose,
  editOnOpen,
  onEditHandled,
  siteView = false,
}: {
  row: SiteMasterRow
  canEdit: boolean
  canClose: boolean
  editOnOpen: boolean
  onEditHandled: () => void
  siteView?: boolean
}) {
  const net = useNetwork()
  const { p, site } = row
  const node = net.nodes[site.frId]
  const { isReport } = useReportMode()
  const rl = (to: string) => withReport(to, isReport)
  const [editing, setEditing] = useState(false)
  const [owner, setOwner] = useState<OwnershipField | null>(null)
  const [closing, setClosing] = useState<'Closed' | 'Archived' | 'restore' | null>(null)

  // Old links (/projects/active/:id?edit=1) open the edit dialog.
  useEffect(() => {
    if (editOnOpen) {
      if (canEdit) setEditing(true)
      onEditHandled()
    }
  }, [editOnOpen, canEdit, onEditHandled])

  return (
    <div className="space-y-4">
      <Panel flush title="Consolidated status" icon="listChecks" action={<Progress pct={row.pct} className="w-52" />}>
        <div className="px-4 py-3">
          {row.pending.length ? (
            <div className="flex flex-wrap gap-2">
              {row.pending.map((x) => (
                <Link
                  key={x.cat}
                  to={rl(x.to)}
                  className="rounded-lg border border-warning-600/25 bg-warning-50 px-2.5 py-1.5 text-label hover:border-warning-600/60"
                >
                  <span className="font-medium text-warning-700">{x.cat}</span>
                  <span className="block text-caption text-muted">Details in {PENDING_MODULE[x.cat]}</span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-body text-muted">
              {row.lifecycle === 'Completed'
                ? 'All mandatory project activities and approvals are complete.'
                : 'No pending module is shown for closed or archived records.'}
            </p>
          )}
          <p className="mt-2 text-caption text-muted">
            Only the consolidated category is shown here; the detail stays in the linked module.
          </p>
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          flush
          title="Project details"
          icon="folder"
          action={
            canEdit ? (
              <Button size="sm" variant="edit-outline" icon="edit" onClick={() => setEditing(true)}>
                Edit
              </Button>
            ) : null
          }
        >
          <Facts
            cols={2}
            items={[
              { label: 'LOI number', value: p.loiNumber || 'LOI pending' },
              { label: 'Project ID', value: p.id || '—' },
              { label: 'Site name', value: p.siteName || '—', wide: true },
              { label: 'Site category', value: p.siteCategory || '—' },
              { label: 'Model', value: row.model || '—' },
              { label: 'Project type', value: site.projectType || '—' },
              { label: 'Plan', value: site.plan || '—' },
              { label: 'ATM machine type', value: site.machineType || '—' },
              { label: 'Created', value: dDate(p.createdAt) || '—' },
              { label: 'Project start', value: p.startDate ? dDate(p.startDate) : 'Not started (pipeline)' },
              { label: 'Target completion', value: dDate(p.targetDate) || '—' },
            ]}
          />
        </Panel>

        <Panel
          flush
          title="Lifecycle"
          icon="clock"
          action={
            canClose ? (
              p.closure ? (
                <Button size="sm" variant="success-outline" icon="refresh" onClick={() => setClosing('restore')}>
                  Restore
                </Button>
              ) : (
                <>
                  <Button size="sm" variant="danger-outline" icon="ban" onClick={() => setClosing('Closed')}>
                    Close
                  </Button>
                  <Button size="sm" variant="danger-outline" icon="inbox" onClick={() => setClosing('Archived')}>
                    Archive
                  </Button>
                </>
              )
            ) : null
          }
        >
          <div className="px-4 py-3">
            <Status s={row.lifecycle} dot />
            <p className="mt-2 text-body text-muted">{LIFECYCLE_MEANING[row.lifecycle]}</p>
            {p.closure ? (
              <p className="mt-2 rounded-lg bg-sunken px-3 py-2 text-body">
                {p.closure.status} on {dTime(p.closure.at)} by {p.closure.by}: {p.closure.reason}
              </p>
            ) : null}
          </div>
          <div className="border-t border-line">
            <Facts
              cols={2}
              items={[
                {
                  label: 'Created by',
                  value: !p.createdBy || p.createdBy === 'Master Data' ? 'Automatically, with the site' : p.createdBy,
                },
                { label: 'Created on', value: dTime(p.createdAt) || '—' },
                { label: 'Updated by', value: p.updatedBy || '—' },
                { label: 'Last updated', value: dTime(p.updatedAt) || '—' },
              ]}
            />
          </div>
        </Panel>

        <Panel
          flush
          title="Ownership"
          icon="users"
          description="Every change keeps the old and new mapping"
          action={
            canEdit ? (
              <Button size="sm" variant="edit-outline" icon="users" onClick={() => setOwner('Project Executive')}>
                Change
              </Button>
            ) : null
          }
        >
          <Facts
            cols={2}
            items={[
              !siteView && { label: 'Parent franchise group', value: node ? `${node.parent.kind} · ${node.parent.name}` : '—', wide: true },
              { label: 'Site owner', value: p.siteOwner || '—' },
              { label: 'Project executive', value: p.executiveId ? `${p.executive} · ${p.executiveId}` : p.executive || '—' },
            ]}
          />
        </Panel>

        {siteView ? null : (
          <>
            <Panel flush title="Linked modules" icon="layers" description="Status pulled from each module">
              <Facts
                cols={2}
                items={[
                  { label: 'Onboarding', value: <Status s={site.steps.onboarding?.status ?? 'Pending'} /> },
                  {
                    label: 'Installation',
                    value: row.install ? (
                      <Link
                        to={rl(`/projects/installation/${enc(row.install.id)}`)}
                        className="inline-flex items-center gap-1 hover:underline"
                      >
                        <Status s={row.install.status} />
                        {row.install.locked ? <span className="text-caption text-muted">Locked</span> : null}
                      </Link>
                    ) : (
                      <Status s={site.installation} />
                    ),
                  },
                  {
                    label: 'Franchise network',
                    value: (
                      <Link to={rl(`/franchise/network/${enc(site.frId)}`)} className="text-brand-700 hover:underline">
                        {row.frName}
                      </Link>
                    ),
                  },
                ]}
              />
            </Panel>

            <Panel
              flush
              title="Completion dependencies"
              icon="checkCircle"
              description="Completed only when every mandatory step and approval is complete"
            >
              <ul className="divide-y divide-line">
                {COMPLETION_STEPS.map((c) => (
                  <li key={c.key} className="flex items-center justify-between gap-3 px-4 py-1.5 text-body">
                    <span className="min-w-0 truncate text-ink-soft" title={c.label}>
                      {c.label}
                    </span>
                    <Status s={site.steps[c.key]?.status ?? 'Not Started'} />
                  </li>
                ))}
              </ul>
            </Panel>
          </>
        )}

        <Panel flush title="Ownership and mapping history" icon="history" description="Old mappings are never deleted">
          <ul className="space-y-2 px-4 py-3 text-body">
            {p.ownership.map((o) => (
              <li key={o.id} className="rounded-lg bg-sunken px-3 py-2">
                <span className="font-medium">{o.field}</span>: {o.from || '—'} → {o.to}
                <span className="block text-caption text-muted">
                  {dTime(o.at)} · {o.by} · {o.reason}
                </span>
              </li>
            ))}
            {(siteView ? [] : (node?.history ?? [])).map((h) => (
              <li key={h.id} className="rounded-lg bg-sunken px-3 py-2">
                <span className="font-medium">Parent franchise group</span>: {h.from ? `${h.from.kind} ${h.from.name}` : '—'} → {h.to.kind}{' '}
                {h.to.name}
                <span className="block text-caption text-muted">
                  {dTime(h.at)} · {h.by} · {h.reason}
                </span>
              </li>
            ))}
            {!p.ownership.length && (siteView || !node?.history.length) ? (
              <li className="text-muted">No ownership changes recorded.</li>
            ) : null}
          </ul>
        </Panel>
      </div>

      {editing ? <EditModal row={row} onClose={() => setEditing(false)} /> : null}
      {owner ? <OwnershipModal row={row} initial={owner} onClose={() => setOwner(null)} /> : null}
      {closing ? <ClosureModal row={row} mode={closing} onClose={() => setClosing(null)} /> : null}
    </div>
  )
}

function EditModal({ row, onClose }: { row: SiteMasterRow; onClose: () => void }) {
  const toast = useToast()
  const [d, setD] = useState({
    loiNumber: row.p.loiNumber,
    siteName: row.p.siteName,
    siteCategory: row.p.siteCategory,
    targetDate: row.p.targetDate,
    startDate: row.p.startDate ?? '',
  })
  const loiErr = !d.loiNumber.trim()
    ? 'Enter the LOI number.'
    : !isLoiUnique(d.loiNumber, row.site.siteId)
      ? 'This LOI number is already used by another site.'
      : ''
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  // site category = the admin-editable 'rbiCategories' master; the project's stored value stays selectable
  const catOpts = useMasterOptions('rbiCategories', { current: row.p.siteCategory, fallback: SITE_CATEGORIES }).options
  const save = async () => {
    if (loiErr || busy) return
    setBusy(true)
    setErr('')
    const res = await saveProjectFields(row.site.siteId, { ...d, startDate: d.startDate || undefined })
    setBusy(false)
    if (!res.ok) return setErr(res.error)
    toast.success('Project saved', 'Changes are recorded in the history.')
    onClose()
  }
  const on = (k: keyof typeof d) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value })
  return (
    <Modal
      open
      size="lg"
      title="Edit project"
      description="Site ID, franchise, address and model are kept on the Details tab."
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="danger-outline" icon="x" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} disabled={!!loiErr || busy} onClick={save}>
            Save changes
          </Button>
        </>
      }
    >
      {err ? (
        <p className="mb-3 text-body text-danger-700" role="alert">
          {err}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="LOI number" required error={loiErr} hint="Must be unique across all sites" htmlFor="pj-loi">
          <Input id="pj-loi" invalid={!!loiErr} value={d.loiNumber} onChange={on('loiNumber')} />
        </Field>
        <Field label="Site name" htmlFor="pj-name">
          <Input id="pj-name" value={d.siteName} onChange={on('siteName')} />
        </Field>
        <Field label="Site category" htmlFor="pj-cat">
          <Select id="pj-cat" value={d.siteCategory} onChange={on('siteCategory')}>
            <option value="">Choose</option>
            {catOpts.map((c) => (
              <option key={c.value} value={c.value} disabled={c.inactive && c.value !== d.siteCategory}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Project start date" hint="Empty means pipeline (not started)" htmlFor="pj-start">
          <Input id="pj-start" type="date" value={d.startDate} onChange={on('startDate')} />
        </Field>
        <Field label="Target completion date" htmlFor="pj-target">
          <Input id="pj-target" type="date" value={d.targetDate} onChange={on('targetDate')} />
        </Field>
      </div>
    </Modal>
  )
}

function OwnershipModal({ row, initial, onClose }: { row: SiteMasterRow; initial: OwnershipField; onClose: () => void }) {
  const toast = useToast()
  const [field, setField] = useState<OwnershipField>(initial)
  const [to, setTo] = useState('')
  const [reason, setReason] = useState('')
  const cur = field === 'Project Executive' ? row.p.executive : row.p.siteOwner
  const pes = useExecutives('Project Executive')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const submit = async () => {
    if (busy) return
    setBusy(true)
    setErr('')
    const res = await changeProjectOwnership(row.site.siteId, field, to, reason)
    setBusy(false)
    if (!res.ok) return setErr(res.error)
    toast.success(`${field} changed`, 'The previous mapping is kept in history.')
    onClose()
  }
  return (
    <Modal
      open
      size="lg"
      title="Change ownership"
      description="The old mapping is kept in the history."
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="danger-outline" icon="x" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} disabled={!to.trim() || !reason.trim() || busy} onClick={submit}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Field" htmlFor="own-field">
          <Select
            id="own-field"
            value={field}
            onChange={(e: { target: { value: string } }) => (setField(e.target.value as OwnershipField), setTo(''))}
          >
            <option>Project Executive</option>
            <option>Site Owner</option>
          </Select>
        </Field>
        <Field label="Current">
          <p className="flex min-h-8 items-center text-body text-ink">{cur || '—'}</p>
        </Field>
        {field === 'Project Executive' ? (
          <Field label="New project executive" required className="col-span-full" htmlFor="own-to">
            <Select id="own-to" value={to} onChange={(e: { target: { value: string } }) => setTo(e.target.value)}>
              <option value="">Choose</option>
              {pes.items
                .filter((x) => x.employeeId !== row.p.executiveId && x.name !== cur)
                .map((x) => (
                  <option key={x.employeeId} value={x.employeeId}>
                    {x.name} · {x.employeeId}
                    {x.designation ? ` · ${x.designation}` : ''}
                  </option>
                ))}
            </Select>
          </Field>
        ) : (
          <Field label="New site owner" required className="col-span-full" htmlFor="own-to">
            <Input id="own-to" value={to} onChange={(e: { target: { value: string } }) => setTo(e.target.value)} />
          </Field>
        )}
        <Field label="Reason" required error={err} className="col-span-full" htmlFor="own-reason">
          <Textarea
            id="own-reason"
            invalid={!!err}
            value={reason}
            onChange={(e: { target: { value: string } }) => (setReason(e.target.value), setErr(''))}
          />
        </Field>
        <p className="col-span-full text-caption text-muted">
          Parent franchise group (MF / SMF) changes go through Franchises › Transfers so the NOC and approvals are captured.
        </p>
      </div>
    </Modal>
  )
}

function ClosureModal({ row, mode, onClose }: { row: SiteMasterRow; mode: 'Closed' | 'Archived' | 'restore'; onClose: () => void }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const submit = async () => {
    if (busy) return
    setBusy(true)
    setErr('')
    const res = mode === 'restore' ? await restoreProjectFrom(row.site.siteId, reason) : await closeProjectAs(row.site.siteId, mode, reason)
    setBusy(false)
    if (!res.ok) return setErr(res.error)
    toast.success(
      mode === 'restore' ? 'Project restored to the active lifecycle' : `Project ${mode.toLowerCase()}`,
      mode === 'restore' ? undefined : 'The site record is kept.',
    )
    onClose()
  }
  return (
    <Modal
      open
      title={mode === 'restore' ? 'Restore project' : mode === 'Closed' ? 'Close project' : 'Archive project'}
      description={
        mode === 'restore' ? 'Moves the record back to the active lifecycle.' : 'An authorised decision. The site record is never deleted.'
      }
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="danger-outline" icon="x" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant={mode === 'restore' ? 'primary' : 'danger'} loading={busy} disabled={!reason.trim() || busy} onClick={submit}>
            {mode === 'restore' ? 'Restore' : mode === 'Closed' ? 'Close project' : 'Archive project'}
          </Button>
        </>
      }
    >
      <Field label="Reason" required error={err} htmlFor="close-reason">
        <Textarea
          id="close-reason"
          invalid={!!err}
          value={reason}
          onChange={(e: { target: { value: string } }) => (setReason(e.target.value), setErr(''))}
        />
      </Field>
    </Modal>
  )
}
