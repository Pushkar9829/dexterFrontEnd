// /system-configuration/company-settings: the company's own particulars (invoice bill-to block, SAC/HSN, payout debit accounts,
// payout bank list, financial years). Everyone in Finance can read them; Super Admin / Admin save (the server checks
// it too, and audits every save with before / after).
import { accessCan } from '@/lib/access'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '@/lib/api'
import { useRole } from '@/lib/rbac'
import {
  PIN_ACTIONS,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  CRISP_CARD,
  ConfirmDialog,
  CrispSection,
  DataTable,
  ErrorState,
  Field,
  Input,
  Loading,
  PageHeader,
  Select,
  Switch,
  Textarea,
} from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { MenuDetailLayout, SectionMenu } from '@/ds/kit'
import { cx } from '@/ds/cx'
import { useToast } from '@/ds/useToast'
import { fmtDateTime } from '@/lib/dates'
import {
  ACCOUNT_PURPOSES,
  GSTIN_RE,
  IFSC_RE,
  PAN_RE,
  loadCompanySettings,
  maskAccountNo,
  saveCompanySettings,
  type CompanyAccount,
  type CompanySettings,
} from './company'
import { STATES } from './lookup'
import { errText } from './lib'
import { ApprovalChainCard, PeriodsCard, ScopesCard } from './FinanceControls'
import { createStore } from '@/lib/store'
import { currentUserName } from '@/lib/auth'

// 18.12.2026: Save draft, same as Security policy — unapplied edits kept in this browser until applied or discarded.
type CsDraft = { form: CompanySettings; savedAt: string; savedBy: string } | null
const draftStore = createStore<CsDraft>('dexter.companySettingsDraft.v1', () => null)

type Errors = Record<string, string>

/** Side-menu sections (same pattern as Security policy: a click opens that section, the menu follows the scroll). */
// 18.12.2026 crisp cards: each section's colour and icon (menu + card header).
const SECTIONS = [
  { key: 'company', label: 'Company (invoice bill-to)', icon: 'building', tone: '#243d8f' },
  { key: 'sac', label: 'Invoice service code', icon: 'receipt', tone: '#243d8f' },
  { key: 'accounts', label: 'Company bank accounts', icon: 'landmark', tone: '#243d8f' },
  { key: 'banks', label: 'Bank names', icon: 'list', tone: '#243d8f' },
  { key: 'fy', label: 'Financial years', icon: 'calendar', tone: '#243d8f' },
  { key: 'chain', label: 'Finance approval chain', icon: 'listChecks', tone: '#243d8f' },
  { key: 'periods', label: 'Closed periods', icon: 'lock', tone: '#243d8f' },
  { key: 'scopes', label: 'Finance data scope', icon: 'eye', tone: '#243d8f', admin: true },
]
const TONE = Object.fromEntries(SECTIONS.map((x) => [x.key, x])) as Record<string, (typeof SECTIONS)[number]>
type Ev = React.ChangeEvent<HTMLInputElement>

/** GST state codes by state (first two digits of a GSTIN). */
const STATE_CODES: Record<string, string> = {
  'Jammu and Kashmir': '01',
  'Himachal Pradesh': '02',
  Punjab: '03',
  Chandigarh: '04',
  Uttarakhand: '05',
  Haryana: '06',
  Delhi: '07',
  Rajasthan: '08',
  'Uttar Pradesh': '09',
  Bihar: '10',
  Sikkim: '11',
  'Arunachal Pradesh': '12',
  Nagaland: '13',
  Manipur: '14',
  Mizoram: '15',
  Tripura: '16',
  Meghalaya: '17',
  Assam: '18',
  'West Bengal': '19',
  Jharkhand: '20',
  Odisha: '21',
  Chhattisgarh: '22',
  'Madhya Pradesh': '23',
  Gujarat: '24',
  'Dadra and Nagar Haveli and Daman and Diu': '26',
  Maharashtra: '27',
  Karnataka: '29',
  Goa: '30',
  Lakshadweep: '31',
  Kerala: '32',
  'Tamil Nadu': '33',
  Puducherry: '34',
  'Andaman and Nicobar Islands': '35',
  Telangana: '36',
  'Andhra Pradesh': '37',
  Ladakh: '38',
}

/** Same rules as the server (settings/routes.ts companyBody). */
export function validateCompany(s: CompanySettings): Errors {
  const e: Errors = {}
  if (s.legalName.trim().length < 2) e.legalName = 'Enter the legal company name'
  if (!GSTIN_RE.test(s.gstin)) e.gstin = 'GSTIN format 22AAAAA0000A1Z5 (15 characters)'
  if (!PAN_RE.test(s.pan)) e.pan = 'PAN format AAAAA9999A'
  if (s.state.trim().length < 2) e.state = 'Enter the state'
  if (!/^\d{2}$/.test(s.stateCode)) e.stateCode = 'State code: 2 digits'
  if (!e.gstin && !e.stateCode && s.gstin.slice(0, 2) !== s.stateCode)
    e.gstin = `GSTIN starts with ${s.gstin.slice(0, 2)}, the state code is ${s.stateCode}`
  if (!e.gstin && !e.pan && s.gstin.slice(2, 12) !== s.pan) e.pan = 'PAN must match characters 3–12 of the GSTIN'
  if (s.email && !/^\S+@\S+\.\S+$/.test(s.email)) e.email = 'Enter a valid e-mail'
  if (s.phone && !/^\+?[0-9][0-9\s-]{7,14}$/.test(s.phone)) e.phone = 'Phone: 8–15 digits'
  if (!/^\d{4,8}$/.test(s.sacCode)) e.sacCode = 'SAC / HSN: 4–8 digits'
  s.bankAccounts.forEach((a, i) => {
    if (a.accountName.trim().length < 2) e[`bankAccounts.${i}.accountName`] = 'Enter the account name'
    if (!/^\d{6,18}$/.test(a.accountNo)) e[`bankAccounts.${i}.accountNo`] = '6–18 digits'
    else if (s.bankAccounts.findIndex((x) => x.accountNo === a.accountNo) !== i) e[`bankAccounts.${i}.accountNo`] = 'Listed twice'
    if (a.ifsc && !IFSC_RE.test(a.ifsc)) e[`bankAccounts.${i}.ifsc`] = 'IFSC: 11 characters (4 letters + 7 letters or digits)'
  })
  if (!s.banks.length) e.banks = 'Keep at least one bank'
  const dupBank = s.banks.find((b, i) => s.banks.findIndex((x) => x.toLowerCase() === b.toLowerCase()) !== i)
  if (dupBank) e.banks = `${dupBank} is listed twice`
  if (s.banks.some((b) => b.trim().length < 2)) e.banks = 'Bank names need at least 2 characters'
  if (!s.fyOptions.length) e.fyOptions = 'Keep at least one financial year'
  const badFy = s.fyOptions.find((f) => !/^\d{4}-\d{2}$/.test(f) || (Number(f.slice(0, 4)) + 1) % 100 !== Number(f.slice(5)))
  if (badFy) e.fyOptions = `${badFy}: use the form 2026-27`
  else if (new Set(s.fyOptions).size !== s.fyOptions.length) e.fyOptions = 'A financial year is listed twice'
  return e
}

/** Server validation details ({ path, message }) → field errors. */
const serverErrors = (err: unknown): Errors => {
  const out: Errors = {}
  const details = err instanceof ApiError ? (err.details as { path?: string; message?: string }[] | undefined) : undefined
  if (Array.isArray(details))
    for (const d of details)
      if (d?.path) out[d.path.replace(/^bankAccounts\.(\d+)\.?/, 'bankAccounts.$1.').replace(/\.$/, '')] = d.message ?? 'Check this value'
  return out
}

const LABEL: Record<string, string> = {
  legalName: 'Legal name',
  gstin: 'GSTIN',
  pan: 'PAN',
  state: 'State',
  stateCode: 'State code',
  email: 'E-mail',
  phone: 'Phone',
  sacCode: 'SAC / HSN',
  banks: 'Bank names',
  fyOptions: 'Financial years',
}
const labelOf = (k: string) => {
  const m = /^bankAccounts\.(\d+)\.(\w+)$/.exec(k)
  return m ? `Account ${Number(m[1]) + 1} ${m[2] === 'accountNo' ? 'number' : m[2] === 'accountName' ? 'name' : m[2]}` : (LABEL[k] ?? k)
}

/** Editable list of short texts (bank names, financial years). */
function ListEditor({
  id,
  items,
  onChange,
  disabled,
  placeholder,
  upper,
}: {
  id: string
  items: string[]
  onChange: (v: string[]) => void
  disabled: boolean
  placeholder: string
  upper?: boolean
}) {
  const [draft, setDraft] = useState('')
  const add = () => {
    const v = draft.trim()
    if (!v) return
    onChange([...items, v])
    setDraft('')
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        {items.map((b, i) => (
          <span key={`${b}-${i}`} className="inline-flex items-center gap-1 rounded-md border border-line bg-sunken px-2 py-0.5 text-xs">
            {b}
            {disabled ? null : (
              <button
                type="button"
                aria-label={`Remove ${b}`}
                title="Remove"
                className="-mr-1 grid h-4 w-4 place-items-center rounded text-muted hover:bg-danger-50 hover:text-danger-700"
                onClick={() => onChange(items.filter((_, j) => j !== i))}
              >
                <Icon name="x" size={11} />
              </button>
            )}
          </span>
        ))}
        {!items.length ? <span className="text-xs text-muted">None</span> : null}
      </div>
      {disabled ? null : (
        <span className="flex gap-1.5">
          <Input
            id={id}
            className="max-w-72"
            placeholder={placeholder}
            value={draft}
            onChange={(e: Ev) => setDraft(upper ? e.target.value.toUpperCase() : e.target.value)}
            onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && (e.preventDefault(), add())}
          />
          <Button size="sm" variant="secondary" icon="plus" onClick={add} disabled={!draft.trim()}>
            Add
          </Button>
        </span>
      )}
    </div>
  )
}

export default function CompanySettingsPage() {
  const role = useRole()
  const toast = useToast()
  const canEdit = accessCan('system.company-settings', 'Edit', role === 'Super Admin' || role === 'Admin', role)
  const sections = SECTIONS.filter((x) => !('admin' in x) || canEdit)
  const [saved, setSaved] = useState<CompanySettings | null>(null)
  const [form, setForm] = useState<CompanySettings | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [errors, setErrors] = useState<Errors>({})
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [current, setCurrent] = useState(SECTIONS[0]!.key)
  const draft = draftStore.use()
  const detailRef = useRef<HTMLDivElement>(null)
  // While a menu click scrolls, the scroll spy waits so the highlight does not run through every section on the way.
  const jumping = useRef<string | null>(null)
  const go = (key: string) => {
    setCurrent(key)
    jumping.current = key
    detailRef.current?.querySelector(`#cs-sec-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  // Scroll spy: the side menu follows the section at the top of the view (wide screens scroll the detail pane, narrow ones the page).
  useEffect(() => {
    let settle: ReturnType<typeof setTimeout> | undefined
    const onScroll = (e: Event) => {
      const el = detailRef.current
      const scroller = e.target instanceof HTMLElement ? e.target : document.scrollingElement
      if (!el || !scroller || !(scroller === el || scroller.contains(el))) return
      if (jumping.current) {
        clearTimeout(settle)
        settle = setTimeout(() => (jumping.current = null), 150)
        return
      }
      const top = Math.max(scroller.getBoundingClientRect().top, 0)
      const list = SECTIONS.filter((sec) => el.querySelector(`#cs-sec-${sec.key}`))
      let next = list[0]?.key ?? SECTIONS[0]!.key
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) next = list[list.length - 1]?.key ?? next
      else
        for (const sec of list) {
          const node = el.querySelector(`#cs-sec-${sec.key}`)
          if (node && node.getBoundingClientRect().top - top <= 96) next = sec.key
        }
      setCurrent(next)
    }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      clearTimeout(settle)
      document.removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [])

  const load = (force = false) => {
    setLoadError(null)
    loadCompanySettings(force).then(
      (s) => (setSaved(s), setForm(structuredClone(draftStore.get()?.form ?? s))),
      (e: unknown) => setLoadError(errText(e)),
    )
  }
  useEffect(() => load(true), [])

  if (loadError && !form) return <ErrorState message={loadError} onRetry={() => load(true)} />
  if (!form || !saved) return <Loading />

  const dirty = JSON.stringify(form) !== JSON.stringify(saved)
  const set = <K extends keyof CompanySettings>(k: K, v: CompanySettings[K]) => setForm((f) => (f ? { ...f, [k]: v } : f))
  const setAcc = (i: number, patch: Partial<CompanyAccount>) =>
    set(
      'bankAccounts',
      form.bankAccounts.map((a, j) => (j === i ? { ...a, ...patch } : a)),
    )
  const ro = !canEdit

  const ask = () => {
    const e = validateCompany(form)
    setErrors(e)
    if (Object.keys(e).length) return toast.error('Check the highlighted fields')
    setConfirm(true)
  }
  const save = async () => {
    setBusy(true)
    try {
      const out = await saveCompanySettings(form)
      setSaved(out)
      setForm(structuredClone(out))
      draftStore.set(null)
      setErrors({})
      setConfirm(false)
      toast.success('Company settings saved')
    } catch (e) {
      setErrors(serverErrors(e))
      setConfirm(false)
      toast.error('Not saved', errText(e))
    } finally {
      setBusy(false)
    }
  }
  const saveDraft = () => {
    draftStore.set({ form: structuredClone(form), savedAt: new Date().toISOString(), savedBy: currentUserName() })
    toast.info('Draft saved', 'Not applied yet. Apply changes to put the company settings into effect.')
  }
  const discard = () => {
    draftStore.set(null)
    setForm(structuredClone(saved))
    setErrors({})
  }
  const text = (
    k: 'legalName' | 'gstin' | 'pan' | 'email' | 'phone' | 'stateCode' | 'sacCode',
    label: string,
    opts: { upper?: boolean; hint?: string; half?: boolean; required?: boolean; max?: number } = {},
  ) => (
    <Field
      label={label}
      required={opts.required}
      hint={opts.hint}
      error={errors[k]}
      htmlFor={`cs-${k}`}
      className={opts.half === false ? 'sm:col-span-2' : ''}
    >
      <Input
        id={`cs-${k}`}
        disabled={ro}
        invalid={!!errors[k]}
        maxLength={opts.max}
        value={form[k]}
        onChange={(e: Ev) => set(k, opts.upper ? e.target.value.toUpperCase().trim() : e.target.value)}
      />
    </Field>
  )

  return (
    <div data-fill data-crisp-page className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Company settings"
        meta={
          saved.updatedAt ? (
            <span className="text-xs text-muted">
              Last saved {fmtDateTime(saved.updatedAt)}
              {saved.updatedByName ? ` by ${saved.updatedByName}` : ''}
            </span>
          ) : null
        }
      />
      <div className="mb-3 flex flex-col gap-2 empty:hidden">
        {!saved.hsnConfirmed ? (
          <Alert tone="warning" title="HSN/SAC not confirmed">
            Invoices print SAC {saved.sacCode} for ATM operating services. Finance has not confirmed this code yet
            {canEdit ? ': check it, then switch on “Confirmed” and save.' : '; a Super Admin or Admin confirms it here.'}
          </Alert>
        ) : null}
        {draft && canEdit ? (
          <Alert tone="warning">
            An unapplied draft saved by {draft.savedBy} on {fmtDateTime(draft.savedAt)} is loaded in this form.
          </Alert>
        ) : null}
        {ro ? (
          <Alert tone="info" title="View only">
            Only a Super Admin or Admin can change the company settings.
          </Alert>
        ) : null}
        {Object.keys(errors).length ? (
          <Alert tone="error" title="Check these fields">
            {Object.entries(errors)
              .map(([k, m]) => `${labelOf(k)}: ${m}`)
              .join(' · ')}
          </Alert>
        ) : null}
      </div>

      <MenuDetailLayout
        detailRef={detailRef}
        menu={<SectionMenu label="Company settings sections" current={current} onSelect={go} items={sections} />}
      >
        <CrispSection tone={TONE.company.tone} icon={TONE.company.icon}>
          <Card id="cs-sec-company" className="shrink-0">
            <CardHeader
              title="Company (invoice bill-to)"
              description="Printed as the invoice recipient on franchise GST invoices; the GSTIN is the e-invoice buyer."
            />
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 p-4 sm:grid-cols-2">
              {text('legalName', 'Legal company name', { required: true, half: false, max: 160 })}
              <Field label="Address" hint="As per GST registration" htmlFor="cs-address" className="sm:col-span-2">
                <Textarea
                  id="cs-address"
                  rows={2}
                  maxLength={500}
                  disabled={ro}
                  value={form.address}
                  onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => set('address', e.target.value)}
                />
              </Field>
              {text('gstin', 'GSTIN', { upper: true, required: true, max: 15, hint: '15 characters; starts with the state code' })}
              {text('pan', 'PAN', { upper: true, required: true, max: 10, hint: 'Characters 3–12 of the GSTIN' })}
              <Field label="State" required error={errors.state} htmlFor="cs-state">
                <Select
                  id="cs-state"
                  disabled={ro}
                  invalid={!!errors.state}
                  value={form.state}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setForm((f) => (f ? { ...f, state: e.target.value, stateCode: STATE_CODES[e.target.value] ?? f.stateCode } : f))
                  }
                >
                  <option value="">Select</option>
                  {form.state && !STATES.includes(form.state) ? <option value={form.state}>{form.state}</option> : null}
                  {STATES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </Select>
              </Field>
              {text('stateCode', 'State code', { required: true, max: 2, hint: 'Filled from the state' })}
              {text('email', 'Contact e-mail', { max: 120 })}
              {text('phone', 'Contact phone', { max: 16 })}
            </div>
          </Card>
        </CrispSection>

        <CrispSection tone={TONE.sac.tone} icon={TONE.sac.icon}>
          <Card id="cs-sec-sac" className="shrink-0">
            <CardHeader title="Invoice service code" description="SAC / HSN printed on the invoice line for ATM operating services." />
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 p-4 sm:grid-cols-2">
              {text('sacCode', 'SAC / HSN code', { required: true, max: 8 })}
              <Field
                label="Confirmed by finance"
                htmlFor="cs-hsn"
                hint={form.hsnConfirmed ? 'Confirmed' : 'Not confirmed: a warning shows until it is'}
              >
                <span className="flex h-8 items-center gap-2 text-body">
                  <Switch
                    id="cs-hsn"
                    disabled={ro}
                    checked={form.hsnConfirmed}
                    onChange={(c: boolean) => set('hsnConfirmed', c)}
                    label="Confirmed by finance"
                  />
                  {form.hsnConfirmed ? <Badge tone="success">Confirmed</Badge> : <Badge tone="warning">Not confirmed</Badge>}
                </span>
              </Field>
            </div>
          </Card>
        </CrispSection>

        <CrispSection tone={TONE.accounts.tone} icon={TONE.accounts.icon}>
          <Card id="cs-sec-accounts" className="shrink-0 overflow-hidden">
            <CardHeader
              title="Company bank accounts"
              description="Payout runs are released from these accounts (payout-source accounts are offered first). Numbers show masked outside this page."
              action={
                ro ? null : (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="plus"
                    disabled={form.bankAccounts.length >= 20}
                    onClick={() =>
                      set('bankAccounts', [
                        ...form.bankAccounts,
                        { bank: '', accountName: '', accountNo: '', ifsc: '', purpose: 'Payout source' },
                      ])
                    }
                  >
                    Add account
                  </Button>
                )
              }
            />
            <DataTable
              rows={form.bankAccounts.map((a, i) => ({ a, i }))}
              rowKey={(r: { i: number }) => String(r.i)}
              minWidth={860}
              empty={<p className="p-4 text-body text-muted">No company accounts. Payout runs cannot be released without one.</p>}
              columns={[
                {
                  key: 'name',
                  header: 'Account name',
                  cell: ({ a, i }: { a: CompanyAccount; i: number }) => (
                    <Input
                      aria-label={`Account ${i + 1} name`}
                      disabled={ro}
                      invalid={!!errors[`bankAccounts.${i}.accountName`]}
                      value={a.accountName}
                      maxLength={80}
                      onChange={(e: Ev) => setAcc(i, { accountName: e.target.value })}
                    />
                  ),
                },
                {
                  key: 'bank',
                  header: 'Bank',
                  cell: ({ a, i }: { a: CompanyAccount; i: number }) => (
                    <Select
                      aria-label={`Account ${i + 1} bank`}
                      disabled={ro}
                      value={a.bank}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setAcc(i, { bank: e.target.value })}
                    >
                      <option value="">Not set</option>
                      {a.bank && !form.banks.includes(a.bank) ? <option value={a.bank}>{a.bank}</option> : null}
                      {form.banks.map((b) => (
                        <option key={b}>{b}</option>
                      ))}
                    </Select>
                  ),
                },
                {
                  key: 'no',
                  header: 'Account number',
                  cell: ({ a, i }: { a: CompanyAccount; i: number }) =>
                    ro ? (
                      <span className="font-mono text-body">{a.maskedAccountNo ?? maskAccountNo(a.accountNo)}</span>
                    ) : (
                      <Input
                        aria-label={`Account ${i + 1} number`}
                        className="font-mono"
                        inputMode="numeric"
                        invalid={!!errors[`bankAccounts.${i}.accountNo`]}
                        value={a.accountNo}
                        maxLength={18}
                        onChange={(e: Ev) => setAcc(i, { accountNo: e.target.value.replace(/\D/g, '') })}
                      />
                    ),
                },
                {
                  key: 'ifsc',
                  header: 'IFSC',
                  cell: ({ a, i }: { a: CompanyAccount; i: number }) => (
                    <Input
                      aria-label={`Account ${i + 1} IFSC`}
                      className="font-mono"
                      disabled={ro}
                      invalid={!!errors[`bankAccounts.${i}.ifsc`]}
                      value={a.ifsc}
                      maxLength={11}
                      onChange={(e: Ev) => setAcc(i, { ifsc: e.target.value.toUpperCase().trim() })}
                    />
                  ),
                },
                {
                  key: 'purpose',
                  header: 'Purpose',
                  cell: ({ a, i }: { a: CompanyAccount; i: number }) => (
                    <Select
                      aria-label={`Account ${i + 1} purpose`}
                      disabled={ro}
                      value={a.purpose}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setAcc(i, { purpose: e.target.value as CompanyAccount['purpose'] })
                      }
                    >
                      {ACCOUNT_PURPOSES.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </Select>
                  ),
                },
                ...(ro
                  ? []
                  : [
                      {
                        key: 'rm',
                        header: 'Actions',
                        ...PIN_ACTIONS,
                        align: 'right' as const,
                        cell: ({ i }: { i: number }) => (
                          <Button
                            size="icon-sm"
                            variant="danger-outline"
                            icon="trash"
                            aria-label={`Remove account ${i + 1}`}
                            onClick={() =>
                              set(
                                'bankAccounts',
                                form.bankAccounts.filter((_, j) => j !== i),
                              )
                            }
                          />
                        ),
                      },
                    ]),
              ]}
            />
          </Card>
        </CrispSection>

        <CrispSection tone={TONE.banks.tone} icon={TONE.banks.icon}>
          <Card id="cs-sec-banks" className="shrink-0">
            <CardHeader title="Bank names" description="Choices for beneficiary bank fields in payouts." />
            <div className="p-4">
              <Field label="Banks" error={errors.banks} htmlFor="cs-banks">
                <ListEditor
                  id="cs-banks"
                  items={form.banks}
                  disabled={ro}
                  placeholder="Add a bank name"
                  onChange={(v) => set('banks', v)}
                />
              </Field>
            </div>
          </Card>
        </CrispSection>
        <CrispSection tone={TONE.fy.tone} icon={TONE.fy.icon}>
          <Card id="cs-sec-fy" className="shrink-0">
            <CardHeader title="Financial years" description="Financial-year choices on payout screens." />
            <div className="p-4">
              <Field label="Financial years" error={errors.fyOptions} hint="Form 2026-27" htmlFor="cs-fy">
                <ListEditor
                  id="cs-fy"
                  items={form.fyOptions}
                  disabled={ro}
                  placeholder="2028-29"
                  onChange={(v) => set('fyOptions', [...v].sort())}
                />
              </Field>
            </div>
          </Card>
        </CrispSection>
        <CrispSection tone={TONE.chain.tone} icon={TONE.chain.icon}>
          <ApprovalChainCard id="cs-sec-chain" />
        </CrispSection>
        <CrispSection tone={TONE.periods.tone} icon={TONE.periods.icon}>
          <PeriodsCard id="cs-sec-periods" />
        </CrispSection>
        {canEdit ? (
          <CrispSection tone={TONE.scopes.tone} icon={TONE.scopes.icon}>
            <ScopesCard id="cs-sec-scopes" />
          </CrispSection>
        ) : null}
        {/* Room after the last section so every section can scroll to the top (the side menu follows the top section). */}
        <div aria-hidden className="hidden shrink-0 lg:block" style={{ height: 'max(0px, calc(100vh - 460px))' }} />
        {/* 18.12.2026: Discard / Save moved from the header to a bar pinned at the bottom, as on Security policy. */}
        {canEdit ? (
          <Card className={cx('sticky bottom-0 z-10 shrink-0', CRISP_CARD)}>
            <div className="flex flex-wrap items-center gap-3 px-4 py-3">
              <p className="min-w-0 flex-1 text-label text-muted">{dirty ? 'You have unapplied changes.' : 'No unapplied changes.'}</p>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button variant="danger-outline" icon="x" disabled={(!dirty && !draft) || busy} onClick={discard}>
                  Discard changes
                </Button>
                <Button icon="file" disabled={!dirty || busy} onClick={saveDraft} variant="brand-outline">
                  Save draft
                </Button>
                <Button icon="check" disabled={!dirty} loading={busy} onClick={ask}>
                  Apply changes
                </Button>
              </div>
            </div>
          </Card>
        ) : null}
      </MenuDetailLayout>

      <ConfirmDialog
        open={confirm}
        title="Save company settings?"
        description="These values are used on printed invoices, e-invoices and payout releases from now on. The change is audited with the old and new values."
        confirmLabel="Save settings"
        tone="primary"
        busy={busy}
        onClose={() => setConfirm(false)}
        onConfirm={() => void save()}
      />
    </div>
  )
}
