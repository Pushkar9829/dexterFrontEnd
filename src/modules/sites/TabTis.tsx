// Site record › TIS (§16): create / edit TIS details; the close date drives the TIS step (client 09.12.2026: no
// verification / verified by / remarks / SFR / vendor; Fabrication dropped from the works).
import { useState } from 'react'
import {
  nowIso,
  tisWorksFor,
  TIS_WORK_STATUSES,
  useCategories,
  type Site,
  type StepStatus,
  type TisDetails,
  type TisWork,
  type TisWorkKey,
} from '@/data/network'
import { Button, Field, Input, Select } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { Status, Val, dDate, todayIso } from './lib'
import { saveSite } from './actions'
import { uploadFile } from '@/lib/api'
import { openStored } from '@/modules/legal/shared'
import type { InstallRecord } from '@/data/siteInstallation'
import { Panel } from '@/ds/Panel'
import { Facts } from '@/ds/Facts'
import { Table } from '@/ds/Table'

type TisForm = {
  createdBy: string
  otherName: string
  responsible: string
  createdOn: string
  closedOn: string
  photos: number
  model: '' | 'Back Room' | 'Cabinet'
  works: Partial<Record<TisWorkKey, TisWork>>
}
type TisErrors = Partial<Record<keyof TisForm, string>>

export function TisTab({ site, edit, install }: { site: Site; edit: boolean; install?: InstallRecord }) {
  const cats = useCategories()
  const toast = useToast()
  const otherName = cats.tisCreatedBy.find((c) => c.code === 'OTHER')?.name ?? 'Other'
  const byOpts = [...new Set([...cats.tisCreatedBy.filter((c) => c.active).map((c) => c.name), site.tis?.createdBy ?? ''].filter(Boolean))]
  const [form, setForm] = useState<TisForm | null>(null)
  const [errors, setErrors] = useState<TisErrors>({})
  const t = site.tis
  const [busy, setBusy] = useState(false)

  const open = () =>
    setForm({
      createdBy: t?.createdBy ?? '',
      otherName: t?.otherName ?? '',
      responsible: t?.responsible ?? '',
      createdOn: t?.createdOn ?? todayIso(),
      closedOn: t?.closedOn ?? '',
      photos: t?.photos ?? 0,
      model: t?.model ?? '',
      works: t?.works ?? {},
    })
  const save = async () => {
    if (!form || busy) return
    const e: typeof errors = {}
    if (!form.createdBy) e.createdBy = 'Choose who created the TIS.'
    if (form.createdBy === otherName && !form.otherName.trim()) e.otherName = 'Enter the person or entity name for "Other".'
    if (!form.responsible.trim()) e.responsible = 'Enter the responsible person or entity.'
    if (!form.createdOn) e.createdOn = 'Enter the TIS creation date.'
    // same rule as the server: the TIS closes only with a site model and every applicable work Completed or N/A
    const applicable = tisWorksFor(form.model || undefined)
    const itemised = Object.keys(form.works).length > 0
    if (form.closedOn) {
      const open = applicable.filter((w) => !['Completed', 'N/A'].includes(form.works[w.key]?.status ?? 'Pending')).map((w) => w.label)
      if (!form.model) e.model = 'Choose the site model before closing the TIS.'
      else if (open.length) e.model = `Works still open: ${open.join(', ')}`
      if (form.createdOn && form.closedOn < form.createdOn) e.closedOn = 'The close date cannot be before the creation date.'
      else if (form.closedOn > todayIso()) e.closedOn = 'The close date cannot be in the future.'
    }
    setErrors(e)
    if (Object.keys(e).length) return
    const tis: TisDetails = {
      createdBy: form.createdBy,
      otherName: form.createdBy === otherName ? form.otherName.trim() : undefined,
      responsible: form.responsible.trim(),
      createdOn: form.createdOn,
      photos: itemised ? applicable.filter((w) => form.works[w.key]?.photoFileId).length : form.photos,
      closedOn: form.closedOn || undefined,
      verification: form.closedOn ? 'Verified' : 'Pending',
      model: form.model || undefined,
      works: itemised
        ? Object.fromEntries(
            applicable
              .filter((w) => form.works[w.key])
              .map((w) => {
                const x = form.works[w.key]!
                return [w.key, { status: x.status, photoFileId: x.photoFileId, photoName: x.photoName }]
              }),
          )
        : undefined,
    }
    const now = nowIso()
    setBusy(true)
    const res = await saveSite(
      site.siteId,
      (s) => {
        const cur = s.steps.tis
        const status: StepStatus = tis.closedOn
          ? 'Completed'
          : cur.status === 'Not Started' || cur.status === 'Completed'
            ? 'In Progress'
            : cur.status
        return { tis, steps: status === cur.status ? s.steps : { ...s.steps, tis: { ...cur, status, since: now, updatedAt: now } } }
      },
      {
        action: t ? 'TIS details updated' : 'TIS created',
        before: t ? `${t.createdBy} · ${t.closedOn ? `closed ${t.closedOn}` : 'open'}` : undefined,
        after: `${tis.createdBy}${tis.otherName ? ` (${tis.otherName})` : ''} · ${tis.closedOn ? `closed ${tis.closedOn}` : 'open'}`,
      },
    )
    setBusy(false)
    if (!res.ok) return toast.error(res.error)
    setForm(null)
    toast.success('TIS details saved')
  }
  const set = <K extends keyof TisForm>(k: K, v: TisForm[K]) => {
    setForm((x) => (x ? { ...x, [k]: v } : x))
    setErrors((x) => ({ ...x, [k]: undefined }))
  }
  const setWork = (k: TisWorkKey, p: Partial<TisWork>) => {
    setForm((x) => (x ? { ...x, works: { ...x.works, [k]: { status: 'Pending', ...x.works[k], ...p } } } : x))
    setErrors((x) => ({ ...x, model: undefined }))
  }
  const val = (e: { target: { value: string } }) => e.target.value

  return (
    <Panel
      flush
      title="TIS details"
      icon="fileText"
      action={
        edit ? (
          form ? (
            <>
              <Button size="sm" variant="danger-outline" icon="x" disabled={busy} onClick={() => (setForm(null), setErrors({}))}>
                Cancel
              </Button>
              <Button size="sm" icon="check" loading={busy} disabled={busy} onClick={save}>
                Save
              </Button>
            </>
          ) : (
            <Button size="sm" variant={t ? 'edit-outline' : 'primary'} icon={t ? 'edit' : 'plus'} onClick={open}>
              {t ? 'Edit' : 'Create TIS'}
            </Button>
          )
        ) : null
      }
    >
      {form ? (
        <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="TIS created by" required error={errors.createdBy} htmlFor="tis-by">
            <Select
              id="tis-by"
              invalid={!!errors.createdBy}
              value={form.createdBy}
              onChange={(e: { target: { value: string } }) => set('createdBy', val(e))}
            >
              <option value="">Choose</option>
              {byOpts.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </Field>
          {form.createdBy === otherName ? (
            <Field label="Other: person or entity name" required error={errors.otherName} htmlFor="tis-other">
              <Input
                id="tis-other"
                invalid={!!errors.otherName}
                value={form.otherName}
                onChange={(e: { target: { value: string } }) => set('otherName', val(e))}
              />
            </Field>
          ) : null}
          <Field label="Responsible person or entity" required error={errors.responsible} htmlFor="tis-resp">
            <Input
              id="tis-resp"
              invalid={!!errors.responsible}
              value={form.responsible}
              onChange={(e: { target: { value: string } }) => set('responsible', val(e))}
            />
          </Field>
          <Field label="TIS creation date" required error={errors.createdOn} htmlFor="tis-date">
            <Input
              id="tis-date"
              type="date"
              invalid={!!errors.createdOn}
              value={form.createdOn}
              onChange={(e: { target: { value: string } }) => set('createdOn', val(e))}
            />
          </Field>
          <Field
            label="TIS close date"
            error={errors.closedOn}
            hint="Closes the TIS (step completed); needs the site model and every work Completed or N/A."
            htmlFor="tis-close"
          >
            <Input
              id="tis-close"
              type="date"
              invalid={!!errors.closedOn}
              min={form.createdOn || undefined}
              max={todayIso()}
              value={form.closedOn}
              onChange={(e: { target: { value: string } }) => set('closedOn', val(e))}
            />
          </Field>
          <div className="sm:col-span-2 lg:col-span-3">
            <div className="mb-2 flex flex-wrap items-end gap-3">
              <p className="text-body font-semibold text-ink">TIS works</p>
              <Field label="Site model" htmlFor="tis-model" error={errors.model}>
                <Select
                  id="tis-model"
                  value={form.model}
                  onChange={(e: { target: { value: string } }) => set('model', val(e) as TisForm['model'])}
                >
                  <option value="">Not chosen</option>
                  {['Back Room', 'Cabinet'].map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="overflow-x-auto rounded-lg border border-line">
              <Table dense minWidth={480}>
                <thead>
                  <tr>
                    {['Work', 'Status', 'Photo'].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tisWorksFor(form.model || undefined).map((w) => {
                    const wk = form.works[w.key]
                    return (
                      <tr key={w.key}>
                        <td className="font-medium">{w.label}</td>
                        <td>
                          <Select
                            aria-label={`${w.label} status`}
                            value={wk?.status ?? 'Pending'}
                            onChange={(e: { target: { value: string } }) => setWork(w.key, { status: val(e) as TisWork['status'] })}
                          >
                            {TIS_WORK_STATUSES.map((o) => (
                              <option key={o}>{o}</option>
                            ))}
                          </Select>
                        </td>
                        <td>
                          <WorkPhoto siteId={site.siteId} label={w.label} work={wk} onChange={(p) => setWork(w.key, p)} />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </Table>
            </div>
            <p className="mt-1 text-caption text-muted">The TIS can be closed (close date) only when every work is Completed or N/A.</p>
          </div>
        </div>
      ) : (
        <Facts
          items={[
            { label: 'TIS created by', value: <Val v={t ? `${t.createdBy}${t.otherName ? ` — ${t.otherName}` : ''}` : ''} /> },
            { label: 'Responsible person or entity', value: <Val v={t?.responsible} /> },
            { label: 'TIS creation date', value: <Val v={dDate(t?.createdOn)} /> },
            { label: 'TIS close date', value: <Val v={dDate(t?.closedOn)} /> },
            { label: 'TIS step', value: <Status s={site.steps.tis?.status} /> },
            { label: 'Site model', value: t?.model || '—' },
            // client 11.12.2026: DB box and electrical work (installation › initial readiness) show here too
            { label: 'DB box', value: <Status s={install?.readiness?.db_box?.status ?? 'Pending'} /> },
            { label: 'Electrical work', value: <Status s={install?.readiness?.electrical_work?.status ?? 'Pending'} /> },
            {
              label: 'TIS works',
              wide: true,
              value:
                t?.works && Object.keys(t.works).length ? (
                  <span className="flex flex-wrap gap-x-4 gap-y-1">
                    {tisWorksFor(t.model).map((w) => (
                      <span key={w.key}>
                        {w.label}: <b>{t.works?.[w.key]?.status ?? 'Pending'}</b>
                        {t.works?.[w.key]?.photoFileId ? (
                          <button
                            type="button"
                            className="ml-1 inline-flex items-center gap-0.5 text-brand-700 hover:underline"
                            title={t.works[w.key]!.photoName}
                            onClick={() =>
                              void openStored(t.works?.[w.key]?.photoFileId).catch(() => toast.error('Could not open the photo'))
                            }
                          >
                            <Icon name="image" size={12} />
                            photo
                          </button>
                        ) : null}
                      </span>
                    ))}
                  </span>
                ) : (
                  '—'
                ),
            },
          ]}
        />
      )}
    </Panel>
  )
}

/** Client 08.12.2026: one photo per TIS work row (cabinet, back room, stand…), uploaded to the site's files. */
function WorkPhoto({
  siteId,
  label,
  work,
  onChange,
}: {
  siteId: string
  label: string
  work?: TisWork
  onChange: (p: Partial<TisWork>) => void
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const pick = async (f?: File) => {
    if (!f) return
    if (!f.type.startsWith('image/')) return toast.error('Choose an image file')
    setBusy(true)
    try {
      const r = await uploadFile(f, { entity: 'site', ref: siteId })
      onChange({ photoFileId: r.fileId, photoName: r.name })
    } catch (e) {
      toast.error('Photo upload failed', e instanceof Error ? e.message : undefined)
    } finally {
      setBusy(false)
    }
  }
  if (work?.photoFileId)
    return (
      <span className="flex items-center gap-1.5 whitespace-nowrap">
        <button
          type="button"
          className="inline-flex max-w-32 items-center gap-1 truncate text-brand-700 hover:underline"
          title={work.photoName}
          onClick={() => void openStored(work.photoFileId).catch(() => toast.error('Could not open the photo'))}
        >
          <Icon name="image" size={13} />
          <span className="truncate">{work.photoName || 'Photo'}</span>
        </button>
        <button
          type="button"
          aria-label={`Remove ${label} photo`}
          className="text-muted hover:text-danger-700"
          onClick={() => onChange({ photoFileId: undefined, photoName: undefined })}
        >
          <Icon name="x" size={13} />
        </button>
      </span>
    )
  return (
    <label
      className={`flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-dashed border-line-strong px-2 text-body text-brand-700 hover:border-brand-500 ${busy ? 'opacity-60' : ''}`}
    >
      <Icon name="image" size={13} /> {busy ? 'Uploading…' : 'Add photo'}
      <input
        type="file"
        accept="image/*"
        className="hidden"
        aria-label={`${label} photo`}
        disabled={busy}
        onChange={(e) => {
          void pick(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </label>
  )
}
