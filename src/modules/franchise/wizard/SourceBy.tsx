// UAT 06.12.2026 §12 — "Source By": Employee (searchable, with employee code) or Vendor (only registered vendors,
// each with a unique generated vendor code; a new vendor can be registered from here). Stores the display name in
// `sourcedBy` (as before), plus `sourcedByType` and `sourcedByCode`.
import { accessCan } from '@/lib/access'
import { useState } from 'react'
import { apiEnabled } from '@/lib/api'
import { SEED_EMPLOYEES } from '@/data/employees'
import { addCategoryItem, useCategories } from '@/data/network'
import { useRole } from '@/lib/rbac'
import { Button, Field, Input, Modal } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useEmployees } from '@/modules/finance/lookup'
import { Pills } from '../portability'
import { ComboBox, capWords, lbl, type ComboOpt, type Ctx } from './fields'

/** Active employees as picker options (API: /employees/picker; mock: the seed list). */
export function useEmployeeOptions(): ComboOpt[] {
  const api = useEmployees()
  if (!apiEnabled)
    return SEED_EMPLOYEES.map((e) => ({ value: e.employeeCode || e.id, label: e.fullName || e.employeeCode, sub: e.employeeCode }))
  return (api.data ?? []).map((e) => ({
    value: e.employeeId,
    label: e.name,
    sub: [e.employeeId, e.designation].filter(Boolean).join(' · '),
  }))
}

/** Registered, active vendors as picker options (value = vendor code). */
export function useVendorOptions(): ComboOpt[] {
  const cats = useCategories() as unknown as { vendors?: { code: string; name: string; active: boolean }[] }
  return (cats.vendors ?? []).filter((v) => v.active).map((v) => ({ value: v.code, label: v.name, sub: v.code }))
}

/** Employee / Vendor picker. `typeKey` / `nameKey` / `codeKey` name the form fields it writes. */
export function SourcePicker({
  c,
  label,
  num,
  typeKey,
  nameKey,
  codeKey,
  req,
  className,
  fixedType,
  hint,
}: {
  c: Ctx
  label: string
  num?: number | string
  /** Omit with `fixedType` (no Employee / Vendor toggle). */
  typeKey?: 'sourcedByType'
  fixedType?: 'Employee' | 'Vendor'
  hint?: string
  nameKey: 'sourcedBy' | 'referredBy'
  codeKey: 'sourcedByCode' | 'referredByCode'
  req?: boolean
  className?: string
}) {
  const f = c.form as unknown as Record<string, string | undefined>
  const type = fixedType ?? (((typeKey && f[typeKey]) as 'Employee' | 'Vendor' | '') || 'Employee')
  const employees = useEmployeeOptions()
  const vendors = useVendorOptions()
  const [register, setRegister] = useState<string | null>(null)
  const role = useRole()
  const canRegister = accessCan('system.setup', 'Create', role === 'Super Admin' || role === 'Admin', role) // register a new employee / vendor source
  const options = type === 'Employee' ? employees : vendors
  const err = c.errors[nameKey]
  const pick = (code: string, o?: ComboOpt) => {
    const name = o && typeof o !== 'string' ? (o.label ?? o.value) : code
    c.set({ [nameKey]: name, [codeKey]: o ? code : '' } as never)
  }
  return (
    <div className={className}>
      <Field label={lbl(num, label)} required={req} error={err} hint={hint} htmlFor={`wz-${nameKey}`}>
        <div className="space-y-2">
          {typeKey && !fixedType ? (
            <Pills
              options={['Employee', 'Vendor'] as const}
              value={type}
              disabled={c.readOnly}
              onChange={(v) => c.set({ [typeKey]: v, [nameKey]: '', [codeKey]: '' } as never)}
            />
          ) : null}
          <ComboBox
            id={`wz-${nameKey}`}
            value={f[codeKey] || f[nameKey] || ''}
            options={options}
            disabled={c.readOnly}
            invalid={!!err}
            ph={type === 'Employee' ? 'Search employee name or code' : 'Search registered vendor'}
            emptyText={type === 'Employee' ? 'No employee found' : 'No registered vendor found'}
            onChange={pick}
            footer={
              type === 'Vendor' && canRegister
                ? (close, q) => (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="plus"
                      onClick={() => {
                        close()
                        setRegister(capWords(q.trim()))
                      }}
                    >
                      Register a new vendor
                    </Button>
                  )
                : undefined
            }
          />
          {f[codeKey] ? (
            <p className="text-caption text-muted">
              {type === 'Employee' ? 'Employee code' : 'Vendor code'}: <span className="font-medium text-ink">{f[codeKey]}</span>
            </p>
          ) : null}
          {type === 'Vendor' && !vendors.length && !c.readOnly ? (
            <p className="text-caption text-muted">
              No vendors registered yet
              {canRegister
                ? ' — use "Register a new vendor" in the list.'
                : '. Ask an Admin to register the vendor in Master Data › Category masters › Vendors.'}
            </p>
          ) : null}
        </div>
      </Field>
      {register !== null ? (
        <RegisterVendor
          initial={register}
          onClose={() => setRegister(null)}
          onSaved={(code, name) => {
            c.set({ ...(typeKey ? { [typeKey]: 'Vendor' } : {}), [nameKey]: name, [codeKey]: code } as never)
            setRegister(null)
          }}
        />
      ) : null}
    </div>
  )
}

function RegisterVendor({
  initial,
  onClose,
  onSaved,
}: {
  initial: string
  onClose: () => void
  onSaved: (code: string, name: string) => void
}) {
  const toast = useToast()
  const [f, setF] = useState({ name: initial, contact: '', mobile: '', email: '', gstin: '' })
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const e: Record<string, string> = {}
    if (!f.name.trim()) e.name = 'Vendor name is required'
    if (f.mobile && !/^[6-9][0-9]{9}$/.test(f.mobile)) e.mobile = 'Enter a 10-digit mobile number'
    if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) e.email = 'Enter a valid email'
    if (f.gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(f.gstin)) e.gstin = 'Enter a valid 15-character GSTIN'
    setErr(e)
    if (Object.keys(e).length) return
    setBusy(true)
    const it = await addCategoryItem('vendors', {
      name: f.name.trim(),
      contact: f.contact.trim() || undefined,
      mobile: f.mobile || undefined,
      email: f.email.trim() || undefined,
      gstin: f.gstin || undefined,
    })
    setBusy(false)
    if (!it) return
    toast.success('Vendor registered', `${it.name} · ${it.code}`)
    onSaved(it.code, it.name)
  }
  const row = (k: keyof typeof f, label: string, ph?: string, req?: boolean, map: (v: string) => string = (v) => v) => (
    <Field label={label} required={req} error={err[k]} htmlFor={`ven-${k}`}>
      <Input
        id={`ven-${k}`}
        value={f[k]}
        placeholder={ph}
        invalid={!!err[k]}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: map(e.target.value) }))}
      />
    </Field>
  )
  return (
    <Modal
      title="Register a vendor"
      description="Only registered vendors can be chosen as the source. A unique vendor code (VEN-0001 …) is generated."
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy}>
            Register vendor
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">{row('name', 'Vendor name', 'e.g. Shree Sai Associates', true, capWords)}</div>
        {row('contact', 'Contact person', 'Optional', false, capWords)}
        {row('mobile', 'Mobile', '10-digit mobile', false, (v) => v.replace(/\D/g, '').slice(0, 10))}
        {row('email', 'Email', 'Optional')}
        {row('gstin', 'GSTIN', 'Optional', false, (v) => v.toUpperCase().slice(0, 15))}
      </div>
    </Modal>
  )
}
