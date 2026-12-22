import { useEffect, useRef, useState } from 'react'
import { useCanIn } from '@/lib/guard'
import {
  CRISP_CARD,
  PIN_ACTIONS,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  Select,
  Switch,
  Textarea,
} from '@/ds/ui'
import { ColumnsPick, pickColumns, useColumnPick, FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { errMsg, inr, type InputEv, type SelectEv, type TextEv } from '../lib'
import {
  APPLICABLE_TO,
  HEAD_CATEGORIES,
  expenseMaster,
  headByName,
  loadExpenseMaster,
  masterOnServer,
  useExpenseMasterState,
  type HeadCategory,
  type MasterHead,
} from './expenseHeads'
import { useMasterOptions } from '@/lib/masters'
import { MoneyInput } from '@/ds/RupeeInput'

// Current "Expense master" tab: add / edit / activate / delete heads. Server master (/hrms/expense-heads) in API mode,
// this browser in mock mode (see expenseHeads.ts).

/** 19.12.2026: "Add head" sits in the page header (Expenses passes a counter that opens the form). */
export default function ExpenseMaster({ addSignal = 0 }: { addSignal?: number }) {
  const pick = useColumnPick('hr-expense-heads')
  const toast = useToast()
  const canEdit = useCanIn('HRMS')('Edit')
  const master = useExpenseMasterState()
  const heads = master.heads
  const categories = useMasterOptions('expenseHeadCategories', { fallback: HEAD_CATEGORIES }).options
  const [busy, setBusy] = useState<string | null>(null)
  const run = async (key: string, fn: () => Promise<void>, ok: string) => {
    setBusy(key)
    try {
      await fn()
      toast.success(ok)
      return true
    } catch (e) {
      toast.error('Expense master not updated', errMsg(e))
      return false
    } finally {
      setBusy(null)
    }
  }
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [editing, setEditing] = useState<MasterHead | 'new' | null>(null)
  const [deleting, setDeleting] = useState<MasterHead | null>(null)
  const seenAdd = useRef(addSignal)
  useEffect(() => {
    if (addSignal !== seenAdd.current && canEdit) setEditing('new')
    seenAdd.current = addSignal
  }, [addSignal, canEdit])
  const rows = heads.filter((h) => (!q.trim() || h.name.toLowerCase().includes(q.trim().toLowerCase())) && (!cat || h.category === cat))

  return (
    <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD} [&_.scrollbar-thin]:no-hscrollbar`}>
      {/* one-line note (full text on hover) */}
      <p
        className="shrink-0 truncate border-b border-[#e5e9f0] bg-[#f6f8fb] px-3 py-1.5 text-label text-ink-soft sm:px-4"
        title={
          masterOnServer
            ? 'Claims can only use active heads. The receipt rule and the per-line limit are checked by the server on every claim line; the monthly cap per employee is checked when a claim is submitted (drafts may go over it).'
            : 'Stored in this browser (no backend). These heads, limits and receipt rules only guide the claim form on this device.'
        }
      >
        {masterOnServer
          ? 'Only active heads can be claimed · receipt rule and per-line limit checked on every line · monthly cap checked on submit.'
          : 'Stored in this browser only — these heads guide the claim form on this device.'}
      </p>
      {/* 19.12.2026 (design system): count left; search, Filters and actions right */}
      <ListBar
        count={rows.length}
        of={heads.length}
        noun={['expense head', 'expense heads']}
        note={<>{heads.filter((h) => h.active).length} active</>}
        search={{ value: q, onChange: setQ, placeholder: 'Search expense head', label: 'Search heads' }}
      >
        <FiltersButton count={cat ? 1 : 0} onReset={() => setCat('')}>
          <FilterField label="Category">
            <Select value={cat} onChange={(e: SelectEv) => setCat(e.target.value)} aria-label="Category">
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </FilterField>
        </FiltersButton>
        <ColumnsPick pick={pick} />
        {canEdit ? (
          <>
            <Button
              variant="edit-outline"
              size="sm"
              icon="refresh"
              loading={busy === 'reset'}
              disabled={!!busy}
              title={masterOnServer ? 'Adds any missing standard head and reactivates them; your own heads are kept' : undefined}
              onClick={() =>
                void run(
                  'reset',
                  expenseMaster.reset,
                  masterOnServer ? 'Standard heads restored' : 'Expense master reset to the standard heads',
                )
              }
            >
              {masterOnServer ? 'Restore standard heads' : 'Reset to standard heads'}
            </Button>
          </>
        ) : null}
      </ListBar>
      {master.error && !master.loaded ? (
        <ErrorState message={master.error} onRetry={() => void loadExpenseMaster(true)} />
      ) : (
        <DataTable
          loading={master.loading && !master.loaded}
          rows={rows}
          rowKey={(h: MasterHead) => h.id}
          onRowClick={canEdit ? (h: MasterHead) => setEditing(h) : undefined}
          minWidth={900}
          empty={<EmptyState icon="search" title="No matching heads" description="Try another search or category." />}
          columns={pickColumns(pick, [
            { key: 'name', header: 'Expense head', cell: (h: MasterHead) => <span className="font-medium text-ink">{h.name}</span> },
            { key: 'cat', header: 'Category', cell: (h: MasterHead) => h.category },
            {
              key: 'lim',
              header: 'Per-line limit',
              align: 'right',
              cell: (h: MasterHead) => <span className="tabular-nums">{h.singleLimitPaise ? inr(h.singleLimitPaise) : 'No limit'}</span>,
            },
            {
              key: 'cap',
              header: 'Monthly cap',
              align: 'right',
              cell: (h: MasterHead) => <span className="tabular-nums">{h.monthlyCapPaise ? inr(h.monthlyCapPaise) : 'No cap'}</span>,
            },
            { key: 'rcpt', header: 'Receipt', cell: (h: MasterHead) => (h.receiptMandatory ? 'Mandatory' : 'Optional') },
            { key: 'app', header: 'Applies to', cell: (h: MasterHead) => h.applicableTo },
            {
              key: 'st',
              header: 'Status',
              cell: (h: MasterHead) =>
                canEdit ? (
                  <span onClick={(e) => e.stopPropagation()}>
                    <Switch
                      checked={h.active}
                      disabled={busy === h.id}
                      onChange={(v: boolean) =>
                        void run(h.id, () => expenseMaster.setActive(h, v), `${h.name} ${v ? 'activated' : 'deactivated'}`)
                      }
                      label={h.active ? 'Active' : 'Inactive'}
                    />
                  </span>
                ) : (
                  <Badge tone={h.active ? 'success' : 'neutral'}>{h.active ? 'Active' : 'Inactive'}</Badge>
                ),
            },
            // no empty Actions column for people who can only look
            ...(canEdit
              ? [
                  {
                    key: 'act',
                    header: 'Actions',
                    ...PIN_ACTIONS,
                    align: 'right',
                    cell: (h: MasterHead) => (
                      <Button
                        size="sm"

                        icon="trash"
                        aria-label={`Delete ${h.name}`}
                        onClick={(e: React.MouseEvent) => {
                          e.stopPropagation()
                          setDeleting(h)
                        }}
                        variant="danger-outline"
                      >
                        Delete
                      </Button>
                    ),
                  },
                ]
              : []),
          ])}
        />
      )}
      {editing ? <HeadDialog head={editing === 'new' ? null : editing} heads={heads} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog
        open={!!deleting}
        title={deleting ? `Delete “${deleting.name}”?` : ''}
        description={
          masterOnServer
            ? 'Claims already raised under this head keep it. New claims can no longer use it. To pause a head instead, switch it to inactive.'
            : 'Claims already raised under this head keep it. It just stops being offered in the claim form on this browser.'
        }
        confirmLabel="Delete"
        busy={busy === 'delete'}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting && (await run('delete', () => expenseMaster.remove(deleting.id), 'Expense head deleted'))) setDeleting(null)
        }}
      />
    </Card>
  )
}

function HeadDialog({ head, heads, onClose }: { head: MasterHead | null; heads: MasterHead[]; onClose: () => void }) {
  const toast = useToast()
  const [f, setF] = useState<MasterHead>(
    head ?? {
      id: `head-${Date.now()}`,
      name: '',
      category: 'Office administration',
      singleLimitPaise: null,
      monthlyCapPaise: null,
      receiptMandatory: true,
      active: true,
      applicableTo: 'All employees',
      notes: '',
    },
  )
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // Masters: head categories are an admin-editable list ('Other' reserved); the head's own category stays selectable
  const categories = useMasterOptions('expenseHeadCategories', { current: head?.category, fallback: HEAD_CATEGORIES }).options
  const set = (p: Partial<MasterHead>) => (setF((x) => ({ ...x, ...p })), setError(''))
  const save = async () => {
    const name = f.name.trim()
    if (name.length < 2 || name.length > 80) return setError('Enter a head name of 2 to 80 characters (the server limit for a claim line).')
    const dup = headByName(heads, name)
    if (dup && dup.id !== f.id) return setError('This head already exists.')
    if (f.singleLimitPaise && f.monthlyCapPaise && f.singleLimitPaise > f.monthlyCapPaise)
      return setError('The per-line limit cannot be above the monthly cap.')
    setSaving(true)
    try {
      await expenseMaster.save({ ...f, name, notes: f.notes?.trim() || undefined }, !head)
      toast.success(head ? `“${name}” updated` : `“${name}” added`)
      onClose()
    } catch (e) {
      setError(errMsg(e, 'Could not save the head'))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal
      size="lg"
      open
      onClose={onClose}
      title={head ? `Edit ${head.name}` : 'Add expense head'}
      description={masterOnServer ? 'Applies to new claims and claim edits.' : 'Stored in this browser.'}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button icon={head ? 'check' : 'plus'} onClick={() => void save()} loading={saving}>
            {head ? 'Save' : 'Add head'}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Expense Head Name" required error={error || undefined} htmlFor="hd-name" className="sm:col-span-2">
          <Input id="hd-name" value={f.name} onChange={(e: InputEv) => set({ name: e.target.value })} />
        </Field>
        <Field label="Category" htmlFor="hd-cat">
          <Select id="hd-cat" value={f.category} onChange={(e: SelectEv) => set({ category: e.target.value as HeadCategory })}>
            {categories.map((c) => (
              <option key={c.value} value={c.value} disabled={c.inactive && c.value !== f.category}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Applies to" htmlFor="hd-app">
          <Select
            id="hd-app"
            value={f.applicableTo}
            onChange={(e: SelectEv) => set({ applicableTo: e.target.value as MasterHead['applicableTo'] })}
          >
            {APPLICABLE_TO.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
        <Field label="Per-line limit" hint="Leave empty for no limit" htmlFor="hd-lim">
          <MoneyInput id="hd-lim" value={f.singleLimitPaise} onChange={(v: number | null) => set({ singleLimitPaise: v || null })} />
        </Field>
        <Field label="Monthly cap" hint="Leave empty for no cap" htmlFor="hd-cap">
          <MoneyInput id="hd-cap" value={f.monthlyCapPaise} onChange={(v: number | null) => set({ monthlyCapPaise: v || null })} />
        </Field>
        <label className="flex items-center gap-2 text-body text-ink-soft">
          <Switch checked={f.receiptMandatory} onChange={(v: boolean) => set({ receiptMandatory: v })} label="Receipt mandatory" />
          Receipt mandatory
        </label>
        <label className="flex items-center gap-2 text-body text-ink-soft">
          <Switch checked={f.active} onChange={(v: boolean) => set({ active: v })} label="Active" />
          Active
        </label>
        <Field label="Policy Guidelines & Notes" htmlFor="hd-notes" className="sm:col-span-2">
          <Textarea id="hd-notes" rows={2} value={f.notes ?? ''} onChange={(e: TextEv) => set({ notes: e.target.value })} />
        </Field>
      </div>
    </Modal>
  )
}
