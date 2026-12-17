// System Configuration › Masters: every dropdown list of the application, grouped by sidebar section and module.
// Admin (catalogue key system.categories: View / Create / Edit, decided by the Super Admin) can add values, rename
// labels, reorder, activate / deactivate, hide a value on forms (meta.hideOnForm: not offered for new entries, old
// records keep it), tag the lists a value is offered on (shared masters, MasterDef.tags) and import / export CSV. Reserved values (lock) cannot be deactivated; fixed
// lists (the system branches on every value) only allow renaming labels and reordering. Values are never deleted, so
// old records keep theirs. The 15 Master Data category keys open their existing editor (vendor details, plan SD …).
// Server: dd-be src/modules/masters; design: dd-be docs/masters-design.md.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { useCategories, type CategoryKey } from '@/data/network'
import { useApi } from '~/lib/useApi'
import {
  addMasterValue, canAddMasterValue, canEditMasters, editMasterValue, hiddenOnForm, importMaster, loadMasterAll, loadMasterSummary, masterUsage, reorderMaster,
  type MasterInfo, type MasterOption,
} from '~/lib/masters'
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Input, Loading, PageHeader, SearchInput, Select } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { CategoryPanel } from '~/modules/sites/hub/Categories'
import { HubLoad } from '~/modules/sites/hub/kit'

/** Category keys that keep their own editor (extra fields: vendor registration, plan SD amount, location uploads). */
const LEGACY_KEYS = new Set(['projectTypes', 'plans', 'siteTypes', 'settlementTypes', 'machineTypes', 'engineerTypes', 'tisCreatedBy', 'banks', 'bankBranches', 'craAgencies', 'vendors', 'states', 'districts', 'cities', 'payeeAccounts'])

/** Minimal RFC-4180 CSV reader (quoted cells, commas and quotes inside quotes). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"' && text[i + 1] === '"') (cell += '"'), i++
      else if (ch === '"') q = false
      else cell += ch
    } else if (ch === '"') q = true
    else if (ch === ',') row.push(cell), (cell = '')
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell), rows.push(row), (row = []), (cell = '')
    } else cell += ch
  }
  if (cell || row.length) row.push(cell), rows.push(row)
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean))
}

export default function Masters() {
  const { data, loading, error, reload } = useApi(loadMasterSummary, [], { live: false })
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const sel = params.get('key') ?? ''
  const masters = data?.masters ?? []
  const current = masters.find((m) => m.key === sel) ?? masters[0]

  const grouped = useMemo(() => {
    const t = q.trim().toLowerCase()
    const hit = (m: MasterInfo) => !t || [m.title, m.key, m.module, m.description].some((s) => s.toLowerCase().includes(t))
    const out: { section: string; title: string; modules: { module: string; items: MasterInfo[] }[] }[] = []
    for (const [section, title] of Object.entries(data?.sections ?? {})) {
      const items = masters.filter((m) => m.section === section && hit(m))
      if (!items.length) continue
      const mods = [...new Set(items.map((m) => m.module))].sort()
      out.push({ section, title, modules: mods.map((module) => ({ module, items: items.filter((m) => m.module === module).sort((a, b) => a.title.localeCompare(b.title)) })) })
    }
    return out
  }, [data, masters, q])

  if (loading && !data) return <Loading />
  if (error) return <ErrorState message={error} onRetry={reload} />
  const editable = masters.filter((m) => !m.codesLocked).length
  return (
    <div className="space-y-4">
      <PageHeader title="Masters (dropdown lists)" breadcrumbs={[{ label: 'Setup', to: '/setup' }, { label: 'Masters' }]} />
      <p className="-mt-2 text-[13px] text-muted">
        Every dropdown of the application reads one of these {masters.length} lists ({editable} editable, {masters.length - editable} fixed). Values are never deleted:
        deactivate a value to hide it from forms — old records keep it. <Icon name="lock" size={12} className="inline" /> = reserved: the system depends on it.
      </p>
      {!canEditMasters() ? <Alert tone="info">Read only. Changes need the Masters right (Identity & Access › Access control).</Alert> : null}
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <Card className="max-h-[75vh] overflow-y-auto p-2">
          <SearchInput value={q} onChange={(v: string) => setQ(v)} placeholder="Search lists" className="mb-2" />
          {grouped.length === 0 ? <p className="p-3 text-[13px] text-muted">No list matches.</p> : null}
          {grouped.map((g) => (
            <div key={g.section} className="mb-3">
              <div className="px-2 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">{g.title}</div>
              {g.modules.map((mg) => (
                <div key={mg.module} className="mb-1">
                  <div className="px-2 text-[11px] text-subtle">{mg.module}</div>
                  {mg.items.map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setParams({ key: m.key }, { replace: true })}
                      className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[13px] ${current?.key === m.key ? 'bg-brand-50 text-brand-700' : 'hover:bg-sunken'}`}
                    >
                      <span className="flex min-w-0 items-center gap-1 truncate">
                        {m.codesLocked ? <Icon name="lock" size={11} className="shrink-0 text-subtle" /> : null}
                        <span className="truncate">{m.title}</span>
                      </span>
                      <span className="shrink-0 text-[11px] text-muted">{m.counts ? `${m.counts.active}${m.counts.total !== m.counts.active ? `/${m.counts.total}` : ''}` : ''}</span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </Card>
        <div className="min-w-0">{current ? <MasterPanel key={current.key} info={current} onChanged={reload} /> : <EmptyState title="No lists" />}</div>
      </div>
    </div>
  )
}

function MasterPanel({ info, onChanged }: { info: MasterInfo; onChanged: () => void }) {
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-ink">{info.title}</h2>
          {info.description ? <p className="text-[13px] text-muted">{info.description}</p> : null}
          <div className="mt-1 flex flex-wrap gap-1">
            <Badge tone="neutral">{info.key}</Badge>
            {info.codesLocked ? <Badge tone="warning">Fixed list — labels only</Badge> : <Badge tone="success">Editable</Badge>}
            {info.allowInlineAdd ? <Badge tone="brand">Users may add from the form</Badge> : null}
            {info.parentKey ? <Badge tone="neutral">Depends on {info.parentKey}</Badge> : null}
          </div>
        </div>
      </div>
      {info.fields.length ? (
        <details className="text-[12px] text-muted">
          <summary className="cursor-pointer">Used on {info.fields.length} form field{info.fields.length === 1 ? '' : 's'}</summary>
          <ul className="mt-1 list-disc pl-5">{info.fields.map((f) => <li key={f}>{f}</li>)}</ul>
        </details>
      ) : null}
      {LEGACY_KEYS.has(info.key) ? <LegacyCategory catKey={info.key as CategoryKey} /> : <ValuesEditor info={info} onChanged={onChanged} />}
    </Card>
  )
}

/** Master Data category keys keep the Categories editor (vendor details, plan SD amount, location CSV). */
function LegacyCategory({ catKey }: { catKey: CategoryKey }) {
  const cats = useCategories()
  return (
    <HubLoad which={['categories']}>
      <CategoryPanel key={catKey} catKey={catKey} items={cats[catKey] ?? []} />
    </HubLoad>
  )
}

function ValuesEditor({ info, onChanged }: { info: MasterInfo; onChanged: () => void }) {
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
  const fileRef = useRef<HTMLInputElement>(null)
  const canAdd = canAddMasterValue() && !info.codesLocked
  const canEdit = canEditMasters()
  const all = data?.options ?? []
  useEffect(() => setEdit(null), [info.key])

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    return all.filter((o) => (status === 'all' || (status === 'active') === o.active) && (!t || [o.value, o.label, o.parent ?? ''].some((s) => s.toLowerCase().includes(t))))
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
    void done(addMasterValue(info.key, { label: l, parent: info.parentKey ? parent.trim() || undefined : undefined }), `"${l}" added`).then(() => setLabel(''))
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
    if (info.hasUsage) usage = await masterUsage(info.key, o.code).then((u) => u.total).catch(() => undefined)
    setConfirm({ o, usage })
  }
  /** meta.hideOnForm: not offered for new entries; records that store the value keep it */
  const toggleHidden = (o: MasterOption) => {
    setBusy(o.code)
    const hide = !hiddenOnForm(o)
    void done(editMasterValue(info.key, o.code, { meta: { hideOnForm: hide } }), hide ? `"${o.label}" hidden on forms` : `"${o.label}" shown on forms`)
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
    downloadCsv(`master-${info.key}`, ['value', 'label', 'parent', 'description', 'active', 'locked'], all.map((o) => [o.value, o.label, o.parent ?? '', o.description ?? '', o.active ? 'Yes' : 'No', o.locked ? 'Yes' : 'No']))
  /** CSV columns: label (required), value, parent, description — header row optional. */
  const upload = async (file: File) => {
    const lines = parseCsv(await file.text())
    const head = lines[0]?.map((h) => h.toLowerCase()) ?? []
    const hasHead = head.includes('label') || head.includes('value')
    const col = (n: string, d: number) => (hasHead ? head.indexOf(n) : d)
    const [li, vi, pi, di] = [col('label', 0), col('value', 1), col('parent', 2), col('description', 3)]
    const data = (hasHead ? lines.slice(1) : lines)
      .map((r) => ({ label: (r[li] || r[vi] || '').trim(), value: vi >= 0 ? r[vi]?.trim() || undefined : undefined, parent: pi >= 0 ? r[pi]?.trim() || undefined : undefined, description: di >= 0 ? r[di]?.trim() || undefined : undefined }))
      .filter((r) => r.label)
    if (fileRef.current) fileRef.current.value = ''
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
  return (
    <div className="space-y-3">
      {canAdd ? (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-line bg-sunken/40 p-2">
          <div className="min-w-56 flex-1">
            <label className="mb-1 block text-xs font-medium text-ink-soft">New value</label>
            <Input value={label} placeholder={`Add to ${info.title.toLowerCase()}`} onChange={(e: { target: { value: string } }) => setLabel(e.target.value)} onKeyDown={(e: { key: string }) => e.key === 'Enter' && add()} />
          </div>
          {info.parentKey ? (
            <div className="w-56">
              <label className="mb-1 block text-xs font-medium text-ink-soft">Parent ({info.parentKey})</label>
              <Input value={parent} onChange={(e: { target: { value: string } }) => setParent(e.target.value)} />
            </div>
          ) : null}
          <Button icon="plus" loading={busy === 'add'} disabled={!label.trim()} onClick={add}>Add</Button>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={(v: string) => setQ(v)} placeholder="Search values" className="w-56" />
        <Select value={status} onChange={(e: { target: { value: string } }) => setStatus(e.target.value as typeof status)} className="w-36">
          <option value="all">All ({all.length})</option>
          <option value="active">Active ({all.filter((o) => o.active).length})</option>
          <option value="inactive">Inactive ({all.filter((o) => !o.active).length})</option>
        </Select>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="secondary" icon="download" onClick={exportCsv}>Export CSV</Button>
          {canAdd ? (
            <>
              <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
              <Button size="sm" variant="secondary" icon="file" loading={busy === 'import'} onClick={() => fileRef.current?.click()}>Import CSV</Button>
            </>
          ) : null}
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-[13px]">
          <thead className="bg-sunken text-left text-[11px] text-muted uppercase">
            <tr>
              {canEdit ? <th className="w-16 px-2 py-1.5">Order</th> : null}
              <th className="px-2 py-1.5">Label (shown)</th>
              <th className="px-2 py-1.5">Stored value</th>
              {info.parentKey ? <th className="px-2 py-1.5">Parent</th> : null}
              {info.tags ? <th className="px-2 py-1.5">{info.tags.title}</th> : null}
              <th className="px-2 py-1.5">Status</th>
              {canEdit ? <th className="px-2 py-1.5 text-right">Actions</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-2 py-6 text-center text-muted">No values match.</td>
              </tr>
            ) : null}
            {rows.map((o) => {
              const i = all.indexOf(o)
              const filtered = rows.length !== all.length
              return (
                <tr key={o.code} className={`border-t border-line ${o.active ? '' : 'text-muted'}`}>
                  {canEdit ? (
                    <td className="px-2 py-1">
                      <div className="flex gap-0.5">
                        <button type="button" aria-label="Move up" disabled={filtered || i === 0 || !!busy} onClick={() => move(i, -1)} className="rounded px-1 hover:bg-sunken disabled:opacity-30">▲</button>
                        <button type="button" aria-label="Move down" disabled={filtered || i === all.length - 1 || !!busy} onClick={() => move(i, 1)} className="rounded px-1 hover:bg-sunken disabled:opacity-30">▼</button>
                      </div>
                    </td>
                  ) : null}
                  <td className="px-2 py-1">
                    {edit?.code === o.code ? (
                      <div className="flex items-center gap-1">
                        <Input value={edit.label} autoFocus onChange={(e: { target: { value: string } }) => setEdit({ code: o.code, label: e.target.value })} onKeyDown={(e: { key: string }) => (e.key === 'Enter' ? saveLabel() : e.key === 'Escape' ? setEdit(null) : undefined)} />
                        <Button size="sm" loading={busy === o.code} onClick={saveLabel}>Save</Button>
                        <Button size="sm" variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
                      </div>
                    ) : (
                      <span className="flex items-center gap-1">
                        {o.locked ? <span title="Reserved: the system depends on this value"><Icon name="lock" size={12} className="text-warning-700" /></span> : null}
                        {o.label}
                        {o.meta?.legacy ? <Badge tone="neutral">from old records</Badge> : null}
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-1 font-mono text-[12px] text-ink-soft">{o.value}</td>
                  {info.parentKey ? <td className="px-2 py-1">{o.parent ?? ''}</td> : null}
                  {info.tags ? (
                    <td className="px-2 py-1">
                      {tagEdit?.code === o.code ? (
                        <div className="flex flex-col gap-1">
                          {info.tags.options.map((t) => (
                            <label key={t.value} className="flex items-center gap-1.5 text-[12px]">
                              <input
                                type="checkbox"
                                checked={tagEdit.tags.includes(t.value)}
                                onChange={(e) => setTagEdit({ code: o.code, tags: e.target.checked ? [...tagEdit.tags, t.value] : tagEdit.tags.filter((x) => x !== t.value) })}
                              />
                              {t.label}
                            </label>
                          ))}
                          <div className="flex gap-1">
                            <Button size="sm" loading={busy === o.code} disabled={!tagEdit.tags.length} onClick={saveTags}>Save</Button>
                            <Button size="sm" variant="ghost" onClick={() => setTagEdit(null)}>Cancel</Button>
                          </div>
                        </div>
                      ) : (
                        <span className="flex flex-wrap items-center gap-1">
                          {tagsOf(o) ? tagsOf(o)!.map((t) => <Badge key={t} tone="neutral">{tagLabel(t)}</Badge>) : <span className="text-[12px] text-muted">All lists</span>}
                          {canEdit ? (
                            <button type="button" className="text-[12px] text-brand-700 hover:underline" onClick={() => setTagEdit({ code: o.code, tags: tagsOf(o) ?? info.tags!.options.map((t) => t.value) })}>
                              Edit
                            </button>
                          ) : null}
                        </span>
                      )}
                    </td>
                  ) : null}
                  <td className="px-2 py-1">
                    <span className="flex flex-wrap gap-1">
                      {o.active ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Inactive</Badge>}
                      {o.active && hiddenOnForm(o) ? <span title="Not offered for new entries; records that store it keep it"><Badge tone="warning">Hidden on forms</Badge></span> : null}
                    </span>
                  </td>
                  {canEdit ? (
                    <td className="px-2 py-1 text-right whitespace-nowrap">
                      <Button size="sm" variant="ghost" icon="edit" onClick={() => setEdit({ code: o.code, label: o.label })}>Rename</Button>
                      {o.active ? (
                        <Button size="sm" variant="ghost" loading={busy === o.code} onClick={() => toggleHidden(o)} title="Hide on forms: not offered for new entries, old records keep it">
                          {hiddenOnForm(o) ? 'Show on forms' : 'Hide on forms'}
                        </Button>
                      ) : null}
                      {o.locked && o.active ? null : (
                        <Button size="sm" variant="ghost" loading={busy === o.code} onClick={() => void askToggle(o)}>{o.active ? 'Deactivate' : 'Activate'}</Button>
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
          void done(editMasterValue(info.key, confirm.o.code, { active: false }), `"${confirm.o.label}" deactivated`).then(() => setConfirm(null))
        }}
      />
    </div>
  )
}
