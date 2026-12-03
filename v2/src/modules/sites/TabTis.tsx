// Site record › TIS (§16): create / edit TIS details; verification drives the TIS step.
import { useState } from 'react'
import { CURRENT_ACTOR, nowIso, useCategories, type Site, type StepStatus, type TisDetails } from '@/data/network'
import { Button, Field, Input, Select, Textarea } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { Facts, Panel, Status, Val, dDate, todayIso } from './lib'
import { saveSite } from './actions'

type TisForm = { createdBy: string; otherName: string; responsible: string; createdOn: string; photos: number; verification: TisDetails['verification']; verifiedBy: string; remarks: string }

export function TisTab({ site, edit }: { site: Site; edit: boolean }) {
  const cats = useCategories()
  const toast = useToast()
  const otherName = cats.tisCreatedBy.find((c) => c.code === 'OTHER')?.name ?? 'Other'
  const byOpts = [...new Set([...cats.tisCreatedBy.filter((c) => c.active).map((c) => c.name), site.tis?.createdBy ?? ''].filter(Boolean))]
  const [form, setForm] = useState<TisForm | null>(null)
  const [errors, setErrors] = useState<Partial<Record<keyof TisForm, string>>>({})
  const t = site.tis
  const [busy, setBusy] = useState(false)

  const open = () =>
    setForm({
      createdBy: t?.createdBy ?? '', otherName: t?.otherName ?? '', responsible: t?.responsible ?? '', createdOn: t?.createdOn ?? todayIso(),
      photos: t?.photos ?? 0, verification: t?.verification ?? 'Pending', verifiedBy: t?.verifiedBy ?? '', remarks: t?.remarks ?? '',
    })
  const save = async () => {
    if (!form || busy) return
    const e: typeof errors = {}
    if (!form.createdBy) e.createdBy = 'Choose who created the TIS.'
    if (form.createdBy === otherName && !form.otherName.trim()) e.otherName = 'Enter the person or entity name for "Other".'
    if (!form.responsible.trim()) e.responsible = 'Enter the responsible person or entity.'
    if (!form.createdOn) e.createdOn = 'Enter the TIS creation date.'
    if (form.verification === 'Verified' && !form.verifiedBy.trim()) e.verifiedBy = 'Enter who verified the TIS.'
    if (form.verification === 'Rejected' && !form.remarks.trim()) e.remarks = 'Give a remark when rejecting.'
    setErrors(e)
    if (Object.keys(e).length) return
    const tis: TisDetails = {
      createdBy: form.createdBy, otherName: form.createdBy === otherName ? form.otherName.trim() : undefined, responsible: form.responsible.trim(),
      createdOn: form.createdOn, photos: form.photos, verification: form.verification, verifiedBy: form.verification === 'Pending' ? undefined : form.verifiedBy.trim() || undefined,
      remarks: form.remarks.trim() || undefined,
    }
    const now = nowIso()
    setBusy(true)
    const res = await saveSite(
      site.siteId,
      (s) => {
        const cur = s.steps.tis
        const status: StepStatus = tis.verification === 'Verified' ? 'Completed' : cur.status === 'Not Started' || cur.status === 'Completed' ? 'In Progress' : cur.status
        return { tis, steps: status === cur.status ? s.steps : { ...s.steps, tis: { ...cur, status, since: now, updatedAt: now } } }
      },
      { action: t ? 'TIS details updated' : 'TIS created', before: t ? `${t.createdBy} · ${t.verification}` : undefined, after: `${tis.createdBy}${tis.otherName ? ` (${tis.otherName})` : ''} · ${tis.verification}` },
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
  const val = (e: { target: { value: string } }) => e.target.value

  return (
    <Panel
      title="TIS details"
      icon="fileText"
      action={
        edit ? (
          form ? (
            <>
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => (setForm(null), setErrors({}))}>
                Cancel
              </Button>
              <Button size="sm" icon="check" loading={busy} disabled={busy} onClick={save}>
                Save
              </Button>
            </>
          ) : (
            <Button size="sm" variant="secondary" icon={t ? 'edit' : 'plus'} onClick={open}>
              {t ? 'Edit' : 'Create TIS'}
            </Button>
          )
        ) : null
      }
    >
      {form ? (
        <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="TIS created by" required error={errors.createdBy} htmlFor="tis-by">
            <Select id="tis-by" invalid={!!errors.createdBy} value={form.createdBy} onChange={(e: { target: { value: string } }) => set('createdBy', val(e))}>
              <option value="">Choose</option>
              {byOpts.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </Field>
          {form.createdBy === otherName ? (
            <Field label="Other: person or entity name" required error={errors.otherName} htmlFor="tis-other">
              <Input id="tis-other" invalid={!!errors.otherName} value={form.otherName} onChange={(e: { target: { value: string } }) => set('otherName', val(e))} />
            </Field>
          ) : null}
          <Field label="Responsible person or entity" required error={errors.responsible} htmlFor="tis-resp">
            <Input id="tis-resp" invalid={!!errors.responsible} value={form.responsible} onChange={(e: { target: { value: string } }) => set('responsible', val(e))} />
          </Field>
          <Field label="TIS creation date" required error={errors.createdOn} htmlFor="tis-date">
            <Input id="tis-date" type="date" invalid={!!errors.createdOn} value={form.createdOn} onChange={(e: { target: { value: string } }) => set('createdOn', val(e))} />
          </Field>
          <Field label="TIS photos" hint="Counts the photos added">
            <label className="flex h-8 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-line-strong px-2.5 text-[13px] text-brand-700 hover:border-brand-500">
              <Icon name="image" size={14} /> Add photos · {form.photos} uploaded
              <input
                type="file"
                multiple
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const n = e.target.files?.length ?? 0
                  if (n) set('photos', form.photos + n)
                  e.target.value = ''
                }}
              />
            </label>
          </Field>
          <Field label="Verification" required htmlFor="tis-ver">
            <Select id="tis-ver" value={form.verification} onChange={(e: { target: { value: string } }) => set('verification', (val(e) || 'Pending') as TisDetails['verification'])}>
              {['Pending', 'Verified', 'Rejected'].map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </Field>
          {form.verification !== 'Pending' ? (
            <Field label="Verified by" required error={errors.verifiedBy} htmlFor="tis-verby">
              <Input id="tis-verby" invalid={!!errors.verifiedBy} value={form.verifiedBy} placeholder={CURRENT_ACTOR} onChange={(e: { target: { value: string } }) => set('verifiedBy', val(e))} />
            </Field>
          ) : null}
          <Field label="Remarks" required={form.verification === 'Rejected'} error={errors.remarks} htmlFor="tis-rem" className="sm:col-span-2 lg:col-span-3">
            <Textarea id="tis-rem" invalid={!!errors.remarks} value={form.remarks} onChange={(e: { target: { value: string } }) => set('remarks', val(e))} />
          </Field>
        </div>
      ) : (
        <Facts
          items={[
            { label: 'TIS created by', value: <Val v={t ? `${t.createdBy}${t.otherName ? ` — ${t.otherName}` : ''}` : ''} /> },
            { label: 'Responsible person or entity', value: <Val v={t?.responsible} /> },
            { label: 'TIS creation date', value: <Val v={dDate(t?.createdOn)} /> },
            { label: 'Photos uploaded', value: <Val v={t ? String(t.photos) : ''} /> },
            { label: 'Verification', value: <Status s={t?.verification} /> },
            { label: 'Verified by', value: <Val v={t?.verifiedBy} /> },
            { label: 'TIS step', value: <Status s={site.steps.tis?.status} /> },
            { label: 'Remarks', value: t?.remarks || '—', wide: true },
          ]}
        />
      )}
    </Panel>
  )
}
