// Site record › TIS (§16): create / edit TIS details; verification drives the TIS step.
import { useState } from 'react'
import { CURRENT_ACTOR, nowIso, tisWorksFor, TIS_WORK_STATUSES, useCategories, type SfrDetails, type Site, type StepStatus, type TisDetails, type TisWork, type TisWorkKey } from '@/data/network'
import { Button, Field, Input, Select, Textarea } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { Facts, Panel, Status, Val, dDate, todayIso } from './lib'
import { saveSite } from './actions'

type TisForm = { createdBy: string; otherName: string; responsible: string; createdOn: string; photos: number; verification: TisDetails['verification']; verifiedBy: string; remarks: string; model: '' | 'Back Room' | 'Cabinet'; sfr: SfrDetails; works: Partial<Record<TisWorkKey, TisWork>> }
type TisErrors = Partial<Record<keyof TisForm | 'sfrStatus', string>>

export function TisTab({ site, edit }: { site: Site; edit: boolean }) {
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
      createdBy: t?.createdBy ?? '', otherName: t?.otherName ?? '', responsible: t?.responsible ?? '', createdOn: t?.createdOn ?? todayIso(),
      photos: t?.photos ?? 0, verification: t?.verification ?? 'Pending', verifiedBy: t?.verifiedBy ?? '', remarks: t?.remarks ?? '',
      model: t?.model ?? '', sfr: t?.sfr ?? { status: 'Pending' }, works: t?.works ?? {},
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
    // UAT 08.12 §7.1/§7.2 (same rule as the server): verified only after the SFR and every applicable work are done
    const applicable = tisWorksFor(form.model || undefined)
    const itemised = Object.keys(form.works).length > 0
    if (form.verification === 'Verified' && itemised) {
      if (form.sfr.status !== 'Done') e.sfrStatus = 'Complete the Site Feasibility Report before verifying TIS.'
      const open = applicable.filter((w) => !['Completed', 'N/A'].includes(form.works[w.key]?.status ?? 'Pending')).map((w) => w.label)
      if (open.length) e.model = `Works still open: ${open.join(', ')}`
    }
    if (form.sfr.status === 'Done' && !form.sfr.inspectedOn) e.sfrStatus = 'Enter the SFR inspection date.'
    setErrors(e)
    if (Object.keys(e).length) return
    const tis: TisDetails = {
      createdBy: form.createdBy, otherName: form.createdBy === otherName ? form.otherName.trim() : undefined, responsible: form.responsible.trim(),
      createdOn: form.createdOn, photos: form.photos, verification: form.verification, verifiedBy: form.verification === 'Pending' ? undefined : form.verifiedBy.trim() || undefined,
      remarks: form.remarks.trim() || undefined,
      model: form.model || undefined,
      sfr: form.sfr.status === 'Pending' && !form.sfr.vendor && !form.sfr.inspectedBy && !t?.sfr ? undefined : { ...form.sfr, vendor: form.sfr.vendor?.trim() || undefined, inspectedBy: form.sfr.inspectedBy?.trim() || undefined, remark: form.sfr.remark?.trim() || undefined, inspectedOn: form.sfr.inspectedOn || undefined },
      works: itemised ? Object.fromEntries(applicable.filter((w) => form.works[w.key]).map((w) => [w.key, { ...form.works[w.key]!, vendor: form.works[w.key]!.vendor?.trim() || undefined, remark: form.works[w.key]!.remark?.trim() || undefined }])) : undefined,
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
  const setSfr = (p: Partial<SfrDetails>) => {
    setForm((x) => (x ? { ...x, sfr: { ...x.sfr, ...p } } : x))
    setErrors((x) => ({ ...x, sfrStatus: undefined }))
  }
  const setWork = (k: TisWorkKey, p: Partial<TisWork>) => {
    setForm((x) => (x ? { ...x, works: { ...x.works, [k]: { status: 'Pending', ...x.works[k], ...p } } } : x))
    setErrors((x) => ({ ...x, model: undefined }))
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
          <div className="sm:col-span-2 lg:col-span-3">
            <p className="mb-2 text-[13px] font-semibold text-ink">Site Feasibility Report (SFR)</p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="SFR status" error={errors.sfrStatus} htmlFor="sfr-status">
                <Select id="sfr-status" invalid={!!errors.sfrStatus} value={form.sfr.status} onChange={(e: { target: { value: string } }) => setSfr({ status: val(e) as SfrDetails['status'] })}>
                  {['Pending', 'Done'].map((o) => <option key={o}>{o}</option>)}
                </Select>
              </Field>
              <Field label="Inspection date" htmlFor="sfr-date">
                <Input id="sfr-date" type="date" value={form.sfr.inspectedOn ?? ''} onChange={(e: { target: { value: string } }) => setSfr({ inspectedOn: val(e) })} />
              </Field>
              <Field label="Inspected by" htmlFor="sfr-by">
                <Input id="sfr-by" value={form.sfr.inspectedBy ?? ''} onChange={(e: { target: { value: string } }) => setSfr({ inspectedBy: val(e) })} />
              </Field>
              <Field label="TIS vendor (assigned from the SFR)" htmlFor="sfr-vendor">
                <Input id="sfr-vendor" value={form.sfr.vendor ?? ''} onChange={(e: { target: { value: string } }) => setSfr({ vendor: val(e) })} />
              </Field>
              <Field label="SFR remark" htmlFor="sfr-rem" className="sm:col-span-2">
                <Input id="sfr-rem" value={form.sfr.remark ?? ''} onChange={(e: { target: { value: string } }) => setSfr({ remark: val(e) })} />
              </Field>
            </div>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <div className="mb-2 flex flex-wrap items-end gap-3">
              <p className="text-[13px] font-semibold text-ink">TIS works</p>
              <Field label="Site model" htmlFor="tis-model" error={errors.model}>
                <Select id="tis-model" value={form.model} onChange={(e: { target: { value: string } }) => set('model', val(e) as TisForm['model'])}>
                  <option value="">Not chosen</option>
                  {['Back Room', 'Cabinet'].map((o) => <option key={o}>{o}</option>)}
                </Select>
              </Field>
            </div>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full min-w-[640px] text-[13px]">
                <thead className="bg-brand-50 text-left">
                  <tr>{['Work', 'Status', 'Vendor', 'Remark'].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {tisWorksFor(form.model || undefined).map((w) => {
                    const wk = form.works[w.key]
                    return (
                      <tr key={w.key}>
                        <td className="px-3 py-2 font-medium">{w.label}</td>
                        <td className="px-3 py-2">
                          <Select aria-label={`${w.label} status`} value={wk?.status ?? 'Pending'} onChange={(e: { target: { value: string } }) => setWork(w.key, { status: val(e) as TisWork['status'] })}>
                            {TIS_WORK_STATUSES.map((o) => <option key={o}>{o}</option>)}
                          </Select>
                        </td>
                        <td className="px-3 py-2"><Input aria-label={`${w.label} vendor`} value={wk?.vendor ?? ''} onChange={(e: { target: { value: string } }) => setWork(w.key, { vendor: val(e) })} /></td>
                        <td className="px-3 py-2"><Input aria-label={`${w.label} remark`} value={wk?.remark ?? ''} onChange={(e: { target: { value: string } }) => setWork(w.key, { remark: val(e) })} /></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-1 text-[11px] text-muted">Once works are recorded, TIS can be verified only when the SFR is Done and every work is Completed or N/A.</p>
          </div>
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
            { label: 'Site model', value: t?.model || '—' },
            { label: 'SFR', value: t?.sfr ? <Status s={t.sfr.status} /> : '—' },
            { label: 'SFR inspected', value: t?.sfr?.inspectedOn ? `${dDate(t.sfr.inspectedOn)}${t.sfr.inspectedBy ? ` · ${t.sfr.inspectedBy}` : ''}` : '—' },
            { label: 'TIS vendor', value: t?.sfr?.vendor || '—' },
            {
              label: 'TIS works',
              wide: true,
              value: t?.works && Object.keys(t.works).length ? (
                <span className="flex flex-wrap gap-x-4 gap-y-1">
                  {tisWorksFor(t.model).map((w) => (
                    <span key={w.key}>
                      {w.label}: <b>{t.works?.[w.key]?.status ?? 'Pending'}</b>
                      {t.works?.[w.key]?.vendor ? ` (${t.works[w.key]!.vendor})` : ''}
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
