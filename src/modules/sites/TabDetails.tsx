// Site record › Details: basic and site details and Admin-defined custom fields (investment section removed 07.12)
// (three tabs in the current Site Profile). Same validation, audit text and updateSite calls.
import { useState } from 'react'
import { STATES } from '@/data/applications'
import { updateSite, useCategories, type Site } from '@/data/network'
import { PIN_RE, useSiteMaster } from './masterdata/sites/siteData'
import { apiEnabled } from '@/lib/api'
import { Button, Field, Input, Select, Textarea } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { saveSite } from './actions'
import { FundingChangePanel } from '@/modules/operations/FundingChangePanel'
import { saveCustomValues, useSiteMetaLoad } from './siteMeta'
import { Status, Val } from './lib'
import { Panel } from '@/ds/Panel'
import { Facts } from '@/ds/Facts'

type BasicForm = Pick<
  Site,
  'projectId' | 'projectType' | 'plan' | 'siteType' | 'machineType' | 'location' | 'address' | 'state' | 'district' | 'pin'
> & { modelNo: string }
/** Optional basic fields (Sumit 8d8afe2 "Model No."). */
const OPTIONAL_BASIC: (keyof BasicForm)[] = ['modelNo']
const BASIC_LABEL: Record<keyof BasicForm, string> = {
  projectId: 'Project ID',
  projectType: 'Project Type',
  plan: 'Plan',
  siteType: 'Site Type',
  machineType: 'Machine Type',
  modelNo: 'Model No.',
  location: 'Location',
  address: 'Address',
  state: 'State',
  district: 'District',
  pin: 'PIN Code',
}
const FIELD_LABEL: Record<keyof BasicForm, string> = {
  projectId: 'Project ID',
  projectType: 'Project type',
  plan: 'Plan',
  siteType: 'Funding model',
  machineType: 'Machine type',
  modelNo: 'Model No.',
  location: 'Location',
  address: 'Address',
  state: 'State',
  district: 'District',
  pin: 'PIN code',
}
const basicOf = (s: Site): BasicForm => ({
  projectId: s.projectId,
  projectType: s.projectType,
  plan: s.plan,
  siteType: s.siteType,
  machineType: s.machineType,
  modelNo: s.modelNo ?? '',
  location: s.location,
  address: s.address,
  state: s.state,
  district: s.district,
  pin: s.pin,
})

export function DetailsTab({
  site,
  editBasic,
  editCustom,
  showCustom,
  readOnly = false,
}: {
  site: Site
  editBasic: boolean
  editCustom: boolean
  showCustom: boolean
  readOnly?: boolean
}) {
  return (
    <div className="space-y-4">
      <BasicPanel site={site} edit={editBasic} />
      {apiEnabled && !readOnly ? <FundingChangePanel siteId={site.siteId} siteType={site.siteType} /> : null}
      {showCustom ? <CustomPanel site={site} edit={editCustom} /> : null}
    </div>
  )
}

function BasicPanel({ site, edit }: { site: Site; edit: boolean }) {
  const cats = useCategories()
  const toast = useToast()
  const [form, setForm] = useState<BasicForm | null>(null)
  const [errors, setErrors] = useState<Partial<Record<keyof BasicForm, string>>>({})
  const [busy, setBusy] = useState(false)
  const opts = (k: 'projectTypes' | 'plans' | 'machineTypes', cur: string) => [
    ...new Set([...cats[k].filter((c) => c.active).map((c) => c.name), cur].filter(Boolean)),
  ]
  const siteTypeOpts = [...new Set([...cats.siteTypes.filter((c) => c.active).map((c) => c.code), site.siteType].filter(Boolean))]

  const save = async () => {
    if (!form || busy) return
    const e: typeof errors = {}
    ;(Object.keys(BASIC_LABEL) as (keyof BasicForm)[]).forEach((k) => {
      if (!OPTIONAL_BASIC.includes(k) && !String(form[k]).trim())
        e[k] = `Enter the ${FIELD_LABEL[k].replace(/^[A-Z][a-z]/, (m) => m.toLowerCase())}.`
    })
    if (form.pin && !PIN_RE.test(form.pin)) e.pin = 'Enter all 6 digits of the PIN code.'
    setErrors(e)
    if (Object.keys(e).length) return
    const before = basicOf(site)
    const changed = (Object.keys(BASIC_LABEL) as (keyof BasicForm)[]).filter((k) => before[k] !== form[k].trim())
    if (!changed.length) {
      setForm(null)
      return toast.info('No changes to save')
    }
    const patch: Partial<Site> = {}
    changed.forEach((k) => {
      patch[k] = form[k].trim()
    })
    setBusy(true)
    const res = await saveSite(site.siteId, patch, {
      action: 'Basic / site details updated',
      before: changed.map((k) => `${BASIC_LABEL[k]}: ${before[k] || '—'}`).join('; '),
      after: changed.map((k) => `${BASIC_LABEL[k]}: ${form[k].trim()}`).join('; '),
    })
    setBusy(false)
    if (!res.ok) return toast.error(res.error)
    setForm(null)
    toast.success('Site details saved')
  }
  const ctl = (k: keyof BasicForm) => ({
    id: `b-${k}`,
    value: form?.[k] ?? '',
    invalid: !!errors[k],
    onChange: (e: { target: { value: string } }) => {
      const v = k === 'pin' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value
      setForm((x) => (x ? { ...x, [k]: v } : x))
      setErrors((x) => ({ ...x, [k]: undefined }))
    },
  })
  const fld = (k: keyof BasicForm) => ({
    label: FIELD_LABEL[k],
    required: !OPTIONAL_BASIC.includes(k),
    error: errors[k],
    htmlFor: `b-${k}`,
  })
  const options = (xs: string[]) =>
    xs.map((x) => (
      <option key={x} value={x}>
        {x}
      </option>
    ))

  return (
    <Panel
      flush
      title="Basic and site details"
      icon="atm"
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
            <Button size="sm" variant="edit-outline" icon="edit" onClick={() => setForm(basicOf(site))}>
              Edit
            </Button>
          )
        ) : null
      }
    >
      {form ? (
        <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Site ID" hint="Site ID cannot be changed">
            <Input value={site.siteId} disabled readOnly />
          </Field>
          <Field label="ATM ID" hint="ATM ID is the base key">
            <Input value={site.atmId} disabled readOnly />
          </Field>
          <Field {...fld('projectId')}>
            <Input {...ctl('projectId')} />
          </Field>
          <Field {...fld('projectType')}>
            <Select {...ctl('projectType')}>
              <option value="">Choose</option>
              {options(opts('projectTypes', site.projectType))}
            </Select>
          </Field>
          <Field {...fld('plan')}>
            <Select {...ctl('plan')}>
              <option value="">Choose</option>
              {options(opts('plans', site.plan))}
            </Select>
          </Field>
          <Field {...fld('siteType')} hint={apiEnabled ? 'Changed through a funding-model change request (below)' : undefined}>
            <Select {...ctl('siteType')} disabled={apiEnabled}>
              <option value="">Choose</option>
              {options(siteTypeOpts)}
            </Select>
          </Field>
          <Field {...fld('machineType')}>
            <Select {...ctl('machineType')}>
              <option value="">Choose</option>
              {options(opts('machineTypes', site.machineType))}
            </Select>
          </Field>
          <Field {...fld('modelNo')}>
            <Input {...ctl('modelNo')} className="font-mono" placeholder="e.g. HYN0108947" />
          </Field>
          <Field {...fld('location')}>
            <Input {...ctl('location')} />
          </Field>
          <Field {...fld('state')}>
            <Select {...ctl('state')}>
              <option value="">Choose</option>
              {options([...new Set([...STATES, site.state].filter(Boolean))])}
            </Select>
          </Field>
          <Field {...fld('district')}>
            <Input {...ctl('district')} />
          </Field>
          <Field {...fld('pin')}>
            <Input {...ctl('pin')} inputMode="numeric" />
          </Field>
          <Field {...fld('address')} className="sm:col-span-2 lg:col-span-4">
            <Textarea {...ctl('address')} />
          </Field>
        </div>
      ) : (
        <Facts
          items={[
            { label: 'Site ID', value: site.siteId },
            { label: 'ATM ID', value: site.atmId || 'Pending (Tech live)' },
            { label: 'Project ID', value: <Val v={site.projectId} /> },
            { label: 'Project type', value: <Val v={site.projectType} /> },
            { label: 'Plan', value: <Val v={site.plan} /> },
            // funding model (FFM default until Finance changes it — the registration asks none) + registration shop format
            {
              label: 'Funding model',
              value: (
                <Val
                  v={
                    site.siteType
                      ? `${site.siteType}${(site as { siteTypeDefaulted?: boolean }).siteTypeDefaulted ? ' (default)' : ''}`
                      : ''
                  }
                />
              ),
            },
            { label: 'Shop format', value: <Val v={(site as { shopFormat?: string }).shopFormat} /> },
            { label: 'ATM machine type', value: <Val v={site.machineType} /> },
            { label: 'Model No.', value: <Val v={site.modelNo} /> },
            { label: 'Installation', value: <Status s={site.installation} /> },
            { label: 'Location', value: <Val v={site.location} /> },
            { label: 'State', value: <Val v={site.state} /> },
            { label: 'District', value: <Val v={site.district} /> },
            { label: 'PIN code', value: <Val v={site.pin} /> },
            { label: 'Address', value: <Val v={site.address} />, wide: true },
            { label: 'Operational', value: site.operational ? 'Yes' : 'No' },
            { label: 'Monthly transactions', value: <span className="tabular-nums">{site.monthlyTxns.toLocaleString('en-IN')}</span> },
          ]}
        />
      )}
    </Panel>
  )
}

function CustomPanel({ site, edit }: { site: Site; edit: boolean }) {
  const sm = useSiteMaster()
  const toast = useToast()
  const current = sm.values[site.siteId] ?? {}
  const [form, setForm] = useState<Record<string, string> | null>(null)
  const [busy, setBusy] = useState(false)
  const meta = useSiteMetaLoad() // API mode: fields + values from /site-meta
  const save = async () => {
    if (!form || busy) return
    const changed = sm.custom.filter((c) => (current[c.key] ?? '') !== (form[c.key] ?? '').trim())
    if (!changed.length) {
      setForm(null)
      return toast.info('No changes to save')
    }
    const next = { ...current }
    changed.forEach((c) => {
      next[c.key] = (form[c.key] ?? '').trim()
    })
    setBusy(true)
    // API mode: PUT /site-meta/values/:siteId (only the changed fields; the server audits). Local demo: browser store.
    const res = await saveCustomValues(site.siteId, apiEnabled ? Object.fromEntries(changed.map((c) => [c.key, next[c.key]])) : next)
    setBusy(false)
    if (!res.ok) return toast.error('Custom fields not saved', res.error)
    if (!apiEnabled)
      updateSite(
        site.siteId,
        {},
        {
          action: 'Custom fields updated',
          before: changed.map((c) => `${c.label}: ${current[c.key] || '—'}`).join('; '),
          after: changed.map((c) => `${c.label}: ${next[c.key] || '—'}`).join('; '),
        },
      )
    setForm(null)
    toast.success('Custom fields saved')
  }
  return (
    <Panel
      flush
      title="Custom fields"
      icon="layers"
      action={
        edit && sm.custom.length > 0 ? (
          form ? (
            <>
              <Button size="sm" variant="danger-outline" icon="x" disabled={busy} onClick={() => setForm(null)}>
                Cancel
              </Button>
              <Button size="sm" icon="check" loading={busy} disabled={busy} onClick={() => void save()}>
                Save
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="edit-outline"
              icon="edit"
              onClick={() => setForm(Object.fromEntries(sm.custom.map((c) => [c.key, current[c.key] ?? ''])))}
            >
              Edit
            </Button>
          )
        ) : null
      }
    >
      {meta.error ? <p className="px-4 pt-3 text-label text-danger-700">Could not load custom fields: {meta.error}</p> : null}
      {sm.custom.length === 0 ? (
        <p className="px-4 py-3 text-body text-muted">No custom fields yet. Super Admin and Admin can add them from Sites › Columns.</p>
      ) : form ? (
        <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
          {sm.custom.map((c) => (
            <Field key={c.key} label={c.label} htmlFor={`cf-${c.key}`}>
              <Input
                id={`cf-${c.key}`}
                value={form[c.key] ?? ''}
                onChange={(e: { target: { value: string } }) => setForm((x) => (x ? { ...x, [c.key]: e.target.value } : x))}
              />
            </Field>
          ))}
        </div>
      ) : (
        <Facts items={sm.custom.map((c) => ({ label: c.label, value: <Val v={current[c.key]} /> }))} />
      )}
    </Panel>
  )
}
