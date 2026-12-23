// Access control › Approval chains (RBAC phase 5): maker / checker / approver steps per workflow, configured by the
// Super Admin (everyone else: read-only). Each step is bound to a workflow transition; several steps on a multi-sign
// transition = several approvers before it runs (optionally above an amount). Saved with a reason as a new version;
// rollback through History. The server enforces it only in engine 'new' (legacy / shadow: today's rules).
// Server: /access/chains (backend docs/approval-chains.md).
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { SearchInput, Alert, Badge, Button, Card, Choice, EmptyState, Field, Input, Select, Switch } from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { Icon } from '@/ds/icons'
import * as A from './api'
import { errMsg } from '@/lib/helpers'

const rupees = (p?: number | null) => (p == null ? '' : String(Math.round(p) / 100))
/** Chains whose default is a role list stored with its own editor (approval-chains.md §6). */
const STORE_LABEL: Record<'finance.approval-chain' | 'legal.pvc-policy', { short: string; long: string }> = {
  'finance.approval-chain': { short: 'follows Finance', long: 'Finance › Controls › Approval chain' },
  'legal.pvc-policy': { short: 'follows PVC policy', long: 'Legal › PVC compliance › Policy (verifier / approver / override roles)' },
}
const KIND_LABEL: Record<string, string> = {
  login: 'Login roles',
  ops: 'Operations roles',
  project: 'Functional roles',
  custom: 'Custom roles',
}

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
  if (!items) return <p className="py-6 text-body text-muted">Loading the approval chains…</p>
  const sections = catalog.sections.filter((s) => items.some((c) => c.section === s.key))
  const chain = items.find((c) => c.key === sel)
  const match = (c: A.Chain) => !q || `${c.label} ${c.key}`.toLowerCase().includes(q.toLowerCase())
  return (
    // 18.12.2026: split view like Masters — the list and the chain fill the page and scroll on their own
    <div className="grid gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-[18rem_1fr]">
      <Card className="flex max-h-[60vh] flex-col overflow-hidden lg:max-h-none lg:min-h-0">
        <div className="shrink-0 border-b border-[#e5e9f0] p-2.5">
          <SearchInput value={q} onChange={setQ} placeholder="Search chains" aria-label="Search chains" />
        </div>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-auto p-1.5">
          {sections.map((s) => (
            <div key={s.key} className="mb-2">
              <div className="px-2 pt-2 pb-1 text-caption font-bold tracking-wider text-ink-soft uppercase">{s.label}</div>
              {items
                .filter((c) => c.section === s.key && match(c))
                .map((c) => {
                  const changed = JSON.stringify(c.steps) !== JSON.stringify(c.defaults)
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => setSel(c.key)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-body transition-colors ${sel === c.key ? 'bg-brand-50 font-medium text-brand-800 shadow-[inset_3px_0_0_var(--color-brand-600)]' : 'text-ink hover:bg-[#f8fafd]'}`}
                    >
                      <span>{c.label}</span>
                      {c.approvalOff ? <Badge tone="danger">one person</Badge> : null}
                      {changed ? (
                        <Badge tone="warning">custom</Badge>
                      ) : c.followsStore ? (
                        <Badge tone="neutral">{STORE_LABEL[c.legacyRoles!.store].short}</Badge>
                      ) : null}
                    </button>
                  )
                })}
            </div>
          ))}
        </div>
      </Card>
      <div className="flex min-w-0 flex-col lg:min-h-0">
        {chain ? (
          <ChainEditor
            key={chain.key + (chain.updatedAt ?? '')}
            chain={chain}
            isSA={isSA}
            roles={roles}
            catalog={catalog}
            engine={engine}
            onSaved={load}
          />
        ) : (
          <Card>
            <EmptyState icon="list" title="Pick a chain" />
          </Card>
        )}
      </div>
    </div>
  )
}

function ChainEditor({
  chain,
  isSA,
  roles,
  catalog,
  engine,
  onSaved,
}: {
  chain: A.Chain
  isSA: boolean
  roles: A.AccessRole[]
  catalog: A.Catalog
  engine?: string
  onSaved: () => void
}) {
  const toast = useToast()
  const [steps, setSteps] = useState<A.ChainStep[]>(() => structuredClone(chain.steps))
  const [preview, setPreview] = useState<A.ChainPreview | null>(null)
  const [saving, setSaving] = useState(false)
  const [ask, setAsk] = useState(false)
  const [askApproval, setAskApproval] = useState(false)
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
      .then(
        (r) => (
          toast.success('Approval chain saved', r.version ? `Recorded as version ${r.version}.` : 'No change.'),
          setAsk(false),
          onSaved()
        ),
      )
      .catch((e) => (setErr(errMsg(e)), setAsk(false)))
      .finally(() => setSaving(false))
  }

  return (
    // 18.12.2026 (UI cleanup): header with the chain facts as chips; each step a card with its own header bar
    // 21.12.2026: fixed header and save bar as on User access; only the steps scroll
    <Card className="flex flex-col overflow-hidden lg:min-h-0 lg:flex-1">
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-[#e5e9f0] px-4 py-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-title font-bold text-ink">{chain.label}</h3>
          <p className="mt-0.5 text-label text-muted">{chain.description}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-caption text-ink-soft [&>span]:rounded-md [&>span]:border [&>span]:border-[#e5e9f0] [&>span]:bg-[#f6f8fb] [&>span]:px-1.5 [&>span]:py-0.5">
            <span>
              Key <code className="font-semibold text-ink">{chain.key}</code>
            </span>
            <span>
              Module <code className="font-semibold text-ink">{chain.module}</code>
            </span>
            <span>
              {chain.amount ? (
                <>
                  Amount = <code className="font-semibold text-ink">{chain.amount}</code>
                </>
              ) : (
                'No amount (no thresholds)'
              )}
            </span>
            {chain.updatedBy ? <span>Last change by {chain.updatedBy}</span> : null}
          </div>
        </div>
        {isSA ? (
          <span className="flex flex-wrap items-center gap-2">
            <span
              className="flex items-center gap-2 pr-1 text-body"
              title="Off: whoever may do a step may also do it on an entry of their own"
            >
              <Switch checked={!chain.approvalOff} label="Second person approves" onChange={() => setAskApproval(true)} />
              Second person approves
            </span>
            <Button size="sm" variant="edit-outline" icon="refresh" onClick={() => setSteps(structuredClone(chain.defaults))}>
              Defaults
            </Button>
            <Button size="sm" variant="brand-outline" icon="eye" onClick={() => runPreview()}>
              Preview
            </Button>
          </span>
        ) : (
          <Badge>Read only — the Super Admin edits approval chains</Badge>
        )}
      </div>
      <div className="scrollbar-thin space-y-3 p-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        {chain.legacyRoles ? (
          <Alert tone="info" className="mb-2">
            {chain.followsStore ? (
              <>
                Not saved here yet: the steps follow the role lists stored in {STORE_LABEL[chain.legacyRoles.store].long} (exactly today's
                rule). Saving here makes this chain decide in engine “new”; saving the unchanged defaults keeps it following.
              </>
            ) : (
              <>
                Saved here: in engine “new” this chain decides; {STORE_LABEL[chain.legacyRoles.store].long} keeps deciding in legacy /
                shadow (shadow logs the differences) and is read-only in “new”. “Defaults” = the stored lists; rolling back to a version
                before this chain was saved makes it follow them again.
              </>
            )}{' '}
            The Super Admin acts on these steps only when listed (as today).
          </Alert>
        ) : null}
        {engine !== 'new' ? (
          <Alert tone="info" className="mb-2">
            Engine is “{engine ?? 'legacy'}”: today's rules decide. A saved chain takes effect when the Super Admin switches the engine to
            “new” (shadow mode logs the differences).
          </Alert>
        ) : null}
        {err ? (
          <Alert tone="error" className="mb-2">
            {err}
          </Alert>
        ) : null}
        <ol className="flex flex-col gap-3">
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
                className={`overflow-hidden rounded-xl border border-[#dfe5ee] bg-paper ${drag === i ? 'opacity-50' : ''}`}
              >
                <div className="flex flex-wrap items-center gap-2 border-b border-[#e5e9f0] bg-[#f6f8fb] px-3 py-2">
                  {!ro ? (
                    <span className="cursor-grab text-muted select-none" title="Drag to reorder">
                      <Icon name="grip" size={14} />
                    </span>
                  ) : null}
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-600 text-caption font-bold text-white">
                    {i + 1}
                  </span>
                  <Badge>{b?.label ?? s.step}</Badge>
                  {ro ? (
                    <span className="text-body font-semibold text-ink">{s.label}</span>
                  ) : (
                    <Input
                      className="min-w-48 flex-1"
                      value={s.label}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => upd(i, { label: e.target.value })}
                      aria-label="Step label"
                    />
                  )}
                  {!ro ? (
                    <span className="ml-auto flex gap-1">
                      <Button
                        size="icon-sm"
                        variant="secondary"
                        icon="arrowLeft"
                        className="[&_svg]:rotate-90"
                        aria-label="Move up"
                        onClick={() => move(i, i - 1)}
                        disabled={i === 0}
                      />
                      <Button
                        size="icon-sm"
                        variant="secondary"
                        icon="arrowRight"
                        className="[&_svg]:rotate-90"
                        aria-label="Move down"
                        onClick={() => move(i, i + 1)}
                        disabled={i === steps.length - 1}
                      />
                      {b?.multiSign ? (
                        <Button size="sm" variant="secondary" icon="plus" onClick={() => addSignoff(i)}>
                          Sign-off
                        </Button>
                      ) : null}
                      {extra ? (
                        <Button size="sm" variant="danger-outline" icon="trash" onClick={() => remove(i)}>
                          Remove
                        </Button>
                      ) : null}
                    </span>
                  ) : null}
                </div>
                {b ? (
                  <p className="border-b border-line-soft px-3 py-1.5 text-label text-muted">
                    Today: <code className="text-ink-soft">{b.legacy}</code>
                  </p>
                ) : null}
                <div className="grid gap-x-6 gap-y-4 p-3 md:grid-cols-2">
                  <Field label="Roles that act on this step" hint="Login, Operations, functional and custom roles.">
                    <RolePicker roles={roles} value={s.roleKeys} disabled={ro} onChange={(v) => upd(i, { roleKeys: v })} />
                  </Field>
                  <Field label="…or anyone holding" hint="Catalogue permission (default = today's route rule).">
                    <AltPicker modules={modules} value={s.alternatively} disabled={ro} onChange={(v) => upd(i, { alternatively: v })} />
                  </Field>
                  <div className="flex flex-col gap-2">
                    <span className="flex items-center gap-2 text-body">
                      <Switch
                        checked={s.minDistinctFromPrevious}
                        disabled={ro || !!b?.builtInMakerChecker}
                        label="Maker-checker"
                        onChange={(v: boolean) => upd(i, { minDistinctFromPrevious: v })}
                      />
                      Maker-checker (actor ≠ earlier actors){b?.builtInMakerChecker ? <Badge tone="neutral">built in</Badge> : null}
                    </span>
                    {chain.amount && extra ? (
                      <Field label="Only when the amount is at least (₹)" hint="Empty = always.">
                        <Input
                          type="number"
                          min={0}
                          disabled={ro}
                          value={rupees(s.minAmountPaise)}
                          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                            upd(i, { minAmountPaise: e.target.value === '' ? null : Math.round(Number(e.target.value) * 100) })
                          }
                        />
                      </Field>
                    ) : null}
                  </div>
                  <Field label="Notify when this step is due" hint="Roles, and L1–L5 of the previous signer's reporting line.">
                    <RolePicker
                      roles={roles}
                      value={s.notify.roles}
                      disabled={ro}
                      onChange={(v) => upd(i, { notify: { ...s.notify, roles: v } })}
                      compact
                    />
                    <span className="mt-2 flex flex-wrap gap-2">
                      {[1, 2, 3, 4, 5].map((l) => (
                        <Choice
                          key={l}
                          disabled={ro}
                          checked={s.notify.levels.includes(l)}
                          onChange={(on: boolean) =>
                            upd(i, {
                              notify: { ...s.notify, levels: on ? [...s.notify.levels, l].sort() : s.notify.levels.filter((x) => x !== l) },
                            })
                          }
                        >
                          L{l}
                        </Choice>
                      ))}
                    </span>
                  </Field>
                </div>
                {who ? (
                  <p className="border-t border-line-soft bg-[#f6f8fb] px-3 py-2 text-label text-muted">
                    <span className="font-medium text-ink">Who acts ({who.count}):</span>{' '}
                    {who.users.map((u) => `${u.name} (${roleName(u.role)})`).join(', ') || 'nobody'}
                    {who.count > who.users.length ? ` … +${who.count - who.users.length}` : ''}
                  </p>
                ) : null}
              </li>
            )
          })}
        </ol>
      </div>
      {isSA ? (
        <div className="flex shrink-0 items-center gap-2 border-t border-[#e5e9f0] bg-[#f6f8fb] px-4 py-2.5">
          <p className="min-w-0 flex-1 truncate text-label text-muted">{dirty ? 'You have unsaved changes.' : 'No unsaved changes.'}</p>
          <Button
            size="sm"
            variant="danger-outline"
            icon="x"
            disabled={!dirty || saving}
            onClick={() => setSteps(structuredClone(chain.steps))}
          >
            Discard
          </Button>
          <Button size="sm" icon="check" disabled={!dirty} loading={saving} onClick={() => setAsk(true)}>
            Save…
          </Button>
        </div>
      ) : null}
      <ReasonDialog
        open={askApproval}
        title={chain.approvalOff ? 'A second person approves again?' : 'Switch the second person off?'}
        description={
          chain.approvalOff
            ? `${chain.label}: the person who made an entry can no longer approve it.`
            : `${chain.label}: whoever may approve can then also approve an entry of their own. The history shows it as self-approved.`
        }
        confirmLabel={chain.approvalOff ? 'Switch on' : 'Switch off'}
        tone={chain.approvalOff ? 'primary' : 'danger'}
        label="Reason"
        minLength={3}
        closeOnSuccess
        onClose={() => setAskApproval(false)}
        onConfirm={async (why) => {
          await A.setApprovalOn(chain.key, !!chain.approvalOff, why)
          toast.success('Saved')
          void A.loadAccessMe(true)
          onSaved()
        }}
      />
      <ReasonDialog
        open={ask}
        title={`Save ${chain.label}?`}
        description="Recorded as a new access version (History). Effective when the engine is “new”."
        confirmLabel="Save chain"
        label="Reason"
        minLength={3}
        busy={saving}
        onClose={() => setAsk(false)}
        onConfirm={save}
      />
    </Card>
  )
}

function RolePicker({
  roles,
  value,
  disabled,
  onChange,
  compact,
}: {
  roles: A.AccessRole[]
  value: string[]
  disabled?: boolean
  onChange: (v: string[]) => void
  compact?: boolean
}) {
  const [open, setOpen] = useState(false)
  const active = roles.filter((r) => r.active && r.key !== 'Super Admin')
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1">
        {value.length ? (
          value.map((k) => (
            <Badge key={k} tone={k.startsWith('custom:') ? 'warning' : 'neutral'}>
              {roles.find((r) => r.key === k)?.name ?? k}
            </Badge>
          ))
        ) : (
          <span className="text-label text-muted">{compact ? 'nobody' : 'no role list'}</span>
        )}
        {!disabled ? (
          <Button size="sm" variant={open ? 'secondary' : 'edit-outline'} icon={open ? 'check' : 'edit'} onClick={() => setOpen(!open)}>
            {open ? 'Done' : 'Choose'}
          </Button>
        ) : null}
      </div>
      {open && !disabled ? (
        <div className="mt-1.5 max-h-48 overflow-auto rounded-lg border border-[#dfe5ee] bg-[#f6f8fb] p-2 text-body">
          {(['login', 'ops', 'project', 'custom'] as const).map((kind) => {
            const list = active.filter((r) => r.kind === kind)
            if (!list.length) return null
            return (
              <div key={kind} className="mb-2 last:mb-0">
                <div className="mb-1 text-caption font-bold tracking-wider text-ink-soft uppercase">{KIND_LABEL[kind]}</div>
                <div className="flex flex-wrap gap-2">
                  {list.map((r) => (
                    <Choice
                      key={r.key}
                      checked={value.includes(r.key)}
                      onChange={(on: boolean) => onChange(on ? [...value, r.key] : value.filter((x) => x !== r.key))}
                    >
                      {r.name}
                    </Choice>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

function AltPicker({
  modules,
  value,
  disabled,
  onChange,
}: {
  modules: A.CatalogModule[]
  value: A.ChainAlt[]
  disabled?: boolean
  onChange: (v: A.ChainAlt[]) => void
}) {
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
                <button
                  type="button"
                  className="ml-1 inline-flex align-middle hover:text-danger-700"
                  aria-label="Remove"
                  onClick={() => onChange(value.filter((_, j) => j !== i))}
                >
                  <Icon name="x" size={11} />
                </button>
              ) : null}
            </Badge>
          ))
        ) : (
          <span className="text-label text-muted">no permission path</span>
        )}
      </div>
      {!disabled ? (
        <div className="mt-1.5 grid grid-cols-[1fr_auto] gap-1.5">
          <Select
            className="col-span-2 w-full"
            value={key}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (setKey(e.target.value), setAction(''))}
            aria-label="Module"
          >
            <option value="">— module —</option>
            {modules.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </Select>
          <Select
            className="w-full"
            value={action}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setAction(e.target.value)}
            aria-label="Action"
            disabled={!mod}
          >
            <option value="">— action —</option>
            {(mod?.actions ?? []).map((a) => (
              <option key={a}>{a}</option>
            ))}
          </Select>
          <Button
            size="md"
            variant="secondary"
            icon="plus"
            disabled={!key || !action}
            onClick={() => (onChange([...value.filter((x) => !(x.key === key && x.action === action)), { key, action }]), setAction(''))}
          >
            Add
          </Button>
        </div>
      ) : null}
    </div>
  )
}
