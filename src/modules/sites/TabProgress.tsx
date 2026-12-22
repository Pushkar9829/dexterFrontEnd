// Site record › Progress: the 11-step completion pipeline (§10). Status / assignee changes, On Hold needs a remark.
import { useState } from 'react'
import { apiEnabled, post, get } from '@/lib/api'
import { useApi } from '@/lib/useApi'
import { COMPLETION_STEPS, STEP_STATUSES, completionOf, deptUsers, nowIso, type Site, type StepStatus } from '@/data/network'
import { Button, DataTable, Field, Modal, Select, Textarea } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { Progress, Status, dDate, daysSince } from './lib'
import { reloadSite, saveSite } from './actions'
import { LifecyclePanel, type LifecycleRow } from './Lifecycle'
import { Panel } from '@/ds/Panel'

type Step = (typeof COMPLETION_STEPS)[number]
/** What the owning module says about a step (GET /sites/:id/steps-check — Site flow, 08.12). */
type Check = { key: string; status: StepStatus; derived: { done: boolean; started: boolean; source: string; missing?: string[] } }
const short = (label: string) => label.split(' (')[0]

/** A remark a person wrote (hold reason, note) — automatic sync remarks only repeat the source column. */
const manualRemark = (r?: string, source = '') => {
  if (!r || /^(Auto · |Synced from )/.test(r)) return false
  const ref = r.match(/[A-Z]{2,}-[\w-]*\d/)?.[0]
  return !(ref && source.includes(ref)) // a remark about the same record the source column already names
}

export function ProgressTab({ site, edit, readOnly = false }: { site: Site; edit: boolean; readOnly?: boolean }) {
  const toast = useToast()
  const [hold, setHold] = useState<{ key: string; remark: string; error: string } | null>(null)
  const c = completionOf(site)
  const [busy, setBusy] = useState<string | null>(null) // step key being saved
  // Each step is completed by its own module (Finance, Legal, TIS, installation …); this shows where it stands there.
  const checks = useApi(
    () =>
      apiEnabled
        ? get<{ items: Check[]; lifecycle?: LifecycleRow | null }>(`/sites/${encodeURIComponent(site.siteId)}/steps-check`)
        : Promise.resolve({ items: [] as Check[], lifecycle: null }),
    [site.siteId, JSON.stringify(site.steps)],
  )
  const checkOf = (key: string) => checks.data?.items.find((x) => x.key === key)
  const [rechecking, setRechecking] = useState(false)
  const recheck = async () => {
    setRechecking(true)
    try {
      const r = await post<{ changed: string[] }>(`/sites/${encodeURIComponent(site.siteId)}/recompute-steps`)
      await reloadSite(site.siteId)
      checks.reload()
      if (r.changed.length) toast.success('Steps updated from the source modules', r.changed.join(' · '))
      else toast.success('Steps are up to date', 'Nothing new was approved in Finance, Legal, TIS or the installation.')
    } catch (e) {
      toast.error('Could not re-check the steps', e instanceof Error ? e.message : undefined)
    } finally {
      setRechecking(false)
    }
  }

  /** Returns the server's error (or '') so the hold dialog can show it inline. */
  const applyStatus = async (key: string, status: StepStatus, remark?: string): Promise<string> => {
    if (busy) return ''
    const step = COMPLETION_STEPS.find((x) => x.key === key)!
    const old = site.steps[key]?.status ?? 'Not Started'
    if (old === status && !remark) return ''
    const now = nowIso()
    setBusy(key)
    const res = await saveSite(
      site.siteId,
      (s) => ({
        steps: {
          ...s.steps,
          [key]: { ...s.steps[key], status, since: now, updatedAt: now, remark: status === 'On Hold' ? remark : undefined },
        },
        ...(key === 'siteSetup' ? { installation: status } : {}),
        ...(key === 'firstTxn' ? { operational: status === 'Completed' } : {}),
      }),
      { action: `Step status changed — ${short(step.label)}`, before: old, after: remark ? `${status} (${remark})` : status },
    )
    setBusy(null)
    if (!res.ok) {
      if (!remark) toast.error(res.error)
      return res.error
    }
    toast.success(`${short(step.label)}: ${status}`)
    return ''
  }
  const reassign = async (key: string, user: string) => {
    if (busy) return
    const step = COMPLETION_STEPS.find((x) => x.key === key)!
    const old = site.steps[key]?.assignedTo ?? ''
    if (old === user) return
    setBusy(key)
    const res = await saveSite(
      site.siteId,
      (s) => ({ steps: { ...s.steps, [key]: { ...s.steps[key], assignedTo: user, updatedAt: nowIso() } } }),
      {
        action: `Step reassigned — ${short(step.label)}`,
        before: old,
        after: user,
      },
    )
    setBusy(null)
    if (!res.ok) return toast.error(res.error)
    toast.success(`Assigned to ${user}`)
  }

  return (
    <>
      <LifecyclePanel siteId={site.siteId} row={checks.data?.lifecycle} onChanged={checks.reload} readOnly={readOnly} />
      <Panel flush title="Project progress" icon="listChecks" description={`${c.done} of ${c.total} steps completed`}>
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <Progress pct={c.pct} className="w-64" />
          <Status s={c.complete ? 'Completed' : 'Incomplete'} />
          <span className="text-xs text-muted">
            The project stays Incomplete until every mandatory step is Completed. Steps complete themselves when the owning module approves
            its record.
          </span>
          {apiEnabled && !readOnly ? (
            <Button size="sm" variant="secondary" icon="refresh" className="ml-auto" loading={rechecking} onClick={recheck}>
              Re-check steps
            </Button>
          ) : null}
        </div>
        <DataTable
          rows={COMPLETION_STEPS}
          rowKey={(st: Step) => st.key}
          minWidth={980}
          columns={[
            { key: 'n', header: '#', className: 'w-8 text-muted tabular-nums', cell: (st: Step) => COMPLETION_STEPS.indexOf(st) + 1 },
            { key: 'step', header: 'Step', cell: (st: Step) => <span className="block max-w-80">{st.label}</span> },
            { key: 'dept', header: 'Department', cell: (st: Step) => st.dept },
            {
              key: 'status',
              header: 'Status',
              cell: (st: Step) => {
                const s = site.steps[st.key]
                return edit ? (
                  <Select
                    className="w-40"
                    aria-label={`Status of ${st.label}`}
                    disabled={!!busy}
                    value={s?.status ?? 'Not Started'}
                    onChange={(e: { target: { value: string } }) => {
                      const v = e.target.value as StepStatus
                      if (v === 'On Hold') setHold({ key: st.key, remark: '', error: '' })
                      else applyStatus(st.key, v)
                    }}
                  >
                    {STEP_STATUSES.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </Select>
                ) : (
                  <Status s={s?.status ?? 'Not Started'} />
                )
              },
            },
            {
              key: 'who',
              header: 'Assigned to',
              cell: (st: Step) => {
                const s = site.steps[st.key]
                const users = [...new Set([...deptUsers[st.dept], s?.assignedTo ?? ''].filter(Boolean))]
                return edit ? (
                  <Select
                    className="w-40"
                    aria-label={`Assignee of ${st.label}`}
                    disabled={!!busy}
                    value={s?.assignedTo ?? ''}
                    onChange={(e: { target: { value: string } }) => e.target.value && reassign(st.key, e.target.value)}
                  >
                    {/* an unassigned step shows as such (the browser would otherwise display the first name as if picked) */}
                    {s?.assignedTo ? null : <option value="">Unassigned</option>}
                    {users.map((u) => (
                      <option key={u}>{u}</option>
                    ))}
                  </Select>
                ) : (
                  s?.assignedTo || '—'
                )
              },
            },
            {
              key: 'since',
              header: 'Pending since',
              cell: (st: Step) => {
                const s = site.steps[st.key]
                if (!s || s.status === 'Not Started') return <span className="text-muted">—</span>
                if (s.status === 'Completed')
                  return <span className="whitespace-nowrap text-muted">Done {dDate(s.updatedAt ?? s.since)}</span>
                return (
                  <span className="whitespace-nowrap">
                    {dDate(s.since)} · {daysSince(s.since)}d
                  </span>
                )
              },
            },
            {
              key: 'source',
              header: 'Source module says / remark',
              cell: (st: Step) => {
                const c = checkOf(st.key)
                if (!c) return <span className="text-muted">—</span>
                const tone = c.derived.done ? 'text-emerald-700' : c.derived.started ? 'text-amber-700' : 'text-muted'
                return (
                  <span
                    className={`block max-w-72 text-xs ${tone}`}
                    title={c.derived.missing?.length ? `Missing: ${c.derived.missing.join(', ')}` : undefined}
                  >
                    {c.derived.done ? '✓ ' : ''}
                    {c.derived.source}
                    {manualRemark(site.steps[st.key]?.remark, c.derived.source) ? (
                      <span className="mt-0.5 block text-muted">Remark: {site.steps[st.key]?.remark}</span>
                    ) : null}
                  </span>
                )
              },
            },
          ]}
        />
        <Modal
          open={!!hold}
          title="Put step on hold"
          description={hold ? COMPLETION_STEPS.find((x) => x.key === hold.key)?.label : undefined}
          onClose={() => !busy && setHold(null)}
          footer={
            <>
              <Button variant="danger-outline" icon="x" disabled={!!busy} onClick={() => setHold(null)}>
                Cancel
              </Button>
              <Button
                loading={!!busy}
                disabled={!!busy}
                onClick={async () => {
                  if (!hold) return
                  if (!hold.remark.trim()) return setHold({ ...hold, error: 'Give a remark to put a step on hold.' })
                  const error = await applyStatus(hold.key, 'On Hold', hold.remark.trim())
                  if (error) return setHold((h) => (h ? { ...h, error } : h))
                  setHold(null)
                }}
              >
                Put on hold
              </Button>
            </>
          }
        >
          {hold ? (
            <Field label="Remark" required error={hold.error} htmlFor="hold-remark">
              <Textarea
                id="hold-remark"
                invalid={!!hold.error}
                value={hold.remark}
                onChange={(e: { target: { value: string } }) => setHold({ ...hold, remark: e.target.value, error: '' })}
                placeholder="Why is this step on hold?"
              />
            </Field>
          ) : null}
        </Modal>
      </Panel>
    </>
  )
}
