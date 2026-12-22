// /finance/business-model/categories: BM site category master. Same as the current screen: search, business
// model and status filters, CSV, add / edit (Create or Edit right) in a dialog with auto code, duplicate-name and
// franchise-name checks, required heads / share rule / effective date, draft for new categories; activate /
// deactivate (blocked while active BM sites use it); pending partner-share rule note; franchise categories read-only.
// In API mode success is shown only after the server accepted the change.
import { useMemo, useState } from 'react'
import { toast } from '@/lib/toast'
import { apiCategoryStatus, apiEnabled, apiSaveCategory } from '@/data/payoutApi'
import { downloadCsv } from '@/lib/export'
import { can, useRole } from '@/lib/rbac'
import {
  EXPENSE_HEADS,
  businessStore,
  logPayout,
  useBusiness,
  useFinanceRules,
  type BmCategory,
  type FranchiseCategory,
} from '@/data/payout'
import { clearDraft, getDraft, saveDraft, touchMeta } from './business/bmStore'
import { StatusBadge } from '@/ds/StatusBadge'
import { PIN_ACTIONS, Badge, Button, Card, DataTable, EmptyState, Field, Input, Modal, Pagination, Select, Textarea } from '@/ds/ui'
import { BmFrame } from './bm'
import { dateOnly, type SelectEvent, NoteLine } from './shared'
import { Tabs } from '@/ds/kit'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { FIn, FSel } from './table'
import { useMasterOptions } from '@/lib/masters'
import { currentUserName } from '@/lib/auth'

const SHARE_RULES = [
  'None',
  'As per agreement',
  'Fixed amount per month',
  'Percentage of gross payout',
  'Percentage of post-rent payout',
  'Percentage of post-expense profit',
]
type Form = BmCategory
const blank = (code: string): Form => ({
  code,
  name: '',
  businessModel: '',
  description: '',
  applicablePayout: true,
  expenseRules: [...EXPENSE_HEADS],
  partnerShareRule: '',
  effectiveFrom: '',
  status: 'Active',
})

export default function BmCategories() {
  useRole()
  const b = useBusiness()
  const rules = useFinanceRules()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [model, setModel] = useState('')
  const [view, setView] = useState<'bm' | 'fr'>('bm')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [frPage, setFrPage] = useState(1)
  const [edit, setEdit] = useState<{ form: Form; isNew: boolean } | null>(null)
  const [busy, setBusy] = useState('')
  const canEdit = can('Create') || can('Edit')

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return b.bmCategories.filter(
      (c) =>
        (!status || c.status === status) &&
        (!model || c.businessModel === model) &&
        (!s || `${c.code} ${c.name} ${c.description} ${c.businessModel}`.toLowerCase().includes(s)),
    )
  }, [b.bmCategories, q, status, model])
  const models = useMemo(() => [...new Set(b.bmCategories.map((c) => c.businessModel))], [b.bmCategories])
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = Boolean(q || status || model)

  const nextCode = () =>
    `BMC-${String(b.bmCategories.reduce((m, c) => Math.max(m, Number(c.code.replace(/\D/g, '')) || 0), 0) + 1).padStart(2, '0')}`
  const openNew = () => setEdit({ form: getDraft<Form>('category-new') ?? blank(nextCode()), isNew: true })

  const toggle = async (c: BmCategory) => {
    const inUse = b.bmSites.filter((s) => s.category === c.code && s.status === 'Active').length
    if (c.status === 'Active' && inUse) {
      toast(`${c.code} is used by ${inUse} active BM site(s) — remap them before deactivating`, 'error')
      return
    }
    const to = c.status === 'Active' ? 'Inactive' : 'Active'
    businessStore.set((s) => ({ ...s, bmCategories: s.bmCategories.map((x) => (x.code === c.code ? { ...x, status: to } : x)) }))
    touchMeta('categoryMeta', c.code, `Status → ${to}`)
    logPayout({ by: currentUserName(), area: 'BM Category Master', ref: c.code, action: `Status changed to ${to}` })
    if (apiEnabled) {
      setBusy(c.code)
      const ok = await apiCategoryStatus(c.code, to)
      setBusy('')
      if (!ok) return
    }
    toast(`${c.code} is now ${to}`)
  }
  const download = () =>
    downloadCsv(
      'bm_category_master',
      [
        'Code',
        'Name',
        'Business Model',
        'Description',
        'Applicable Payout',
        'Expense Heads',
        'Partner Share Rule',
        'Effective From',
        'Status',
      ],
      rows.map((r) => [
        r.code,
        r.name,
        r.businessModel,
        r.description,
        r.applicablePayout ? 'Yes' : 'No',
        r.expenseRules.join(' | '),
        r.partnerShareRule,
        r.effectiveFrom,
        r.status,
      ]),
    )

  return (
    <BmFrame
      current="categories"
      fill
      title="BM site categories"
      meta={<Badge>{b.bmCategories.length} categories</Badge>}
      sub="Separate category master for Business Model sites. Franchise and BM categories never share a mapping."
      actions={
        canEdit ? (
          <Button size="sm" icon="plus" onClick={openNew}>
            Add BM category
          </Button>
        ) : null
      }
    >
      {rules.partnerShareBasis === null ? (
        <NoteLine
          className=""
          tone="warning"
          text="Partner share basis is a pending Finance decision. Categories record the agreed rule text; P&L uses the Partner Share expense actually recorded for the site."
        />
      ) : null}
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        {/* BM categories and the read-only franchise categories: two tables, one card */}
        <div className="shrink-0 border-b border-line px-3 pt-1">
          <Tabs
            chips
            className="mb-0! border-b-0!"
            value={view}
            onChange={(v: 'bm' | 'fr') => setView(v)}
            tabs={[
              { value: 'bm', label: 'BM categories', count: b.bmCategories.length },
              { value: 'fr', label: 'Franchise categories (read-only)', count: b.franchiseCategories.length },
            ]}
          />
        </div>
        {view === 'bm' ? (
          <>
            <ListBar
              count={rows.length}
              of={b.bmCategories.length}
              noun={['category', 'categories']}
              view={
                <Select
                  value={status}
                  onChange={(e: SelectEvent) => {
                    setStatus(e.target.value)
                    setPage(1)
                  }}
                  aria-label="Status"
                >
                  <option value="">Any status</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </Select>
              }
              search={{
                value: q,
                onChange: (v: string) => {
                  setQ(v)
                  setPage(1)
                },
                placeholder: 'Search code, name, model',
                label: 'Search categories',
              }}
            >
              <FiltersButton
                count={[model].filter(Boolean).length}
                onReset={() => {
                  setModel('')
                  setPage(1)
                }}
              >
                <FilterField label="Business model">
                  <Select
                    value={model}
                    onChange={(e: SelectEvent) => {
                      setModel(e.target.value)
                      setPage(1)
                    }}
                    aria-label="Business model"
                  >
                    <option value="">Any business model</option>
                    {models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </Select>
                </FilterField>
              </FiltersButton>
              <Button variant="secondary" size="sm" icon="download" onClick={download} disabled={!rows.length}>
                Export CSV
              </Button>
            </ListBar>
            <DataTable
              numberFrom={(page - 1) * limit}
              rows={pageRows}
              rowKey={(r: BmCategory) => r.code}
              minWidth={1250}
              empty={<EmptyState icon={filtered ? 'search' : 'tag'} title={filtered ? 'No categories match' : 'No BM categories yet'} />}
              columns={[
                {
                  key: 'code',
                  header: 'Code',
                  cell: (r: BmCategory) => <span className="font-semibold whitespace-nowrap text-ink">{r.code}</span>,
                },
                {
                  key: 'name',
                  header: 'Category name',
                  cell: (r: BmCategory) => (
                    <span className="block max-w-48 truncate" title={r.name}>
                      {r.name}
                    </span>
                  ),
                },
                {
                  key: 'model',
                  header: 'Business model',
                  cell: (r: BmCategory) => <span className="whitespace-nowrap">{r.businessModel}</span>,
                },
                {
                  key: 'desc',
                  header: 'Description',
                  cell: (r: BmCategory) => (
                    <span className="block max-w-[220px] truncate" title={r.description}>
                      {r.description}
                    </span>
                  ),
                },
                { key: 'pay', header: 'Applicable payout', cell: (r: BmCategory) => (r.applicablePayout ? 'Yes' : 'No') },
                {
                  key: 'heads',
                  header: 'Expense heads',
                  cell: (r: BmCategory) => (
                    <span className="flex items-center gap-1 whitespace-nowrap" title={r.expenseRules.join(', ')}>
                      {r.expenseRules.slice(0, 2).map((h) => (
                        <Badge key={h} tone="info">
                          {h}
                        </Badge>
                      ))}
                      {r.expenseRules.length > 2 ? <span className="text-caption text-muted">+{r.expenseRules.length - 2}</span> : null}
                    </span>
                  ),
                },
                {
                  key: 'share',
                  header: 'Partner share rule',
                  cell: (r: BmCategory) => (
                    <span className="block max-w-56 truncate" title={r.partnerShareRule}>
                      {r.partnerShareRule}
                    </span>
                  ),
                },
                {
                  key: 'eff',
                  header: 'Effective',
                  cell: (r: BmCategory) => <span className="whitespace-nowrap">{dateOnly(r.effectiveFrom)}</span>,
                },
                {
                  key: 'sites',
                  header: 'Sites',
                  align: 'right',
                  cell: (r: BmCategory) => b.bmSites.filter((s) => s.category === r.code).length,
                },
                { key: 'st', header: 'Status', cell: (r: BmCategory) => <StatusBadge value={r.status} /> },
                {
                  key: 'act',
                  header: 'Actions',
                  ...PIN_ACTIONS,
                  cell: (r: BmCategory) =>
                    canEdit ? (
                      <span className="flex gap-1">
                        <Button
                          variant="edit-outline"
                          size="sm"
                          icon="edit"
                          aria-label={`Edit ${r.code}`}
                          title="Edit"
                          onClick={() => setEdit({ form: { ...r }, isNew: false })}
                        >
                          Edit
                        </Button>
                        <Button
                          variant={r.status === 'Active' ? 'danger-outline' : 'success-outline'}
                          size="sm"
                          icon="power"
                          loading={busy === r.code}
                          aria-label={`${r.status === 'Active' ? 'Deactivate' : 'Activate'} ${r.code}`}
                          title={r.status === 'Active' ? 'Deactivate' : 'Activate'}
                          onClick={() => toggle(r)}
                        >
                          {r.status === 'Active' ? 'Deactivate' : 'Activate'}
                        </Button>
                      </span>
                    ) : (
                      <span className="text-subtle">—</span>
                    ),
                },
              ]}
            />
            {rows.length ? (
              <Pagination
                page={page}
                limit={limit}
                total={rows.length}
                onPage={setPage}
                onLimit={(n: number) => {
                  setLimit(n)
                  setPage(1)
                }}
              />
            ) : null}
          </>
        ) : (
          <>
            <p
              className="shrink-0 truncate border-b border-line px-3 py-1.5 text-label text-muted"
              title="Maintained in the Franchise Model vertical; cannot be selected for BM sites."
            >
              Maintained in the Franchise Model vertical; cannot be selected for BM sites.
            </p>
            <DataTable
              numberFrom={(frPage - 1) * 5}
              rows={b.franchiseCategories.slice((frPage - 1) * 5, frPage * 5)}
              rowKey={(r: FranchiseCategory) => r.code}
              minWidth={600}
              empty={<EmptyState icon="tag" title="No franchise categories" />}
              columns={[
                { key: 'code', header: 'Code', cell: (r: FranchiseCategory) => r.code },
                { key: 'name', header: 'Name', cell: (r: FranchiseCategory) => r.name },
                {
                  key: 'desc',
                  header: 'Description',
                  cell: (r: FranchiseCategory) => (
                    <span className="block max-w-96 truncate" title={r.description}>
                      {r.description}
                    </span>
                  ),
                },
                { key: 'v', header: 'Vertical', cell: () => <Badge tone="violet">Franchise Model</Badge> },
                { key: 'st', header: 'Status', cell: (r: FranchiseCategory) => <StatusBadge value={r.status} /> },
              ]}
            />
            {b.franchiseCategories.length > 5 ? (
              <Pagination page={frPage} limit={5} total={b.franchiseCategories.length} onPage={setFrPage} />
            ) : null}
          </>
        )}
      </Card>

      {edit ? (
        <CategoryModal
          key={edit.form.code}
          initial={edit.form}
          isNew={edit.isNew}
          existing={b.bmCategories}
          franchise={b.franchiseCategories}
          onClose={() => setEdit(null)}
        />
      ) : null}
    </BmFrame>
  )
}

function CategoryModal({
  initial,
  isNew,
  existing,
  franchise,
  onClose,
}: {
  initial: Form
  isNew: boolean
  existing: BmCategory[]
  franchise: FranchiseCategory[]
  onClose: () => void
}) {
  const [f, setF] = useState<Form>(initial)
  // Masters (System Configuration › Masters): business models and partner share rules are admin-editable lists
  const models = useMasterOptions('bmBusinessModels', { fallback: ['Owned & Operated', 'Partner Operated'] }).options
  const shareRules = useMasterOptions('bmShareRules', { current: initial.partnerShareRule || undefined, fallback: SHARE_RULES }).options
  const [e, setE] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }))

  const submit = async () => {
    const err: Record<string, string> = {}
    const name = f.name.trim()
    if (!name) err.name = 'Category name is required'
    else if (existing.some((c) => c.code !== f.code && c.name.toLowerCase() === name.toLowerCase()))
      err.name = 'A BM category with this name already exists'
    else if (franchise.some((c) => c.name.toLowerCase() === name.toLowerCase()))
      err.name = 'This name is a Franchise category — BM categories must be separate'
    if (!f.businessModel.trim()) err.businessModel = 'Business model is required'
    if (!f.expenseRules.length) err.expenseRules = 'Select at least one applicable expense head'
    if (!f.partnerShareRule) err.partnerShareRule = 'Select the partner share rule'
    if (!f.effectiveFrom) err.effectiveFrom = 'Effective date is required'
    setE(err)
    if (Object.keys(err).length) return
    const rec: BmCategory = { ...f, name, businessModel: f.businessModel.trim(), description: f.description.trim() }
    if (isNew) businessStore.set((s) => ({ ...s, bmCategories: [...s.bmCategories, rec] }))
    else businessStore.set((s) => ({ ...s, bmCategories: s.bmCategories.map((c) => (c.code === rec.code ? rec : c)) }))
    touchMeta('categoryMeta', rec.code, isNew ? 'Created' : 'Updated')
    logPayout({
      by: currentUserName(),
      area: 'BM Category Master',
      ref: rec.code,
      action: isNew ? 'Category created' : 'Category updated',
      after: rec.name,
    })
    if (isNew) clearDraft('category-new')
    if (apiEnabled) {
      setBusy(true)
      const ok = await apiSaveCategory(isNew, rec)
      setBusy(false)
      if (!ok) return
    }
    toast(`${rec.code} ${isNew ? 'created' : 'updated'}`)
    onClose()
  }
  const draft = () => {
    if (isNew) {
      saveDraft('category-new', f)
      toast('Draft saved')
    } else toast('Drafts are kept for new categories only', 'info')
  }

  return (
    <Modal
      title={isNew ? 'Add BM category' : `Edit ${f.code}`}
      description="BM site category master"
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      size="lg"
      footer={
        <>
          <Button icon="arrowLeft" variant="secondary" onClick={onClose} disabled={busy}>
            Back
          </Button>
          <Button variant="brand-outline" icon="file" onClick={draft} disabled={busy}>
            Save draft
          </Button>
          <Button icon="send" onClick={submit} loading={busy}>
            {isNew ? 'Submit' : 'Save changes'}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <FIn label="Category code" value={f.code} onChange={() => undefined} disabled hint="Auto-generated, unique" />
        <FIn label="Category name" required value={f.name} error={e.name} onChange={(v) => set('name', v)} />
        <Field label="Business model" required error={e.businessModel}>
          <Input
            value={f.businessModel}
            invalid={Boolean(e.businessModel)}
            list="bm-models"
            placeholder="e.g. Owned & Operated"
            onChange={(x: React.ChangeEvent<HTMLInputElement>) => set('businessModel', x.target.value)}
          />
        </Field>
        <datalist id="bm-models">
          {models.map((m) => (
            <option key={m.value} value={m.value} />
          ))}
        </datalist>
        <FSel
          label="Applicable payout"
          required
          value={f.applicablePayout ? 'Yes' : 'No'}
          onChange={(v) => set('applicablePayout', v !== 'No')}
          options={['Yes', 'No']}
          all={null}
        />
        <FSel
          label="Partner share rule"
          required
          value={f.partnerShareRule}
          error={e.partnerShareRule}
          onChange={(v) => set('partnerShareRule', v)}
          options={shareRules.map((o) => ({ value: o.value, label: o.label }))}
          all="Select"
        />
        <FIn
          label="Effective date"
          required
          type="date"
          value={f.effectiveFrom}
          error={e.effectiveFrom}
          onChange={(v) => set('effectiveFrom', v)}
        />
        <FSel
          label="Status"
          required
          value={f.status}
          onChange={(v) => set('status', (v || 'Active') as Form['status'])}
          options={['Active', 'Inactive']}
          all={null}
        />
        <Field label="Description" className="sm:col-span-2">
          <Textarea value={f.description} onChange={(x: React.ChangeEvent<HTMLTextAreaElement>) => set('description', x.target.value)} />
        </Field>
        <Field label="Expense rules — applicable heads" required error={e.expenseRules} className="sm:col-span-2">
          <div className="flex flex-wrap gap-4">
            {EXPENSE_HEADS.map((h) => (
              <label key={h} className="flex items-center gap-1.5 text-body text-ink">
                <input
                  type="checkbox"
                  className="accent-brand-600"
                  checked={f.expenseRules.includes(h)}
                  onChange={(x) => set('expenseRules', x.target.checked ? [...f.expenseRules, h] : f.expenseRules.filter((y) => y !== h))}
                />
                {h}
              </label>
            ))}
          </div>
        </Field>
      </div>
    </Modal>
  )
}
