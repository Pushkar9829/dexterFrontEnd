// Setup › SLA rules (v2). API mode: stored on the server (/setup-config/sla-rules — read by all staff, changed by
// Super Admin / Admin, every change audited). A rule linked to a workflow module sets the due time of that module's new
// workflow tasks, which the escalation job then escalates. Without a backend: the current app's sample values, kept in
// the page only (SampleDataNote).
import { useMemo, useState } from 'react'
import { downloadCsv } from '@/lib/export'
import { useRole } from '@/lib/rbac'
import { WF_MODULES } from '@/data/workflow'
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, ErrorState, Field, Input, Modal, PageHeader, SearchInput, Select, StatCard, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { apiEnabled, errMsg, isConfigAdmin, slaApi, type ApiSlaRule, type SlaBody } from './api'
import { useComplaintMeta } from '~/modules/service/lib'
import { INITIAL_RULES, type SlaCategory, type SlaRule, type SlaSeverity } from './sampleData'
import { Fact, FormError, IconAction, SampleDataNote, ev, fmtHours, today, useServerRows, useUrlFilters } from './shared'

/** Active rules of this category drive the complaint resolution SLA on the server (one per severity = complaint priority). */
const COMPLAINT_CATEGORY: SlaCategory = 'Complaint Resolution'
const CATEGORIES: SlaCategory[] = ['Operations & CBR', 'ATM Maintenance (FLM/SLM)', 'Reconciliation & Disputes', 'KYC & Onboarding', 'Settlement & Payout', COMPLAINT_CATEGORY]
const SEVERITY_TONE: Record<SlaSeverity, string> = { Critical: 'danger', High: 'warning', Medium: 'info', Low: 'neutral' }
type Form = { code: string; name: string; category: SlaCategory; severity: SlaSeverity; target: string; threshold: string; tier: string; action: string; desc: string; module: string }

const fromApi = (r: ApiSlaRule): SlaRule => ({
  id: r.ruleCode, ruleCode: r.ruleCode, ruleName: r.ruleName, category: r.category as SlaCategory, severity: r.severity as SlaSeverity, targetHours: r.targetHours,
  warningHours: r.warningHours, escalationTier: r.escalationTier, breachAction: r.breachAction, status: r.status, description: r.description, lastUpdated: r.updatedAt?.slice(0, 10), module: r.module,
})
const warningText = (r: SlaRule) => (r.warningHours ? `${fmtHours(r.warningHours)} (${Math.round((r.warningHours / r.targetHours) * 100)}%)` : '—')

export default function SlaRules() {
  const toast = useToast()
  const role = useRole()
  const canWrite = !apiEnabled || isConfigAdmin(role)
  const server = useServerRows(slaApi.list, fromApi)
  const [local, setLocal] = useState<SlaRule[]>(INITIAL_RULES)
  const rules = server.rows ?? (apiEnabled ? [] : local)
  const f = useUrlFilters(['q', 'category', 'severity', 'status'] as const)
  const search = f.get('q')
  const [view, setView] = useState<SlaRule | null>(null)
  const [editing, setEditing] = useState<SlaRule | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [del, setDel] = useState<SlaRule | null>(null)
  const [busy, setBusy] = useState(false)

  const stats = useMemo(
    () => ({
      active: rules.filter((r) => r.status === 'Active').length,
      critical: rules.filter((r) => r.severity === 'Critical' && r.status === 'Active').length,
      high: rules.filter((r) => r.severity === 'High' && r.status === 'Active').length,
      total: rules.length,
    }),
    [rules],
  )

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    const cat = f.get('category'), sev = f.get('severity'), st = f.get('status')
    return rules.filter(
      (r) =>
        (!q || r.ruleCode.toLowerCase().includes(q) || r.ruleName.toLowerCase().includes(q) || r.category.toLowerCase().includes(q) || r.breachAction.toLowerCase().includes(q)) &&
        (!cat || r.category === cat) &&
        (!sev || r.severity === sev) &&
        (!st || r.status === st),
    )
  }, [rules, search, f])

  const openCreate = () => {
    setEditing(null)
    setErrors({})
    setFormError(null)
    setForm({ code: `SLA-RULE-${String(rules.length + 1).padStart(3, '0')}`, name: '', category: 'Operations & CBR', severity: 'Medium', target: '4', threshold: '3', tier: 'Level 1 → Level 2', action: 'SMS / Email to Operations Lead', desc: '', module: '' })
  }
  const openEdit = (r: SlaRule) => {
    setEditing(r)
    setErrors({})
    setFormError(null)
    setForm({ code: r.ruleCode, name: r.ruleName, category: r.category, severity: r.severity, target: String(r.targetHours), threshold: r.warningHours ? String(r.warningHours) : '', tier: r.escalationTier, action: r.breachAction, desc: r.description || '', module: r.module ?? '' })
  }
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((x) => (x ? { ...x, [k]: v } : x))
    setErrors((x) => ({ ...x, [k]: undefined }))
    setFormError(null)
  }

  const save = async () => {
    if (!form || busy) return
    const e: typeof errors = {}
    const target = Number(form.target)
    const warn = form.threshold.trim() ? Number(form.threshold) : undefined
    if (!form.code.trim()) e.code = 'Enter the rule code.'
    else if (!/^[A-Za-z0-9][A-Za-z0-9-]{2,39}$/.test(form.code.trim())) e.code = 'Use letters, digits and - (3-40 characters).'
    if (form.name.trim().length < 2) e.name = 'Enter the rule name.'
    if (!form.target.trim() || !(target > 0) || target > 2160) e.target = 'Enter the target resolution time in hours (more than 0).'
    if (warn !== undefined && (!(warn > 0) || warn >= target)) e.threshold = 'The warning must be more than 0 and shorter than the target.'
    if (!editing && rules.some((r) => r.ruleCode.toUpperCase() === form.code.trim().toUpperCase())) e.code = 'This rule code already exists.'
    setErrors(e)
    if (Object.keys(e).length) return
    const body: SlaBody = {
      ruleCode: form.code.trim().toUpperCase(), ruleName: form.name.trim(), category: form.category, severity: form.severity, targetHours: target, warningHours: warn,
      escalationTier: form.tier.trim(), breachAction: form.action.trim(), description: form.desc.trim(), status: editing?.status ?? 'Active', module: form.module || null,
    }
    if (apiEnabled) {
      setBusy(true)
      try {
        if (editing) {
          const { ruleCode: _c, status: _s, ...patch } = body
          await slaApi.update(editing.ruleCode, patch)
          toast.success(`Rule ${editing.ruleCode} updated`)
        } else {
          await slaApi.create(body)
          toast.success(`New SLA rule ${body.ruleCode} created`)
        }
        setForm(null)
        server.reload()
        useComplaintMeta.invalidate() // complaint slaHours come from these rules: no reload needed to see a change
      } catch (err) {
        setFormError(errMsg(err))
      } finally {
        setBusy(false)
      }
      return
    }
    const next: Omit<SlaRule, 'id' | 'status'> = {
      ruleCode: body.ruleCode, ruleName: body.ruleName, category: form.category, severity: form.severity, targetHours: target, warningHours: warn,
      escalationTier: body.escalationTier, breachAction: body.breachAction, description: body.description, lastUpdated: today(),
    }
    if (editing) {
      setLocal((prev) => prev.map((r) => (r.id === editing.id ? { ...r, ...next, ruleCode: r.ruleCode } : r)))
      toast.success(`Rule ${editing.ruleCode} updated`)
    } else {
      setLocal((prev) => [{ id: `sla-${Date.now()}`, status: 'Active', ...next }, ...prev])
      toast.success(`New SLA rule ${body.ruleCode} created`)
    }
    setForm(null)
  }

  const toggleStatus = async (r: SlaRule) => {
    const next = r.status === 'Active' ? 'Inactive' : 'Active'
    if (apiEnabled) {
      if (busy) return
      setBusy(true)
      try {
        await slaApi.update(r.ruleCode, { status: next })
        toast.info(`Rule ${r.ruleCode} is now ${next}`)
        server.reload()
        useComplaintMeta.invalidate() // complaint slaHours come from these rules: no reload needed to see a change
      } catch (err) {
        toast.error(errMsg(err))
      } finally {
        setBusy(false)
      }
      return
    }
    setLocal((prev) => prev.map((x) => (x.id === r.id ? { ...x, status: next } : x)))
    toast.info(`Rule ${r.ruleCode} is now ${next}`)
  }

  const remove = async () => {
    if (!del) return
    if (apiEnabled) {
      setBusy(true)
      try {
        await slaApi.remove(del.ruleCode)
        toast.info(`Rule ${del.ruleCode} deleted`)
        setDel(null)
        server.reload()
        useComplaintMeta.invalidate() // complaint slaHours come from these rules: no reload needed to see a change
      } catch (err) {
        toast.error(errMsg(err))
      } finally {
        setBusy(false)
      }
      return
    }
    setLocal((prev) => prev.filter((r) => r.id !== del.id))
    toast.info(`Rule ${del.ruleCode} deleted`)
    setDel(null)
  }

  const exportCsv = async () => {
    if (apiEnabled) {
      try {
        await slaApi.exportCsv({ q: search || undefined, category: f.get('category') || undefined, severity: f.get('severity') || undefined, status: f.get('status') || undefined }, `sla-rules-${today()}`)
        toast.success('SLA rules exported')
      } catch (err) {
        toast.error(errMsg(err, 'Export failed'))
      }
      return
    }
    downloadCsv(
      `sla-rules-${today()}`,
      ['#', 'Rule Code', 'Rule Name', 'Category', 'Severity', 'Target Resolution Time', 'Warning Threshold', 'Escalation Tier', 'Breach Action', 'Status'],
      filtered.map((r, i) => [String(i + 1), r.ruleCode, r.ruleName, r.category, r.severity, fmtHours(r.targetHours), warningText(r), r.escalationTier, r.breachAction, r.status]),
    )
    toast.success('SLA rules exported')
  }

  const index = new Map(filtered.map((r, i) => [r.id, i + 1]))
  const columns = [
    { key: 'n', header: '#', cell: (r: SlaRule) => <span className="text-muted tabular-nums">{index.get(r.id)}</span> },
    { key: 'code', header: 'Rule code', cell: (r: SlaRule) => <span className="font-mono text-xs font-semibold text-brand-700">{r.ruleCode}</span> },
    {
      key: 'name',
      header: 'Rule name',
      cell: (r: SlaRule) => (
        <div className="max-w-[260px]">
          <p className="truncate font-medium text-ink" title={r.ruleName}>{r.ruleName}</p>
          {r.description ? <p className="truncate text-xs text-muted" title={r.description}>{r.description}</p> : null}
        </div>
      ),
    },
    { key: 'cat', header: 'Category', cell: (r: SlaRule) => <span className="whitespace-nowrap">{r.category}</span> },
    { key: 'sev', header: 'Severity', cell: (r: SlaRule) => <Badge tone={SEVERITY_TONE[r.severity]}>{r.severity}</Badge> },
    { key: 'target', header: 'Target time', cell: (r: SlaRule) => <span className="font-medium whitespace-nowrap">{fmtHours(r.targetHours)}</span> },
    { key: 'warn', header: 'Warning threshold', cell: (r: SlaRule) => <span className="whitespace-nowrap text-ink-soft">{warningText(r)}</span> },
    { key: 'tier', header: 'Escalation tier', cell: (r: SlaRule) => <span className="whitespace-nowrap">{r.escalationTier || '—'}</span> },
    ...(apiEnabled ? [{ key: 'mod', header: 'Workflow module', cell: (r: SlaRule) => (r.module ? <Badge tone="brand">{r.module}</Badge> : <span className="text-subtle">—</span>) }] : []),
    { key: 'action', header: 'Breach action', cell: (r: SlaRule) => <span className="block max-w-[200px] truncate" title={r.breachAction}>{r.breachAction || '—'}</span> },
    {
      key: 'status',
      header: 'Status',
      cell: (r: SlaRule) =>
        canWrite ? (
          <button type="button" disabled={busy} onClick={() => void toggleStatus(r)} title={r.status === 'Active' ? 'Deactivate' : 'Activate'}>
            <Badge tone={r.status === 'Active' ? 'success' : 'neutral'} dot>{r.status}</Badge>
          </button>
        ) : (
          <Badge tone={r.status === 'Active' ? 'success' : 'neutral'} dot>{r.status}</Badge>
        ),
    },
    {
      key: 'x',
      header: 'Action',
      cell: (r: SlaRule) => (
        <div className="flex items-center gap-0.5">
          <IconAction icon="eye" label="View rule details" onClick={() => setView(r)} />
          {canWrite ? <IconAction icon="edit" label="Edit rule" onClick={() => openEdit(r)} /> : null}
          {canWrite ? <IconAction icon="trash" label="Delete rule" danger onClick={() => setDel(r)} /> : null}
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <PageHeader
        title="SLA rules"
        breadcrumbs={[{ label: 'Onboarding', to: '/onboarding' }, { label: 'Setup', to: '/setup' }, { label: 'SLA rules' }]}
        actions={
          <>
            <Button variant="secondary" icon="download" onClick={() => void exportCsv()}>Export CSV</Button>
            {canWrite ? <Button icon="plus" onClick={openCreate}>New SLA rule</Button> : null}
          </>
        }
      />
      <p className="-mt-2 text-[13px] text-muted">
        Define service level agreements, turnaround targets, warning thresholds and penalty triggers.
        {apiEnabled ? ' A rule linked to a workflow module sets the due time of that module’s new workflow tasks; overdue tasks are escalated by the escalation matrix.' : null}
        {apiEnabled && !canWrite ? ' Only Super Admin and Admin can change SLA rules.' : null}
      </p>
      {apiEnabled ? null : <SampleDataNote what="SLA rule configuration" />}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Active SLA rules" value={stats.active} hint={`Of ${stats.total} total rules`} icon="checkCircle" tone="success" />
        <StatCard label="Critical priority" value={stats.critical} hint="High-impact operational targets (active)" icon="shield" tone="warning" />
        <StatCard label="High priority rules" value={stats.high} hint="Dispute & payout compliance (active)" icon="alertTriangle" tone="warning" />
      </div>

      <Card className="flex min-h-0 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
          <SearchInput className="w-full sm:w-72" value={search} onChange={(v: string) => f.set('q', v)} placeholder="Search rule code, name, action…" />
          <Select className="w-full sm:w-56" value={f.get('category')} onChange={ev((v) => f.set('category', v))} aria-label="Category">
            <option value="">All categories</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </Select>
          <Select className="w-full sm:w-40" value={f.get('severity')} onChange={ev((v) => f.set('severity', v))} aria-label="Severity">
            <option value="">All severities</option>
            {(['Critical', 'High', 'Medium', 'Low'] as const).map((c) => <option key={c}>{c}</option>)}
          </Select>
          <Select className="w-full sm:w-36" value={f.get('status')} onChange={ev((v) => f.set('status', v))} aria-label="Status">
            <option value="">All statuses</option>
            <option>Active</option>
            <option>Inactive</option>
          </Select>
          {f.active ? <Button variant="ghost" size="sm" icon="x" onClick={f.clear}>Clear</Button> : null}
        </div>
        {server.error ? (
          <ErrorState message={server.error} onRetry={server.reload} />
        ) : (
          <DataTable
            columns={columns}
            rows={filtered}
            rowKey={(r: SlaRule) => r.id}
            loading={server.loading && !server.rows}
            minWidth={apiEnabled ? 1360 : 1240}
            empty={<EmptyState icon="clock" title="No SLA rules found" description={rules.length ? 'No SLA rules match the selected filters.' : 'No SLA rules yet.'} />}
          />
        )}
        <div className="flex flex-col gap-1 border-t border-line px-4 py-2 text-xs text-muted sm:flex-row sm:justify-between">
          <span>Showing <b className="text-ink tabular-nums">{filtered.length}</b> of <b className="text-ink tabular-nums">{rules.length}</b> SLA rules</span>
          <span>Rules trigger docket alerts on reaching warning thresholds</span>
        </div>
      </Card>

      <Modal
        open={!!view}
        title={view ? `SLA rule: ${view.ruleCode}` : ''}
        description={view?.ruleName}
        size="lg"
        onClose={() => setView(null)}
        footer={
          <div className="flex w-full items-center justify-between">
            <span className="text-xs text-muted">Last modified: {view?.lastUpdated || '—'}</span>
            <Button variant="secondary" onClick={() => setView(null)}>Close</Button>
          </div>
        }
      >
        {view ? (
          <dl className="grid gap-3 sm:grid-cols-2">
            <Fact label="Category">{view.category}</Fact>
            <Fact label="Severity"><Badge tone={SEVERITY_TONE[view.severity]}>{view.severity}</Badge></Fact>
            <Fact label="Target resolution"><b className="text-brand-700">{fmtHours(view.targetHours)}</b></Fact>
            <Fact label="Warning threshold">{warningText(view)}</Fact>
            <Fact label="Escalation tier">{view.escalationTier}</Fact>
            <Fact label="Status">{view.status}</Fact>
            {apiEnabled ? <Fact label="Workflow module (task due time)" wide>{view.module ?? 'Not linked'}</Fact> : null}
            <Fact label="Breach and penalty action" wide>{view.breachAction}</Fact>
            {view.description ? <Fact label="Description and operational scope" wide>{view.description}</Fact> : null}
          </dl>
        ) : null}
      </Modal>

      <Modal
        open={!!form}
        title={editing ? `Edit rule: ${editing.ruleCode}` : 'Create new SLA rule'}
        description="Configure resolution targets, warning thresholds, escalation routing and breach actions."
        size="xl"
        onClose={() => (busy ? undefined : setForm(null))}
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setForm(null)}>Cancel</Button>
            <Button loading={busy} onClick={() => void save()}>{editing ? 'Save changes' : 'Create rule'}</Button>
          </>
        }
      >
        {form ? (
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <FormError message={formError} />
            <Field label="Rule code" required error={errors.code} hint={editing ? 'Codes cannot be changed after creation.' : undefined} htmlFor="sla-code">
              <Input id="sla-code" className="font-mono" invalid={!!errors.code} value={form.code} disabled={!!editing} onChange={ev((v) => set('code', v.toUpperCase()))} />
            </Field>
            <Field label="Rule name" required error={errors.name} htmlFor="sla-name">
              <Input id="sla-name" invalid={!!errors.name} placeholder="e.g. Daily CBR Cash Replenishment" value={form.name} onChange={ev((v) => set('name', v))} />
            </Field>
            <Field
              label="Category"
              htmlFor="sla-cat"
              hint={form.category === COMPLAINT_CATEGORY ? 'An active rule sets the resolution SLA of new complaints whose priority equals this severity (built-in defaults: Critical 24 h, High 48 h, Medium 72 h, Low 120 h).' : undefined}
            >
              <Select id="sla-cat" value={form.category} onChange={ev((v) => set('category', v as SlaCategory))}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="Severity level" htmlFor="sla-sev">
              <Select id="sla-sev" value={form.severity} onChange={ev((v) => set('severity', v as SlaSeverity))}>
                <option value="Critical">Critical (Immediate breach action)</option>
                <option value="High">High (Urgent incident)</option>
                <option value="Medium">Medium (Standard SLA)</option>
                <option value="Low">Low (Informational SLA)</option>
              </Select>
            </Field>
            <Field label="Target resolution time (hours)" required error={errors.target} htmlFor="sla-target">
              <Input id="sla-target" type="number" min={0.25} step={0.25} invalid={!!errors.target} placeholder="e.g. 4" value={form.target} onChange={ev((v) => set('target', v))} />
            </Field>
            <Field label="Warning threshold (hours)" error={errors.threshold} hint="Optional; shorter than the target" htmlFor="sla-warn">
              <Input id="sla-warn" type="number" min={0.25} step={0.25} invalid={!!errors.threshold} placeholder="e.g. 3" value={form.threshold} onChange={ev((v) => set('threshold', v))} />
            </Field>
            <Field label="Escalation tier routing" htmlFor="sla-tier">
              <Input id="sla-tier" placeholder="e.g. Level 1 → Level 2 (Zonal Lead)" value={form.tier} onChange={ev((v) => set('tier', v))} />
            </Field>
            <Field label="Breach / penalty action" htmlFor="sla-act">
              <Input id="sla-act" placeholder="e.g. Auto-Docket + Fine ₹500/day" value={form.action} onChange={ev((v) => set('action', v))} />
            </Field>
            {apiEnabled ? (
              <Field label="Workflow module" hint="New tasks of this module are due after the target time (one active rule per module)." htmlFor="sla-mod" className="sm:col-span-2">
                <Select id="sla-mod" value={form.module} onChange={ev((v) => set('module', v))}>
                  <option value="">Not linked</option>
                  {WF_MODULES.map((m) => <option key={m}>{m}</option>)}
                </Select>
              </Field>
            ) : null}
            <Field label="Description / operational notes" htmlFor="sla-desc" className="sm:col-span-2">
              <Textarea id="sla-desc" rows={3} placeholder="Operational instructions, scope and trigger conditions…" value={form.desc} onChange={ev((v) => set('desc', v))} />
            </Field>
          </form>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={!!del}
        title="Delete SLA rule"
        description={del ? `Delete rule ${del.ruleCode} (${del.ruleName})?${apiEnabled ? ' This removes it from the server.' : ''}` : ''}
        confirmLabel="Delete"
        busy={busy}
        onClose={() => setDel(null)}
        onConfirm={() => void remove()}
      />
    </div>
  )
}
