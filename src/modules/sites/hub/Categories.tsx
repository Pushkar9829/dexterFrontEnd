// Master Data › Category masters (v2 of pages/masterdata/hub/Categories). Project type, plan, site type, settlement,
// machine, engineer and TIS masters, plus the onboarding masters (UAT 06.12.2026): states / districts / cities,
// banks / branches, CRA agencies and registered vendors. Only Super Admin / Admin can add or activate / deactivate items.
import { useMemo, useState } from 'react'
import { downloadCsv } from '@/lib/export'
import { CATEGORY_META, bulkAddCategoryItems, type CategoryItem, type CategoryKey } from '@/data/network'
import { addCategory, toggleCategory, updateCategory } from '../actions'
import { useHubRights } from '../masterdata/hub/hooks'
import { ColumnsPick, pickColumns, useColumnPick } from '@/modules/setup/workflow/shared'
import { clearDraft, getDraft, saveDraft, useDraftRestore } from '../siteMeta'
import { PickFile } from '@/ds/FileDrop'
import { PIN_ACTIONS, Badge, Button, Segmented } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { DataTable, FilterSelect, FormActions, ReadOnlyNote, TableBar, TextField, type Col } from './kit'
import { fromPaise } from '@/lib/format'
import { Panel } from '@/ds/Panel'

const EMPTY: Record<string, string> = {
  code: '',
  name: '',
  description: '',
  category: '',
  state: '',
  district: '',
  contact: '',
  mobile: '',
  email: '',
  gstin: '',
  amount: '',
}
const rupees = (paise?: number) => fromPaise(paise || null)
/** "2,00,000" / "200000.50" → paise; NaN when not a number. */
const toPaise = (v: string) => Math.round(Number(v.replace(/[,₹\s]/g, '')) * 100)
/** "uttar pradesh" → "Uttar Pradesh" (UAT 06.12 §5). */
const titleCase = (v: string) =>
  v
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/(^|[\s(/-])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase())

/**
 * 18.12.2026: `adding` / `onCloseAdd` given (System Configuration › Masters) = the add form and Upload CSV open from the
 * page's "+ Add" button, above the table; Back closes it. Without them the form stays below the table, as before.
 */
export function CategoryPanel({
  catKey,
  items,
  adding,
  onCloseAdd,
}: {
  catKey: CategoryKey
  items: CategoryItem[]
  adding?: boolean
  onCloseAdd?: () => void
}) {
  const pick = useColumnPick(`masters-${catKey}`)
  const controlled = adding !== undefined
  const toast = useToast()
  const { admin } = useHubRights()
  const meta = CATEGORY_META[catKey]
  const draftKey = `category-${catKey}`
  const isPlan = catKey === 'plans'
  const isVendor = catKey === 'vendors'
  const isCity = catKey === 'cities'
  const isPayee = catKey === 'payeeAccounts'
  const [editAmt, setEditAmt] = useState<{ code: string; v: string } | null>(null)
  const autoCode = !!meta.auto || isPlan
  const parentLabel = isCity ? 'State | District' : meta.parent
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [f, setF] = useState<Record<string, string>>(() => ({ ...EMPTY, ...getDraft(draftKey) }))
  // API mode: my draft from the server (per user), merged in once it loads.
  useDraftRestore(draftKey, true, (d) => setF((x) => ({ ...x, ...d })))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null) // 'add' or the code being toggled
  const set = (k: string, v: string) => {
    setF((x) => ({ ...x, [k]: v }))
    setErrors((x) => ({ ...x, [k]: '' }))
  }

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return items.filter(
      (i) =>
        (status === 'all' || (status === 'active' ? i.active : !i.active)) &&
        (!s || `${i.code} ${i.name} ${i.description ?? ''} ${i.category ?? ''}`.toLowerCase().includes(s)),
    )
  }, [items, q, status])

  const submit = async () => {
    if (busy) return
    const e: Record<string, string> = {}
    const code = f.code.trim().toUpperCase()
    const payeeCat = f.category.trim() || 'HPY'
    const parent = isPayee
      ? /^hpy$/i.test(payeeCat)
        ? 'HPY'
        : titleCase(payeeCat)
      : isCity
        ? f.state.trim() && f.district.trim()
          ? `${titleCase(f.state)}|${titleCase(f.district)}`
          : ''
        : meta.parent
          ? titleCase(f.category)
          : meta.withCategory
            ? f.category.trim()
            : ''
    const name = isPayee ? f.name.replace(/\s/g, '') : meta.parent || meta.auto ? titleCase(f.name) : f.name.trim()
    const amount = isPlan && f.amount.trim() ? toPaise(f.amount) : undefined
    if (!isVendor) {
      if (!code && !autoCode) e.code = `${isPlan ? 'Plan ID' : 'Code'} is required`
      else if (code && !/^[A-Z0-9-]{2,12}$/.test(code)) e.code = 'Use 2–12 letters, numbers or hyphens'
      else if (code && items.some((i) => i.code.toUpperCase() === code)) e.code = 'This code already exists'
    }
    if (!name) e.name = 'Name is required'
    else if (items.some((i) => i.name.toLowerCase() === name.toLowerCase() && (i.category ?? '').toLowerCase() === parent.toLowerCase()))
      e.name = 'This name already exists'
    if (meta.withCategory && !parent) e.category = 'Plan category is required'
    if (meta.parent && !isCity && !isPayee && !parent) e.category = `${meta.parent} is required`
    if (isCity && !f.state.trim()) e.state = 'State is required'
    if (isCity && !f.district.trim()) e.district = 'District is required'
    if (isVendor && f.mobile.trim() && !/^[6-9][0-9]{9}$/.test(f.mobile.trim())) e.mobile = 'Enter a 10-digit mobile number'
    if (isPayee && name && !/^[0-9A-Za-z]{6,20}$/.test(name)) e.name = 'Account number: 6–20 letters or digits'
    if (isPlan && amount !== undefined && !(amount >= 0)) e.amount = 'Enter the SD amount in rupees'
    if (isVendor && f.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) e.email = 'Enter a valid email'
    setErrors(e)
    if (Object.values(e).some(Boolean)) return
    setBusy('add')
    const res = await addCategory(catKey, {
      code: isVendor ? undefined : code || undefined,
      name,
      description: f.description.trim() || undefined,
      category: parent || undefined,
      ...(amount !== undefined ? { amount } : {}),
      ...(isVendor
        ? {
            contact: titleCase(f.contact) || undefined,
            mobile: f.mobile.trim() || undefined,
            email: f.email.trim() || undefined,
            gstin: f.gstin.trim().toUpperCase() || undefined,
          }
        : {}),
    })
    setBusy(null)
    if (!res.ok) return toast.error(res.error)
    void clearDraft(draftKey)
    setF(EMPTY)
    toast.success(`${meta.title} "${name}" added`)
    onCloseAdd?.()
  }

  /** CSV upload: one row per item, columns as in `meta.upload` (header row optional). */
  const upload = async (file: File) => {
    const text = await file.text()
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.split(',').map((c) => c.replace(/^"|"$/g, '').trim()))
      .filter((r) => r.some(Boolean))
    const cols = (meta.upload ?? 'Name').split(',').map((c) => c.trim().toLowerCase())
    if (lines[0] && lines[0][0]?.toLowerCase() === cols[0]) lines.shift()
    const rows = lines
      .map((r) => {
        if (cols.length === 3) return { name: titleCase(r[2] ?? ''), category: `${titleCase(r[0] ?? '')}|${titleCase(r[1] ?? '')}` }
        if (cols.length === 2) return { name: titleCase(r[1] ?? ''), category: titleCase(r[0] ?? '') }
        return { name: titleCase(r[0] ?? '') }
      })
      .filter((r) => r.name && (!('category' in r) || !(r.category ?? '').split('|').some((x) => !x)))
    if (!rows.length) return toast.error('No rows found', `Expected columns: ${meta.upload}`)
    setBusy('upload')
    try {
      const r = await bulkAddCategoryItems(catKey, rows)
      toast.success(`${r.added} added`, r.skipped ? `${r.skipped} already present — skipped` : undefined)
    } catch (err) {
      toast.error('Upload failed', (err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const saveAmount = async (i: CategoryItem) => {
    if (!editAmt) return
    const p = editAmt.v.trim() ? toPaise(editAmt.v) : 0
    if (!(p >= 0)) return toast.error('Enter the SD amount in rupees')
    setBusy(`amt-${i.code}`)
    const res = await updateCategory(catKey, i.code, { amount: p })
    setBusy(null)
    if (!res.ok) return toast.error(res.error)
    setEditAmt(null)
    toast.success(`${i.name}: SD amount ${rupees(p)}`)
  }

  const toggle = async (i: CategoryItem) => {
    if (busy) return
    setBusy(i.code)
    const res = await toggleCategory(catKey, i.code)
    setBusy(null)
    if (!res.ok) return toast.error(res.error)
    toast.success(`${i.name} ${i.active ? 'deactivated' : 'activated'}`)
  }

  const cols: Col<CategoryItem>[] = [
    { key: 'c', header: isPlan ? 'Plan ID' : 'Code', render: (i) => <span className="font-medium text-ink">{i.code}</span> },
    { key: 'n', header: isPlan ? 'Plan name' : 'Name', render: (i) => i.name },
    ...(meta.withCategory || parentLabel
      ? [
          {
            key: 'cat',
            header: meta.withCategory ? 'Plan category' : parentLabel!,
            render: (i: CategoryItem) => (i.category ?? '—').replace('|', ' › '),
          },
        ]
      : []),
    ...(isPlan
      ? [
          {
            key: 'amt',
            header: 'SD amount',
            render: (i: CategoryItem) =>
              editAmt?.code === i.code ? (
                <span className="flex items-center gap-1.5">
                  <input
                    aria-label="SD amount in rupees"
                    className="h-8 w-28 rounded-lg border border-line px-2.5 text-body tabular-nums"
                    value={editAmt.v}
                    onChange={(e) => setEditAmt({ code: i.code, v: e.target.value })}
                  />
                  <Button icon="check" size="sm" loading={busy === `amt-${i.code}`} onClick={() => void saveAmount(i)}>
                    Save
                  </Button>
                  <Button size="sm" variant="danger-outline" icon="x" onClick={() => setEditAmt(null)}>
                    Cancel
                  </Button>
                </span>
              ) : (
                <span className="flex items-center gap-2 tabular-nums">
                  {rupees(i.amount)}
                  {admin ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="edit"
                      aria-label={`Edit SD amount of ${i.name}`}
                      onClick={() => setEditAmt({ code: i.code, v: i.amount ? String(i.amount / 100) : '' })}
                    />
                  ) : null}
                </span>
              ),
          },
        ]
      : []),
    ...(isVendor
      ? [
          { key: 'v', header: 'Contact', render: (i: CategoryItem) => [i.contact, i.mobile, i.email].filter(Boolean).join(' · ') || '—' },
          { key: 'g', header: 'GSTIN', render: (i: CategoryItem) => i.gstin ?? '—' },
        ]
      : []),
    { key: 'd', header: 'Description', render: (i) => i.description ?? '—' },
    {
      key: 's',
      header: 'Status',
      render: (i) => <Badge tone={i.active ? 'success' : 'neutral'}>{i.active ? 'Active' : 'Inactive'}</Badge>,
    },
    {
      key: 'x',
      header: 'Actions',
      ...PIN_ACTIONS,
      render: (i) =>
        admin ? (
          <Button
            size="sm"
            variant={i.active ? 'danger-outline' : 'success-outline'}
            icon="power"
            loading={busy === i.code}
            disabled={!!busy}
            onClick={() => toggle(i)}
          >
            {i.active ? 'Deactivate' : 'Activate'}
          </Button>
        ) : (
          '—'
        ),
    },
  ]

  const uploadBtn =
    admin && meta.upload ? (
      <>
        <PickFile
          label="Upload CSV"
          accept=".csv,text/csv"
          busy={busy === 'upload'}
          disabled={!!busy}
          title={`CSV columns: ${meta.upload}`}
          onFiles={([f]) => void upload(f)}
        />
      </>
    ) : null
  const addPanel = (
    <Panel
      title={`Add ${meta.title}`}
      description={meta.sub}
      action={controlled ? uploadBtn : undefined}
      className={controlled ? 'ring-2 ring-brand-600/15' : ''}
    >
      {!admin ? (
        <ReadOnlyNote text="Read-only: only Super Admin / Admin can add or change category items." />
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-4">
            {isVendor ? (
              <TextField label="Vendor code" value="" disabled placeholder="Generated on save (VEN-0001 …)" />
            ) : (
              <TextField
                label={isPlan ? 'Plan ID' : 'Code'}
                required={!autoCode}
                value={f.code}
                onChange={(e: { target: { value: string } }) => set('code', e.target.value)}
                error={errors.code}
                placeholder={autoCode ? 'Blank = auto' : 'e.g. NEW'}
              />
            )}
            {isCity ? (
              <>
                <TextField
                  label="State"
                  required
                  value={f.state}
                  onChange={(e: { target: { value: string } }) => set('state', e.target.value)}
                  error={errors.state}
                />
                <TextField
                  label="District"
                  required
                  value={f.district}
                  onChange={(e: { target: { value: string } }) => set('district', e.target.value)}
                  error={errors.district}
                />
              </>
            ) : meta.parent ? (
              <TextField
                label={meta.parent}
                required={!isPayee}
                placeholder={isPayee ? 'HPY (default) or the vendor category' : undefined}
                value={f.category}
                onChange={(e: { target: { value: string } }) => set('category', e.target.value)}
                error={errors.category}
              />
            ) : null}
            <TextField
              label={isPlan ? 'Plan name' : isVendor ? 'Vendor name' : isPayee ? 'Account number' : 'Name'}
              required
              value={f.name}
              onChange={(e: { target: { value: string } }) => set('name', e.target.value)}
              error={errors.name}
            />
            {isPlan ? (
              <TextField
                label="SD amount (₹)"
                value={f.amount}
                onChange={(e: { target: { value: string } }) => set('amount', e.target.value)}
                error={errors.amount}
                placeholder="e.g. 200000"
              />
            ) : null}
            {meta.withCategory ? (
              <TextField
                label="Plan category"
                required
                value={f.category}
                onChange={(e: { target: { value: string } }) => set('category', e.target.value)}
                error={errors.category}
                placeholder="e.g. Standard / Premium"
              />
            ) : null}
            {isVendor ? (
              <>
                <TextField
                  label="Contact person"
                  value={f.contact}
                  onChange={(e: { target: { value: string } }) => set('contact', e.target.value)}
                />
                <TextField
                  label="Mobile"
                  value={f.mobile}
                  onChange={(e: { target: { value: string } }) => set('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))}
                  error={errors.mobile}
                />
                <TextField
                  label="Email"
                  value={f.email}
                  onChange={(e: { target: { value: string } }) => set('email', e.target.value)}
                  error={errors.email}
                />
                <TextField
                  label="GSTIN"
                  value={f.gstin}
                  onChange={(e: { target: { value: string } }) => set('gstin', e.target.value.toUpperCase())}
                  placeholder="Optional"
                />
              </>
            ) : null}
            <TextField
              className={meta.withCategory || meta.parent || isVendor ? '' : 'md:col-span-2'}
              label={isPayee ? 'Bank / account holder' : 'Description'}
              value={f.description}
              onChange={(e: { target: { value: string } }) => set('description', e.target.value)}
              placeholder="Optional"
            />
          </div>
          <div className="mt-5">
            <FormActions
              onDraft={async () => {
                const res = await saveDraft(draftKey, f)
                if (res.ok) toast.success('Draft saved')
                else toast.error('Draft not saved', res.error)
              }}
              onSubmit={submit}
              onBack={onCloseAdd}
              disabled={!!busy}
              submitLabel="Add item"
            />
          </div>
        </>
      )}
    </Panel>
  )

  return (
    <div className="space-y-4">
      {controlled && adding ? addPanel : null}
      <DataTable
        rows={rows}
        cols={controlled ? pickColumns(pick, cols) : cols}
        rowKey={(i) => i.code}
        toolbar={
          <TableBar
            downloadLabel="Export CSV"
            count={rows.length}
            of={items.length}
            noun={['value', 'values']}
            search={q}
            onSearch={setQ}
            placeholder={`Search ${meta.title.toLowerCase()}`}
            onDownload={() =>
              downloadCsv(
                `category-${catKey}`,
                [isPlan ? 'Plan ID' : 'Code', 'Name', ...(meta.withCategory ? ['Category'] : []), 'Description', 'Status'],
                rows.map((i) => [
                  i.code,
                  i.name,
                  ...(meta.withCategory ? [i.category ?? ''] : []),
                  i.description ?? '',
                  i.active ? 'Active' : 'Inactive',
                ]),
              )
            }
          >
            {controlled ? (
              <Segmented
                neutral
                label="Status"
                value={status}
                onChange={setStatus}
                options={[
                  { value: 'all', label: 'All', count: items.length },
                  { value: 'active', label: 'Active', count: items.filter((i) => i.active).length },
                  { value: 'inactive', label: 'Inactive', count: items.filter((i) => !i.active).length },
                ]}
              />
            ) : (
              <FilterSelect
                label="Status"
                value={status}
                onChange={setStatus}
                options={[
                  { value: 'active', label: 'Active' },
                  { value: 'inactive', label: 'Inactive' },
                ]}
              />
            )}
            {controlled ? <ColumnsPick pick={pick} /> : uploadBtn}
          </TableBar>
        }
      />
      {controlled ? null : addPanel}
    </div>
  )
}
