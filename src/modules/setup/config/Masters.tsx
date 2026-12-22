// System Configuration › Masters: every dropdown list of the application, grouped by sidebar section and module.
// Admin (catalogue key system.categories: View / Create / Edit, decided by the Super Admin) can add values, rename
// labels, reorder, activate / deactivate, hide a value on forms (meta.hideOnForm: not offered for new entries, old
// records keep it), tag the lists a value is offered on (shared masters, MasterDef.tags) and import / export CSV. Reserved values (lock) cannot be deactivated; fixed
// lists (the system branches on every value) only allow renaming labels and reordering. Values are never deleted, so
// old records keep theirs. The 15 Master Data category keys open their existing editor (vendor details, plan SD …).
// Server: dd-be src/modules/masters; design: dd-be docs/masters-design.md.
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useSearchParams } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { useCategories, type CategoryKey } from '@/data/network'
import { useApi } from '@/lib/useApi'
import {
  addMasterValue,
  canAddMasterValue,
  canEditMasters,
  editMasterValue,
  hiddenOnForm,
  importMaster,
  loadMasterAll,
  loadMasterSummary,
  masterUsage,
  reorderMaster,
  type MasterInfo,
  type MasterOption,
} from '@/lib/masters'
import { PickFile } from '@/ds/FileDrop'
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  Loading,
  PageHeader,
  SearchInput,
  Segmented,
} from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { cx } from '@/ds/cx'
import { toneOf } from '@/shell/sectionTone'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { CategoryPanel } from '@/modules/sites/hub/Categories'
import { useShownColumns } from '../workflow/shared'
import { HubLoad } from '@/modules/sites/hub/kit'
import { useHubRights } from '@/modules/sites/masterdata/hub/hooks'
import { ColumnsButton } from '@/ds/columns'

/** Category keys that keep their own editor (extra fields: vendor registration, plan SD amount, location uploads). */
const LEGACY_KEYS = new Set([
  'projectTypes',
  'plans',
  'siteTypes',
  'settlementTypes',
  'machineTypes',
  'engineerTypes',
  'tisCreatedBy',
  'banks',
  'bankBranches',
  'craAgencies',
  'vendors',
  'states',
  'districts',
  'cities',
  'payeeAccounts',
])

/** Minimal RFC-4180 CSV reader (quoted cells, commas and quotes inside quotes). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"' && text[i + 1] === '"') ((cell += '"'), i++)
      else if (ch === '"') q = false
      else cell += ch
    } else if (ch === '"') q = true
    else if (ch === ',') (row.push(cell), (cell = ''))
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      ;(row.push(cell), rows.push(row), (row = []), (cell = ''))
    } else cell += ch
  }
  if (cell || row.length) (row.push(cell), rows.push(row))
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean))
}

export default function Masters() {
  const { data, loading, error, reload } = useApi(loadMasterSummary, [], { live: false })
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<'all' | 'editable' | 'fixed'>('all')
  // sections the user opened / closed by hand (the chosen list's section starts open)
  const [openSecs, setOpenSecs] = useState<Set<string>>(new Set())
  const [closedSecs, setClosedSecs] = useState<Set<string>>(new Set())
  const toggleSec = (sec: string, isOpen: boolean) => {
    const flip = (set: Set<string>, add: boolean) => {
      const n = new Set(set)
      add ? n.add(sec) : n.delete(sec)
      return n
    }
    setOpenSecs((s) => flip(s, !isOpen))
    setClosedSecs((s) => flip(s, isOpen))
  }
  const sel = params.get('key') ?? ''
  const masters = data?.masters ?? []
  const current = masters.find((m) => m.key === sel) ?? masters[0]

  const grouped = useMemo(() => {
    const t = q.trim().toLowerCase()
    const hit = (m: MasterInfo) =>
      (kind === 'all' || (kind === 'fixed') === !!m.codesLocked) &&
      (!t || [m.title, m.key, m.module, m.description].some((s) => s.toLowerCase().includes(t)))
    const out: { section: string; title: string; modules: { module: string; items: MasterInfo[] }[] }[] = []
    for (const [section, title] of Object.entries(data?.sections ?? {})) {
      const items = masters.filter((m) => m.section === section && hit(m))
      if (!items.length) continue
      const mods = [...new Set(items.map((m) => m.module))].sort()
      out.push({
        section,
        title,
        modules: mods.map((module) => ({
          module,
          items: items.filter((m) => m.module === module).sort((a, b) => a.title.localeCompare(b.title)),
        })),
      })
    }
    return out
  }, [data, masters, q, kind])

  if (loading && !data) return <Loading />
  if (error) return <ErrorState message={error} onRetry={reload} />
  const editable = masters.filter((m) => !m.codesLocked).length
  const sectionTitle = (key?: string) => (key ? (data?.sections?.[key] ?? key) : '')
  return (
    <div className="space-y-4" data-crisp-page>
      {/* 18.12.2026: the intro note opens from the "i" after the page name */}
      <PageHeader
        title="Masters (dropdown lists)"
        breadcrumbs={[{ label: 'Setup', to: '/setup' }, { label: 'Masters' }]}
        actions={
          <Button size="sm" variant="secondary" icon="refresh" onClick={reload}>
            Refresh
          </Button>
        }
        info={
          <ul className="space-y-1">
            <li>
              Every dropdown of the application reads one of these <b>{masters.length}</b> lists ({editable} editable,{' '}
              {masters.length - editable} fixed).
            </li>
            <li>Values are never deleted: deactivate a value to hide it from forms — old records keep it.</li>
            <li className="flex items-center gap-1">
              <Icon name="lock" size={12} className="text-warning-700" /> = reserved: the system depends on it.
            </li>
          </ul>
        }
      />
      {!canEditMasters() ? (
        <Alert tone="info">Read only. Changes need the Masters right (Identity & Access › Access control).</Alert>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <Card className="flex max-h-[calc(100vh-150px)] flex-col gap-2.5 p-3 lg:sticky lg:top-4 rounded-[14px]! border-[#cdd5e1]! shadow-[0_1px_2px_rgb(15_23_42/0.06),0_8px_22px_-14px_rgb(15_23_42/0.35)]!">
          <SearchInput value={q} onChange={(v: string) => setQ(v)} placeholder={`Search ${masters.length} lists`} />
          <Segmented
            neutral
            label="List type"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'all', label: 'All' },
              { value: 'editable', label: 'Editable' },
              { value: 'fixed', label: 'Fixed' },
            ]}
          />
          <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
            {grouped.length === 0 ? <p className="p-3 text-body text-muted">No list matches.</p> : null}
            {grouped.map((g) => {
              const tone = toneOf(g.title)
              const isOpen = !!q.trim() || openSecs.has(g.section) || (current?.section === g.section && !closedSecs.has(g.section))
              const count = g.modules.reduce((n, mg) => n + mg.items.length, 0)
              return (
                <div key={g.section} className="border-b border-line-soft py-0.5 last:border-b-0" style={{ '--c': tone } as CSSProperties}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggleSec(g.section, isOpen)}
                    className={cx(
                      'flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-caption font-bold tracking-wide text-ink uppercase transition',
                      isOpen ? 'bg-[color-mix(in_srgb,var(--c)_9%,white)]' : 'hover:bg-sunken',
                    )}
                  >
                    <span className="h-2 w-2 shrink-0 rounded-[3px] bg-[var(--c)]" />
                    <span className="min-w-0 flex-1 truncate">{g.title}</span>
                    <span className="text-caption font-medium tracking-normal text-subtle">{count}</span>
                    <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={13} className="text-subtle" />
                  </button>
                  {isOpen
                    ? g.modules.map((mg) => (
                        <div key={mg.module} className="mb-1">
                          <div className="px-2 pt-2 pb-0.5 pl-6 text-caption font-bold tracking-wider text-muted uppercase">
                            {mg.module}
                          </div>
                          {mg.items.map((m) => {
                            const on = current?.key === m.key
                            return (
                              <button
                                key={m.key}
                                type="button"
                                onClick={() => setParams({ key: m.key }, { replace: true })}
                                className={cx(
                                  'flex w-full items-center justify-between gap-2 rounded-lg py-1.5 pr-2 pl-8 text-left text-body transition',
                                  on
                                    ? 'bg-brand-50 font-semibold text-brand-800 shadow-[inset_3px_0_0_var(--color-brand-600)]'
                                    : 'text-ink-soft hover:bg-sunken',
                                )}
                              >
                                <span className="flex min-w-0 items-center gap-1.5 truncate">
                                  {m.codesLocked ? <Icon name="lock" size={11} className="shrink-0 text-warning-700" /> : null}
                                  <span className="truncate">{m.title}</span>
                                </span>
                                <span className="shrink-0 text-caption font-normal text-subtle tabular-nums">
                                  {m.counts ? `${m.counts.active}${m.counts.total !== m.counts.active ? `/${m.counts.total}` : ''}` : ''}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      ))
                    : null}
                </div>
              )
            })}
          </div>
        </Card>
        <div className="min-w-0">
          {current ? (
            <MasterPanel key={current.key} info={current} tone={toneOf(sectionTitle(current.section))} onChanged={reload} />
          ) : (
            <EmptyState title="No lists" />
          )}
        </div>
      </div>
    </div>
  )
}

function MasterPanel({ info, tone, onChanged }: { info: MasterInfo; tone: string; onChanged: () => void }) {
  const legacy = LEGACY_KEYS.has(info.key)
  const { admin } = useHubRights()
  // 18.12.2026: every add (new value, CSV import, the older lists' add form) opens from "+ Add" at the top
  const canAdd = legacy ? admin : canAddMasterValue() && !info.codesLocked
  const [adding, setAdding] = useState(false)
  return (
    <Card className="space-y-4 overflow-hidden p-4 sm:p-5 rounded-[14px]! border-[#cdd5e1]! shadow-[0_1px_2px_rgb(15_23_42/0.06),0_8px_22px_-14px_rgb(15_23_42/0.35)]!">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-title font-bold tracking-tight text-ink">{info.title}</h2>
            <Badge tone="neutral" className="font-mono">
              {info.key}
            </Badge>
            {info.codesLocked ? <Badge tone="warning">Fixed list — labels only</Badge> : <Badge tone="success">Editable</Badge>}
            {info.allowInlineAdd ? <Badge tone="brand">Users may add from the form</Badge> : null}
            {info.parentKey ? <Badge tone="neutral">Depends on {info.parentKey}</Badge> : null}
          </div>
          {info.description ? <p className="mt-1 text-body text-muted">{info.description}</p> : null}
          {info.fields.length ? (
            <details className="mt-1.5 text-label">
              <summary className="cursor-pointer font-medium text-brand-700 hover:underline">
                Used on {info.fields.length} form field{info.fields.length === 1 ? '' : 's'}
              </summary>
              <ul className="mt-1 list-disc pl-5 text-muted">
                {info.fields.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
        {canAdd ? (
          <Button
            size="sm"
            icon={adding ? 'x' : 'plus'}
            variant={adding ? 'danger-outline' : 'primary'}
            className="shrink-0"
            aria-expanded={adding}
            onClick={() => setAdding((v) => !v)}
          >
            {adding ? 'Close' : 'Add'}
          </Button>
        ) : null}
      </div>
      {legacy ? (
        <LegacyCategory catKey={info.key as CategoryKey} adding={adding} onCloseAdd={() => setAdding(false)} />
      ) : (
        <ValuesEditor info={info} onChanged={onChanged} adding={adding && canAdd} onCloseAdd={() => setAdding(false)} />
      )}
    </Card>
  )
}

/** A small square icon button with a tooltip (row actions). */
function IconBtn({
  icon,
  label,
  onClick,
  disabled,
  busy,
  tone,
}: {
  icon: string
  label: string
  onClick?: () => void
  disabled?: boolean
  busy?: boolean
  tone?: 'danger' | 'success'
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled || busy}
      onClick={onClick}
      className={cx(
        'inline-grid h-8 w-8 place-items-center rounded-lg border border-transparent text-muted transition hover:border-line hover:bg-sunken hover:text-ink disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-transparent disabled:hover:bg-transparent',
        tone === 'danger' && 'hover:text-danger-700',
        tone === 'success' && 'text-success-700',
        busy && 'animate-pulse',
      )}
    >
      <Icon name={icon} size={15} />
    </button>
  )
}

/** Master Data category keys keep the Categories editor (vendor details, plan SD amount, location CSV). */
function LegacyCategory({ catKey, adding, onCloseAdd }: { catKey: CategoryKey; adding: boolean; onCloseAdd: () => void }) {
  const cats = useCategories()
  return (
    <HubLoad which={['categories']}>
      {/* crisp cards: the older lists' table loses its own card and sits flat in the panel, grey header like the rest */}
      <div className="-mx-4 sm:-mx-5 [&_section:has(table)]:rounded-none [&_section:has(table)]:border-x-0 [&_section:has(table)]:border-b-0 [&_section:has(table)]:border-[#dfe5ee] [&_section:has(table)]:shadow-none [&_section:has(table)_thead]:bg-[#f4f6fa] [&_section:has(table)_th]:bg-[#f4f6fa] [&_section:has(table)_th]:text-ink-soft [&>div>section:not(:has(table))]:mx-4 sm:[&>div>section:not(:has(table))]:mx-5">
        <CategoryPanel key={catKey} catKey={catKey} items={cats[catKey] ?? []} adding={adding} onCloseAdd={onCloseAdd} />
      </div>
    </HubLoad>
  )
}

function ValuesEditor({
  info,
  onChanged,
  adding,
  onCloseAdd,
}: {
  info: MasterInfo
  onChanged: () => void
  adding: boolean
  onCloseAdd: () => void
}) {
  const shownCols = useShownColumns(`masters-v-${info.key}`)
  const show = (k: string) => !shownCols.hidden.includes(k)
  const toast = useToast()
  const { data, loading, error, reload } = useApi(() => loadMasterAll(info.key), [info.key], { live: false })
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all')
  const [label, setLabel] = useState('')
  const [parent, setParent] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [edit, setEdit] = useState<{ code: string; label: string } | null>(null)
  const [tagEdit, setTagEdit] = useState<{ code: string; tags: string[] } | null>(null)
  const tagField = info.tags?.field
  const tagsOf = (o: MasterOption): string[] | null => {
    const t = tagField ? o.meta?.[tagField] : undefined
    return Array.isArray(t) ? (t as string[]) : typeof t === 'string' ? [t] : null
  }
  const tagLabel = (v: string) => info.tags?.options.find((x) => x.value === v)?.label ?? v
  const [confirm, setConfirm] = useState<{ o: MasterOption; usage?: number } | null>(null)
  const canEdit = canEditMasters()
  const all = data?.options ?? []
  useEffect(() => setEdit(null), [info.key])

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    return all.filter(
      (o) =>
        (status === 'all' || (status === 'active') === o.active) &&
        (!t || [o.value, o.label, o.parent ?? ''].some((s) => s.toLowerCase().includes(t))),
    )
  }, [all, q, status])

  const done = async (p: Promise<unknown>, ok: string) => {
    try {
      await p
      toast.success(ok)
      reload()
      onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy(null)
    }
  }
  const add = () => {
    const l = label.trim().replace(/\s+/g, ' ')
    if (!l) return
    setBusy('add')
    void done(addMasterValue(info.key, { label: l, parent: info.parentKey ? parent.trim() || undefined : undefined }), `"${l}" added`).then(
      () => setLabel(''),
    )
  }
  const [drag, setDrag] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  /** Drag a row onto another row's place (same save as the arrows: the whole order). */
  const dropAt = (to: number) => {
    const from = drag
    setDrag(null)
    setOver(null)
    if (from === null || from === to) return
    const order = all.map((o) => o.code)
    const [code] = order.splice(from, 1)
    order.splice(to, 0, code!)
    setBusy('order')
    void done(reorderMaster(info.key, order), 'Order saved')
  }
  const move = (i: number, dir: -1 | 1) => {
    const order = all.map((o) => o.code)
    const j = i + dir
    if (j < 0 || j >= order.length) return
    ;[order[i], order[j]] = [order[j]!, order[i]!]
    setBusy('order')
    void done(reorderMaster(info.key, order), 'Order saved')
  }
  const askToggle = async (o: MasterOption) => {
    if (!o.active) {
      setBusy(o.code)
      return void done(editMasterValue(info.key, o.code, { active: true }), `"${o.label}" activated`)
    }
    let usage: number | undefined
    if (info.hasUsage)
      usage = await masterUsage(info.key, o.code)
        .then((u) => u.total)
        .catch(() => undefined)
    setConfirm({ o, usage })
  }
  /** meta.hideOnForm: not offered for new entries; records that store the value keep it */
  const toggleHidden = (o: MasterOption) => {
    setBusy(o.code)
    const hide = !hiddenOnForm(o)
    void done(
      editMasterValue(info.key, o.code, { meta: { hideOnForm: hide } }),
      hide ? `"${o.label}" hidden on forms` : `"${o.label}" shown on forms`,
    )
  }
  const saveTags = () => {
    if (!tagEdit || !tagField) return
    setBusy(tagEdit.code)
    void done(editMasterValue(info.key, tagEdit.code, { meta: { [tagField]: tagEdit.tags } }), 'Lists saved').then(() => setTagEdit(null))
  }
  const saveLabel = () => {
    if (!edit || !edit.label.trim()) return
    setBusy(edit.code)
    void done(editMasterValue(info.key, edit.code, { label: edit.label.trim() }), 'Label saved').then(() => setEdit(null))
  }
  const exportCsv = () =>
    downloadCsv(
      `master-${info.key}`,
      ['value', 'label', 'parent', 'description', 'active', 'locked'],
      all.map((o) => [o.value, o.label, o.parent ?? '', o.description ?? '', o.active ? 'Yes' : 'No', o.locked ? 'Yes' : 'No']),
    )
  /** CSV columns: label (required), value, parent, description — header row optional. */
  const upload = async (file: File) => {
    const lines = parseCsv(await file.text())
    const head = lines[0]?.map((h) => h.toLowerCase()) ?? []
    const hasHead = head.includes('label') || head.includes('value')
    const col = (n: string, d: number) => (hasHead ? head.indexOf(n) : d)
    const [li, vi, pi, di] = [col('label', 0), col('value', 1), col('parent', 2), col('description', 3)]
    const data = (hasHead ? lines.slice(1) : lines)
      .map((r) => ({
        label: (r[li] || r[vi] || '').trim(),
        value: vi >= 0 ? r[vi]?.trim() || undefined : undefined,
        parent: pi >= 0 ? r[pi]?.trim() || undefined : undefined,
        description: di >= 0 ? r[di]?.trim() || undefined : undefined,
      }))
      .filter((r) => r.label)
    if (!data.length) return toast.error('No rows found', 'Columns: label, value, parent, description (header row optional)')
    setBusy('import')
    try {
      const r = await importMaster(info.key, data)
      toast.success(`${r.added} added`, r.skipped ? `${r.skipped} already present — skipped` : undefined)
      reload()
      onChanged()
    } catch (e) {
      toast.error('Import failed', e instanceof Error ? e.message : undefined)
    } finally {
      setBusy(null)
    }
  }

  if (loading && !data) return <Loading />
  if (error) return <ErrorState message={error} onRetry={reload} />
  const nActive = all.filter((o) => o.active).length
  const stats: [number, string, string][] = [
    [all.length, 'values', 'text-ink'],
    [nActive, 'active', 'text-success-700'],
    [all.filter((o) => o.active && hiddenOnForm(o)).length, 'hidden on forms', 'text-warning-700'],
    [all.filter((o) => o.locked).length, 'reserved', 'text-warning-700'],
  ]
  const filtered = rows.length !== all.length
  const canDrag = canEdit && !filtered && !busy && all.length > 1
  return (
    <div className="space-y-3">
      {/* 18.12.2026 (polished split view): counts at a glance */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map(([n, l, c]) => (
          <div key={l} className="rounded-xl border border-line bg-paper px-3 py-2">
            <div className={cx('text-page leading-tight font-bold tabular-nums', c)}>{n}</div>
            <div className="text-label text-muted">{l}</div>
          </div>
        ))}
      </div>
      {adding ? (
        <div
          className="space-y-3 rounded-xl border border-brand-600/20 bg-brand-50/50 p-3"
          onKeyDown={(e) => e.key === 'Escape' && onCloseAdd()}
        >
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-56 flex-1">
              <label className="mb-1 block text-xs font-medium text-ink-soft">New value</label>
              <Input
                autoFocus
                value={label}
                placeholder={`Add to ${info.title.toLowerCase()}`}
                onChange={(e: { target: { value: string } }) => setLabel(e.target.value)}
                onKeyDown={(e: { key: string }) => e.key === 'Enter' && add()}
              />
            </div>
            {info.parentKey ? (
              <div className="w-56">
                <label className="mb-1 block text-xs font-medium text-ink-soft">Parent ({info.parentKey})</label>
                <Input value={parent} onChange={(e: { target: { value: string } }) => setParent(e.target.value)} />
              </div>
            ) : null}
            <Button size="sm" icon="plus" loading={busy === 'add'} disabled={!label.trim()} onClick={add}>
              Add
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-brand-600/10 pt-2.5 text-label text-muted">
            <span>Many at once? Import a CSV — columns: label, value, parent, description (header row optional).</span>
            <PickFile label="Import CSV" accept=".csv,text/csv" busy={busy === 'import'} onFiles={([f]) => void upload(f)} />
          </div>
        </div>
      ) : null}
      <ListBar
        className="-mx-4 border-b-0 sm:-mx-5"
        count={rows.length}
        of={all.length}
        noun={['value', 'values']}
        view={
          <Segmented
            neutral
            label="Status"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'all', label: 'All', count: all.length },
              { value: 'active', label: 'Active', count: nActive },
              { value: 'inactive', label: 'Inactive', count: all.length - nActive },
            ]}
          />
        }
        search={{ value: q, onChange: setQ, placeholder: 'Search values', label: 'Search values' }}
      >
        <ColumnsButton
          columns={[
            { key: 'label', header: 'Label (shown)' },
            { key: 'value', header: 'Stored value' },
            ...(info.parentKey ? [{ key: 'parent', header: 'Parent' }] : []),
            ...(info.tags ? [{ key: 'tags', header: info.tags.title }] : []),
            { key: 'status', header: 'Status' },
          ]}
          hidden={shownCols.hidden}
          onChange={shownCols.setHidden}
          fixed={['label']}
        />
        <Button size="sm" variant="secondary" icon="download" onClick={exportCsv}>
          Export CSV
        </Button>
      </ListBar>
      {/* crisp cards: the table sits flat in the panel (no frame of its own) */}
      <div className="-mx-4 overflow-x-auto border-t border-[#dfe5ee] sm:-mx-5">
        <table
          className={cx(
            'w-full text-body [&_td:first-child]:pl-4 sm:[&_td:first-child]:pl-5 [&_td:last-child]:pr-4 sm:[&_td:last-child]:pr-5 [&_th:first-child]:pl-4 sm:[&_th:first-child]:pl-5 [&_th:last-child]:pr-4 sm:[&_th:last-child]:pr-5',
            canEdit &&
              '[&_tr>*:last-child]:sticky [&_tr>*:last-child]:right-0 [&_tr>*:last-child]:z-[5] [&_tr>*:last-child]:shadow-[inset_1px_0_0_#dfe5ee] [&_tbody_td:last-child]:bg-white [&_tbody_tr:hover>td:last-child]:bg-[#f8fafd] [&_thead_th:last-child]:bg-[#f4f6fa]',
          )}
        >
          <thead className="border-b border-[#dfe5ee] bg-[#f4f6fa] text-left text-caption font-bold tracking-wider text-ink-soft uppercase">
            <tr>
              {canEdit ? <th className="w-24 px-3 py-2.5">Order</th> : null}
              <th className="px-3 py-2.5">Label (shown)</th>
              {show('value') ? <th className="px-3 py-2.5">Stored value</th> : null}
              {info.parentKey && show('parent') ? <th className="px-3 py-2.5">Parent</th> : null}
              {info.tags && show('tags') ? <th className="px-3 py-2.5">{info.tags.title}</th> : null}
              {show('status') ? <th className="px-3 py-2.5">Status</th> : null}
              {canEdit ? <th className="px-3 py-2.5 text-right">Actions</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-8 text-center text-muted">
                  No values match.
                </td>
              </tr>
            ) : null}
            {rows.map((o) => {
              const i = all.indexOf(o)
              return (
                <tr
                  key={o.code}
                  draggable={canDrag && edit?.code !== o.code && tagEdit?.code !== o.code}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move'
                    setDrag(i)
                  }}
                  onDragOver={(e) => {
                    if (drag === null) return
                    e.preventDefault()
                    if (over !== i) setOver(i)
                  }}
                  onDragEnd={() => (setDrag(null), setOver(null))}
                  onDrop={(e) => (e.preventDefault(), dropAt(i))}
                  className={cx(
                    'group border-b border-line-soft transition-colors last:border-b-0 hover:bg-[#f8fafd]',
                    !o.active && 'text-muted',
                    drag === i && 'opacity-40',
                    over === i &&
                      drag !== null &&
                      drag !== i &&
                      (drag < i ? 'shadow-[inset_0_-2px_0_var(--color-brand-600)]' : 'shadow-[inset_0_2px_0_var(--color-brand-600)]'),
                  )}
                >
                  {canEdit ? (
                    <td className="px-3 py-1.5">
                      <div className="flex items-center gap-1">
                        <span
                          title={canDrag ? 'Drag to reorder' : filtered ? 'Clear the search and filter to reorder' : undefined}
                          className={cx('text-subtle', canDrag ? 'cursor-grab active:cursor-grabbing' : 'opacity-40')}
                        >
                          <Icon name="grip" size={15} />
                        </span>
                        <span className="w-5 text-label text-muted tabular-nums">{i + 1}</span>
                        {/* keyboard / one-step moves; shown on row hover or focus */}
                        <span className="flex opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100">
                          <button
                            type="button"
                            aria-label="Move up"
                            title="Move up"
                            disabled={filtered || i === 0 || !!busy}
                            onClick={() => move(i, -1)}
                            className="rounded p-0.5 text-muted hover:bg-paper hover:text-ink disabled:opacity-30"
                          >
                            <Icon name="chevronDown" size={13} className="rotate-180" />
                          </button>
                          <button
                            type="button"
                            aria-label="Move down"
                            title="Move down"
                            disabled={filtered || i === all.length - 1 || !!busy}
                            onClick={() => move(i, 1)}
                            className="rounded p-0.5 text-muted hover:bg-paper hover:text-ink disabled:opacity-30"
                          >
                            <Icon name="chevronDown" size={13} />
                          </button>
                        </span>
                      </div>
                    </td>
                  ) : null}
                  <td className="px-3 py-1.5 font-medium text-ink">
                    {edit?.code === o.code ? (
                      <div className="flex items-center gap-1">
                        <Input
                          value={edit.label}
                          autoFocus
                          onChange={(e: { target: { value: string } }) => setEdit({ code: o.code, label: e.target.value })}
                          onKeyDown={(e: { key: string }) =>
                            e.key === 'Enter' ? saveLabel() : e.key === 'Escape' ? setEdit(null) : undefined
                          }
                        />
                        <Button size="sm" icon="check" loading={busy === o.code} onClick={saveLabel}>
                          Save
                        </Button>
                        <Button size="sm" variant="danger-outline" icon="x" onClick={() => setEdit(null)}>
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <span className={cx('flex items-center gap-1.5', !o.active && 'text-muted')}>
                        {o.locked ? (
                          <span title="Reserved: the system depends on this value">
                            <Icon name="lock" size={12} className="text-warning-700" />
                          </span>
                        ) : null}
                        {o.label}
                        {o.meta?.legacy ? <Badge tone="neutral">from old records</Badge> : null}
                      </span>
                    )}
                  </td>
                  {show('value') ? <td className="px-3 py-1.5 font-mono text-label break-all text-muted">{o.value}</td> : null}
                  {info.parentKey && show('parent') ? <td className="px-3 py-1.5">{o.parent ?? ''}</td> : null}
                  {info.tags && show('tags') ? (
                    <td className="px-3 py-1.5">
                      {tagEdit?.code === o.code ? (
                        <div className="flex flex-col gap-1">
                          {info.tags.options.map((t) => (
                            <label key={t.value} className="flex items-center gap-1.5 text-label">
                              <input
                                type="checkbox"
                                checked={tagEdit.tags.includes(t.value)}
                                onChange={(e) =>
                                  setTagEdit({
                                    code: o.code,
                                    tags: e.target.checked ? [...tagEdit.tags, t.value] : tagEdit.tags.filter((x) => x !== t.value),
                                  })
                                }
                              />
                              {t.label}
                            </label>
                          ))}
                          <div className="flex gap-1">
                            <Button size="sm" icon="check" loading={busy === o.code} disabled={!tagEdit.tags.length} onClick={saveTags}>
                              Save
                            </Button>
                            <Button size="sm" variant="danger-outline" icon="x" onClick={() => setTagEdit(null)}>
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <span className="flex flex-wrap items-center gap-1">
                          {tagsOf(o) ? (
                            tagsOf(o)!.map((t) => (
                              <Badge key={t} tone="neutral">
                                {tagLabel(t)}
                              </Badge>
                            ))
                          ) : (
                            <span className="text-label text-muted">All lists</span>
                          )}
                          {canEdit ? (
                            <button
                              type="button"
                              className="text-label text-brand-700 hover:underline"
                              onClick={() => setTagEdit({ code: o.code, tags: tagsOf(o) ?? info.tags!.options.map((t) => t.value) })}
                            >
                              Edit
                            </button>
                          ) : null}
                        </span>
                      )}
                    </td>
                  ) : null}
                  {show('status') ? (
                    <td className="px-3 py-1.5">
                      <span className="flex flex-wrap gap-1">
                        {o.active ? (
                          hiddenOnForm(o) ? null : (
                            <Badge tone="success" dot>
                              Active
                            </Badge>
                          )
                        ) : (
                          <Badge tone="neutral" dot>
                            Inactive
                          </Badge>
                        )}
                        {o.active && hiddenOnForm(o) ? (
                          <span title="Not offered for new entries; records that store it keep it">
                            <Badge tone="warning" dot>
                              Hidden on forms
                            </Badge>
                          </span>
                        ) : null}
                      </span>
                    </td>
                  ) : null}
                  {canEdit ? (
                    <td className="px-2 py-1 text-right whitespace-nowrap">
                      <IconBtn icon="edit" label="Rename" onClick={() => setEdit({ code: o.code, label: o.label })} />
                      {o.active ? (
                        hiddenOnForm(o) ? (
                          <IconBtn icon="eye" label="Show on forms" busy={busy === o.code} onClick={() => toggleHidden(o)} />
                        ) : (
                          <IconBtn
                            icon="eyeOff"
                            label="Hide on forms: not offered for new entries, old records keep it"
                            busy={busy === o.code}
                            onClick={() => toggleHidden(o)}
                          />
                        )
                      ) : null}
                      {o.locked && o.active ? (
                        <IconBtn icon="power" label="Reserved: the system depends on this value, so it can't be deactivated" disabled />
                      ) : o.active ? (
                        <IconBtn icon="power" label="Deactivate" tone="danger" busy={busy === o.code} onClick={() => void askToggle(o)} />
                      ) : (
                        <IconBtn icon="power" label="Activate" tone="success" busy={busy === o.code} onClick={() => void askToggle(o)} />
                      )}
                    </td>
                  ) : null}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <ConfirmDialog
        open={!!confirm}
        title={`Deactivate "${confirm?.o.label ?? ''}"?`}
        description={
          confirm?.usage === undefined
            ? 'It disappears from forms. Records that already use it keep it and can still be saved.'
            : `Used by ${confirm.usage} record${confirm.usage === 1 ? '' : 's'}. It disappears from forms; those records keep it and can still be saved.`
        }
        confirmLabel="Deactivate"
        busy={!!confirm && busy === confirm.o.code}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          if (!confirm) return
          setBusy(confirm.o.code)
          void done(editMasterValue(info.key, confirm.o.code, { active: false }), `"${confirm.o.label}" deactivated`).then(() =>
            setConfirm(null),
          )
        }}
      />
    </div>
  )
}
