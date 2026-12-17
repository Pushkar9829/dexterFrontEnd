// Access control › Approval chains (RBAC phase 5): maker / checker / approver steps per workflow, configured by the
// Super Admin (everyone else: read-only). Each step is bound to a workflow transition; several steps on a multi-sign
// transition = several approvers before it runs (optionally above an amount). Saved with a reason as a new version;
// rollback through History. The server enforces it only in engine 'new' (legacy / shadow: today's rules).
// Server: /access/chains (backend docs/approval-chains.md).
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Select, Switch } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { ReasonDialog } from '../shared'
import * as A from './api'

const errMsg = (e: unknown) => (e as Error)?.message || 'Something went wrong'
const rupees = (p?: number | null) => (p == null ? '' : String(Math.round(p) / 100))
/** Chains whose default is a role list stored with its own editor (approval-chains.md §6). */
const STORE_LABEL: Record<'finance.approval-chain' | 'legal.pvc-policy', { short: string; long: string }> = {
  'finance.approval-chain': { short: 'follows Finance', long: 'Finance › Controls › Approval chain' },
  'legal.pvc-policy': { short: 'follows PVC policy', long: 'Legal › PVC compliance › Policy (verifier / approver / override roles)' },
}
const KIND_LABEL: Record<string, string> = { login: 'Login roles', ops: 'Operations roles', project: 'Functional roles', custom: 'Custom roles' }

type Props = { isSA: boolean; roles: A.AccessRole[]; catalog: A.Catalog; engine?: string }

export function ChainsTab({ isSA, roles, catalog, engine }: Props) {
  const toast = useToast()
  const [items, setItems] = useState<A.Chain[] | null>(null)
  const [params] = useSearchParams()
  // ?chain=<key>: opened from the Finance approval chain / PVC policy editors ("Managed in Access control › Approval chains")
  const [sel, setSel] = useState<string>(params.get('chain') ?? '')
  const [q, setQ] = useState('')
  const load = () =>
    A.fetchChains()
      .then((r) => (setItems(r.items), setSel((s) => s || r.items[0]?.key || '')))
      .catch((e) => toast.error('Could not load the approval chains', errMsg(e)))
  useEffect(() => {
    load()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!items) return <p className="py-6 text-[13px] text-muted">Loading the approval chains…</p>
  const sections = catalog.sections.filter((s) => items.some((c) => c.section === s.key))
  const chain = items.find((c) => c.key === sel)
  const match = (c: A.Chain) => !q || `${c.label} ${c.key}`.toLowerCase().includes(q.toLowerCase())
  return (
    <div className="grid gap-3 pt-3 lg:grid-cols-[280px_1fr]">
      <Card className="p-2">
        <Input placeholder="Search chains" value={q} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value)} />
        <div className="mt-2 max-h-[70vh] overflow-auto">
          {sections.map((s) => (
            <div key={s.key} className="mb-2">
              <div className="px-2 py-1 text-[11px] font-semibold uppercase text-muted">{s.label}</div>
              {items.filter((c) => c.section === s.key && match(c)).map((c) => {
                const changed = JSON.stringify(c.steps) !== JSON.stringify(c.defaults)
                return (
                  <button key={c.key} type="button" onClick={() => setSel(c.key)} className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[13px] ${sel === c.key ? 'bg-brand-50 text-ink' : 'text-ink hover:bg-sunken'}`}>
                    <span>{c.label}</span>
                    {changed ? <Badge tone="warning">custom</Badge> : c.followsStore ? <Badge tone="neutral">{STORE_LABEL[c.legacyRoles!.store].short}</Badge> : null}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </Card>
      {chain ? <ChainEditor key={chain.key + (chain.updatedAt ?? '')} chain={chain} isSA={isSA} roles={roles} catalog={catalog} engine={engine} onSaved={load} /> : <EmptyState icon="list" title="Pick a chain" />}
    </div>
  )
}

function ChainEditor({ chain, isSA, roles, catalog, engine, onSaved }: { chain: A.Chain; isSA: boolean; roles: A.AccessRole[]; catalog: A.Catalog; engine?: string; onSaved: () => void }) {
  const toast = useToast()
  const [steps, setSteps] = useState<A.ChainStep[]>(() => structuredClone(chain.steps))
  const [preview, setPreview] = useState<A.ChainPreview | null>(null)
  const [saving, setSaving] = useState(false)
  const [ask, setAsk] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const dirty = JSON.stringify(steps) !== JSON.stringify(chain.steps)
  const ro = !isSA
  const bindingOf = (s: string) => chain.bindings.find((b) => b.step === s)
  const modules = useMemo(() => catalog.sections.flatMap((s) => s.modules), [catalog])
  const roleName = (k: string) => roles.find((r) => r.key === k)?.name ?? k

  const runPreview = (list = steps) =>
    A.previewChain(chain.key, list)
      .then((p) => (setPreview(p), setErr(null)))
      .catch((e) => setErr(errMsg(e)))
  useEffect(() => {
    runPreview(chain.steps)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const upd = (i: number, patch: Partial<A.ChainStep>) => setSteps((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const move = (from: number, to: number) =>
    setSteps((xs) => {
      if (to < 0 || to >= xs.length || from === to) return xs
      const next = [...xs]
      const [it] = next.splice(from, 1)
      next.splice(to, 0, it!)
      return next
    })
  const addSignoff = (i: number) =>
    setSteps((xs) => {
      const base = xs[i]!
      const next = [...xs]
      next.splice(i + 1, 0, { ...structuredClone(base), id: undefined, label: `${base.label} (additional sign-off)`, minAmountPaise: null })
      return next
    })
  const remove = (i: number) => setSteps((xs) => xs.filter((_, j) => j !== i))
  const save = (reason: string) => {
    setSaving(true)
    A.saveChain(chain.key, steps, reason)
      .then((r) => (toast.success('Approval chain saved', r.version ? `Recorded as version ${r.version}.` : 'No change.'), setAsk(false), onSaved()))
      .catch((e) => (setErr(errMsg(e)), setAsk(false)))
      .finally(() => setSaving(false))
  }

  return (
    <Card className="p-3">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-ink">{chain.label}</h3>
          <p className="text-[12px] text-muted">{chain.description}</p>
          <p className="mt-1 text-[11px] text-muted">
            Key <code>{chain.key}</code> · module <code>{chain.module}</code>
            {chain.amount ? <> · amount = <code>{chain.amount}</code></> : ' · no amount (no thresholds)'}
            {chain.updatedBy ? ` · last change by ${chain.updatedBy}` : ''}
          </p>
        </div>
        {isSA ? (
          <span className="flex gap-2">
            <Button size="sm" variant="secondary" disabled={!dirty || saving} onClick={() => setSteps(structuredClone(chain.steps))}>Discard</Button>
            <Button size="sm" variant="secondary" onClick={() => setSteps(structuredClone(chain.defaults))}>Defaults</Button>
            <Button size="sm" variant="secondary" onClick={() => runPreview()}>Preview</Button>
            <Button size="sm" disabled={!dirty} loading={saving} onClick={() => setAsk(true)}>Save…</Button>
          </span>
        ) : (
          <Badge>Read only — the Super Admin edits approval chains</Badge>
        )}
      </div>
      {chain.legacyRoles ? (
        <Alert tone="info" className="mb-2">
          {chain.followsStore
            ? <>Not saved here yet: the steps follow the role lists stored in {STORE_LABEL[chain.legacyRoles.store].long} (exactly today's rule). Saving here makes this chain decide in engine “new”; saving the unchanged defaults keeps it following.</>
            : <>Saved here: in engine “new” this chain decides; {STORE_LABEL[chain.legacyRoles.store].long} keeps deciding in legacy / shadow (shadow logs the differences) and is read-only in “new”. “Defaults” = the stored lists; rolling back to a version before this chain was saved makes it follow them again.</>}
          {' '}The Super Admin acts on these steps only when listed (as today).
        </Alert>
      ) : null}
      {engine !== 'new' ? <Alert tone="info" className="mb-2">Engine is “{engine ?? 'legacy'}”: today's rules decide. A saved chain takes effect when the Super Admin switches the engine to “new” (shadow mode logs the differences).</Alert> : null}
      {err ? <Alert tone="error" className="mb-2">{err}</Alert> : null}
      <ol className="flex flex-col gap-2">
        {steps.map((s, i) => {
          const b = bindingOf(s.step)
          const who = preview?.steps[i]
          const extra = steps.slice(0, i).some((x) => x.step === s.step)
          return (
            <li
              key={(s.id ?? 'new') + i}
              draggable={!ro}
              onDragStart={() => setDrag(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => (drag != null ? move(drag, i) : null, setDrag(null))}
              className={`rounded border border-line p-2 ${drag === i ? 'opacity-50' : ''}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                {!ro ? <span className="cursor-grab select-none text-muted" title="Drag to reorder">⋮⋮</span> : null}
                <Badge tone="info">{i + 1}</Badge>
                <Badge>{b?.label ?? s.step}</Badge>
                <Input className="w-72" disabled={ro} value={s.label} onChange={(e: React.ChangeEvent<HTMLInputElement>) => upd(i, { label: e.target.value })} aria-label="Step label" />
                {!ro ? (
                  <span className="ml-auto flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => move(i, i - 1)} disabled={i === 0}>↑</Button>
                    <Button size="sm" variant="ghost" onClick={() => move(i, i + 1)} disabled={i === steps.length - 1}>↓</Button>
                    {b?.multiSign ? <Button size="sm" variant="ghost" onClick={() => addSignoff(i)}>+ sign-off</Button> : null}
                    {extra ? <Button size="sm" variant="ghost" onClick={() => remove(i)}>Remove</Button> : null}
                  </span>
                ) : null}
              </div>
              {b ? <p className="mt-1 text-[11px] text-muted">Today: {b.legacy}</p> : null}
              <div className="mt-2 grid gap-3 md:grid-cols-2">
                <Field label="Roles that act on this step" hint="Login, Operations, functional and custom roles.">
                  <RolePicker roles={roles} value={s.roleKeys} disabled={ro} onChange={(v) => upd(i, { roleKeys: v })} />
                </Field>
                <Field label="…or anyone holding" hint="Catalogue permission (default = today's route rule).">
                  <AltPicker modules={modules} value={s.alternatively} disabled={ro} onChange={(v) => upd(i, { alternatively: v })} />
                </Field>
                <div className="flex flex-col gap-2">
                  <span className="flex items-center gap-2 text-[13px]">
                    <Switch checked={s.minDistinctFromPrevious} disabled={ro || !!b?.builtInMakerChecker} label="Maker-checker" onChange={(v: boolean) => upd(i, { minDistinctFromPrevious: v })} />
                    Maker-checker (actor ≠ earlier actors){b?.builtInMakerChecker ? <Badge tone="neutral">built in</Badge> : null}
                  </span>
                  {chain.amount && extra ? (
                    <Field label="Only when the amount is at least (₹)" hint="Empty = always.">
                      <Input type="number" min={0} disabled={ro} value={rupees(s.minAmountPaise)} onChange={(e: React.ChangeEvent<HTMLInputElement>) => upd(i, { minAmountPaise: e.target.value === '' ? null : Math.round(Number(e.target.value) * 100) })} />
                    </Field>
                  ) : null}
                </div>
                <Field label="Notify when this step is due" hint="Roles, and L1–L5 of the previous signer's reporting line.">
                  <RolePicker roles={roles} value={s.notify.roles} disabled={ro} onChange={(v) => upd(i, { notify: { ...s.notify, roles: v } })} compact />
                  <span className="mt-1 flex gap-2 text-[12px]">
                    {[1, 2, 3, 4, 5].map((l) => (
                      <label key={l} className="flex items-center gap-1">
                        <input type="checkbox" disabled={ro} checked={s.notify.levels.includes(l)} onChange={(e) => upd(i, { notify: { ...s.notify, levels: e.target.checked ? [...s.notify.levels, l].sort() : s.notify.levels.filter((x) => x !== l) } })} />
                        L{l}
                      </label>
                    ))}
                  </span>
                </Field>
              </div>
              {who ? (
                <p className="mt-2 text-[12px] text-muted">
                  <span className="font-medium text-ink">Who acts ({who.count}):</span> {who.users.map((u) => `${u.name} (${roleName(u.role)})`).join(', ') || 'nobody'}
                  {who.count > who.users.length ? ` … +${who.count - who.users.length}` : ''}
                </p>
              ) : null}
            </li>
          )
        })}
      </ol>
      <ReasonDialog
        open={ask}
        title={`Save ${chain.label}?`}
        description="Recorded as a new access version (History). Effective when the engine is “new”."
        confirmLabel="Save chain"
        reasonLabel="Reason"
        minReason={3}
        busy={saving}
        onClose={() => setAsk(false)}
        onConfirm={save}
      />
    </Card>
  )
}

function RolePicker({ roles, value, disabled, onChange, compact }: { roles: A.AccessRole[]; value: string[]; disabled?: boolean; onChange: (v: string[]) => void; compact?: boolean }) {
  const [open, setOpen] = useState(false)
  const active = roles.filter((r) => r.active && r.key !== 'Super Admin')
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1">
        {value.length ? value.map((k) => <Badge key={k} tone={k.startsWith('custom:') ? 'warning' : 'neutral'}>{roles.find((r) => r.key === k)?.name ?? k}</Badge>) : <span className="text-[12px] text-muted">{compact ? 'nobody' : 'no role list'}</span>}
        {!disabled ? <Button size="sm" variant="ghost" onClick={() => setOpen(!open)}>{open ? 'Done' : 'Choose'}</Button> : null}
      </div>
      {open && !disabled ? (
        <div className="mt-1 max-h-48 overflow-auto rounded border border-line p-2 text-[12px]">
          {(['login', 'ops', 'project', 'custom'] as const).map((kind) => {
            const list = active.filter((r) => r.kind === kind)
            if (!list.length) return null
            return (
              <div key={kind} className="mb-1">
                <div className="font-semibold text-muted">{KIND_LABEL[kind]}</div>
                {list.map((r) => (
                  <label key={r.key} className="flex items-center gap-1.5">
                    <input type="checkbox" checked={value.includes(r.key)} onChange={(e) => onChange(e.target.checked ? [...value, r.key] : value.filter((x) => x !== r.key))} />
                    {r.name}
                  </label>
                ))}
              </div>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

function AltPicker({ modules, value, disabled, onChange }: { modules: A.CatalogModule[]; value: A.ChainAlt[]; disabled?: boolean; onChange: (v: A.ChainAlt[]) => void }) {
  const [key, setKey] = useState('')
  const [action, setAction] = useState('')
  const mod = modules.find((m) => m.key === key)
  const label = (k: string) => modules.find((m) => m.key === k)?.label ?? k
  return (
    <div>
      <div className="flex flex-wrap gap-1">
        {value.length ? (
          value.map((a, i) => (
            <Badge key={`${a.key}|${a.action}`} tone="info">
              {label(a.key)} · {a.action}
              {!disabled ? (
                <button type="button" className="ml-1" aria-label="Remove" onClick={() => onChange(value.filter((_, j) => j !== i))}>
                  ×
                </button>
              ) : null}
            </Badge>
          ))
        ) : (
          <span className="text-[12px] text-muted">no permission path</span>
        )}
      </div>
      {!disabled ? (
        <div className="mt-1 flex gap-1">
          <Select className="w-56" value={key} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (setKey(e.target.value), setAction(''))} aria-label="Module">
            <option value="">— module —</option>
            {modules.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </Select>
          <Select className="w-32" value={action} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setAction(e.target.value)} aria-label="Action" disabled={!mod}>
            <option value="">— action —</option>
            {(mod?.actions ?? []).map((a) => (
              <option key={a}>{a}</option>
            ))}
          </Select>
          <Button size="sm" variant="secondary" disabled={!key || !action} onClick={() => (onChange([...value.filter((x) => !(x.key === key && x.action === action)), { key, action }]), setAction(''))}>
            Add
          </Button>
        </div>
      ) : null}
    </div>
  )
}
