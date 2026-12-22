// Complaint master (`/operations/complaint-master`): configurable complaint categories. Each category sets the
// department, CRM / Field team, default assignee, default priority and resolution SLA per priority used by Create
// complaint and the task engine. Same store, audit entries and rights as the current page (Complaint › View to see,
// Complaint › Control to add / edit / activate). Mock mode: as in the current app the list is kept in this browser.
// API mode: the server's Complaint Type Master (/setup-config/complaint-types; changes Super Admin / Admin).
import { useMemo, useState } from 'react'
import { DEPARTMENTS, PRIORITIES, SLA_HOURS, type Department, type Priority } from '@/data/complaints'
import { actorName, logAudit, nowIso, useHierarchy } from '@/data/workflow'
import { complaintMasterStore, opsCan, useComplaintMaster, type AssignTeam, type ComplaintCategory } from './opsData'
import { apiEnabled } from '@/lib/api'
import { Alert, Badge, Button, DataTable, EmptyState, Field, Input, LinkButton, Modal, Pagination, Select } from '@/ds/ui'
import { ComplaintTypePanel } from '@/modules/setup/config/ComplaintTypes'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { onSelect, when } from '../shared'
import { AccessDenied, IntelFrame, useOpsRights } from './common'
import { useComplaintMeta } from '@/modules/service/lib'

type Draft = {
  category: string
  subcategory: string
  department: Department | ''
  team: AssignTeam
  defaultAssignee: string
  defaultPriority: Priority
  sla: Record<Priority, number>
}
// New categories start from the server's complaint SLA (Setup › SLA rules, Complaint Resolution) when it is known.
const blank = (sla?: Record<Priority, number>): Draft => ({
  category: '',
  subcategory: '',
  department: '',
  team: 'CRM',
  defaultAssignee: 'EMP-005',
  defaultPriority: 'Medium',
  sla: { ...(sla ?? SLA_HOURS) },
})

function Editor({ initial, code, onClose }: { initial: Draft; code?: string; onClose: () => void }) {
  const h = useHierarchy()
  const toast = useToast()
  const all = useComplaintMaster()
  const [d, setD] = useState<Draft>(initial)
  const [tried, setTried] = useState(false)
  const dup = all.some(
    (c) =>
      c.code !== code &&
      c.category.toLowerCase() === d.category.trim().toLowerCase() &&
      c.subcategory.toLowerCase() === d.subcategory.trim().toLowerCase(),
  )
  const slaBad = PRIORITIES.some((p) => !(d.sla[p] > 0))
  const err = !d.category.trim() || !d.subcategory.trim() || !d.department || dup || slaBad
  const assignees = h.employees.filter((e) => e.status === 'Active' && (e.department === 'Operations' || e.department === 'Administration'))
  const save = () => {
    setTried(true)
    if (err) return
    const rec: Omit<ComplaintCategory, 'code'> = {
      category: d.category.trim(),
      subcategory: d.subcategory.trim(),
      department: d.department as Department,
      team: d.team,
      defaultAssignee: d.defaultAssignee,
      defaultPriority: d.defaultPriority,
      sla: d.sla,
      active: true,
      updatedAt: nowIso(),
      updatedBy: actorName(),
    }
    let newCode = code
    complaintMasterStore.set((xs) => {
      if (code) return xs.map((x) => (x.code === code ? { ...x, ...rec, active: x.active } : x))
      newCode = `CC-${String(xs.length + 1).padStart(3, '0')}`
      return [...xs, { ...rec, code: newCode }]
    })
    logAudit(
      'Complaint Master',
      newCode ?? '',
      code ? 'Category updated' : 'Category added',
      `${rec.category} / ${rec.subcategory} · SLA ${PRIORITIES.map((p) => `${p[0]}${rec.sla[p]}h`).join(' ')}`,
    )
    toast.success(code ? `${code} updated` : `Category ${newCode} added`)
    onClose()
  }
  return (
    <Modal
      open
      size="lg"
      title={code ? `Edit ${code}` : 'Add complaint category'}
      description="Category drives department, assignment team, default assignee and SLA for new complaints."
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Category" required error={tried && !d.category.trim() ? 'Required' : undefined}>
          <Input value={d.category} invalid={tried && !d.category.trim()} onChange={onSelect((v) => setD({ ...d, category: v }))} />
        </Field>
        <Field
          label="Sub-category"
          required
          error={!tried ? undefined : !d.subcategory.trim() ? 'Required' : dup ? 'This category / sub-category already exists' : undefined}
        >
          <Input
            value={d.subcategory}
            invalid={tried && (!d.subcategory.trim() || dup)}
            onChange={onSelect((v) => setD({ ...d, subcategory: v }))}
          />
        </Field>
        <Field label="Department" required error={tried && !d.department ? 'Required' : undefined}>
          <Select
            value={d.department}
            invalid={tried && !d.department}
            onChange={onSelect((v) => setD({ ...d, department: v as Department | '' }))}
          >
            <option value="">Select</option>
            {DEPARTMENTS.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </Field>
        <Field label="Assignment team" required>
          <Select value={d.team} onChange={onSelect((v) => setD({ ...d, team: (v || 'CRM') as AssignTeam }))}>
            <option>CRM</option>
            <option>Field</option>
          </Select>
        </Field>
        <Field label="Default assignee" required>
          <Select value={d.defaultAssignee} onChange={onSelect((v) => setD({ ...d, defaultAssignee: v }))}>
            {assignees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} · {e.designation}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Default priority" required>
          <Select value={d.defaultPriority} onChange={onSelect((v) => setD({ ...d, defaultPriority: (v || 'Medium') as Priority }))}>
            {PRIORITIES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="mt-4 text-label font-semibold text-ink">Resolution SLA (hours) by priority *</div>
      <div className="mt-1.5 grid gap-3 sm:grid-cols-2">
        {PRIORITIES.map((p) => (
          <Field key={p} label={p}>
            <Input
              type="number"
              min={1}
              invalid={tried && !(d.sla[p] > 0)}
              value={d.sla[p] || ''}
              onChange={onSelect((v) => setD({ ...d, sla: { ...d.sla, [p]: Number(v) } }))}
            />
          </Field>
        ))}
      </div>
      {tried && slaBad ? <p className="mt-1 text-label text-danger-700">Every priority needs an SLA greater than 0 hours.</p> : null}
    </Modal>
  )
}

/** API mode: the server's Complaint Type Master (Setup › Complaint Type Master), the list new complaints use. */
function ServerComplaintMaster() {
  useOpsRights()
  const canView = opsCan('Complaint', 'View')
  return (
    <IntelFrame
      title="Complaint master"
      active="/operations/complaint-master"
      fill
      sub="The client's Complaint Type Master, stored on the server and also under System Configuration › Complaint Type Master. Active types are offered when a complaint is raised (web and franchise app)."
      actions={
        canView ? (
          <LinkButton to="/system-configuration/complaint-types" variant="brand-outline" size="sm" icon="settings">
            Open complaint types
          </LinkButton>
        ) : undefined
      }
    >
      {canView ? <ComplaintTypePanel /> : <AccessDenied what="Complaint master" />}
    </IntelFrame>
  )
}

export default function ComplaintMaster() {
  return apiEnabled ? <ServerComplaintMaster /> : <LocalComplaintMaster />
}

/** Mock mode: the current app's browser-only complaint master (category SLA, team, default assignee). */
function LocalComplaintMaster() {
  useOpsRights()
  const meta = useComplaintMeta()
  const rows = useComplaintMaster()
  const h = useHierarchy()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(['q'] as const)
  const [limit, setLimit] = usePageSize(50)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [edit, setEdit] = useState<{ draft: Draft; code?: string } | null>(null)
  const canView = opsCan('Complaint', 'View')
  const canEdit = opsCan('Complaint', 'Control')
  const list = useMemo(() => {
    const s = values.q.trim().toLowerCase()
    return rows.filter((r) => !s || `${r.code} ${r.category} ${r.subcategory} ${r.department}`.toLowerCase().includes(s))
  }, [rows, values.q])
  const toggle = (c: ComplaintCategory) => {
    complaintMasterStore.set((xs) =>
      xs.map((x) => (x.code === c.code ? { ...x, active: !x.active, updatedAt: nowIso(), updatedBy: actorName() } : x)),
    )
    logAudit('Complaint Master', c.code, c.active ? 'Category deactivated' : 'Category activated')
    toast.success(`${c.code} ${c.active ? 'deactivated' : 'activated'}`)
  }
  const name = (id: string) => h.employees.find((e) => e.id === id)?.name ?? id

  return (
    <IntelFrame
      title="Complaint master"
      active="/operations/complaint-master"
      fill
      sub="Configurable complaint categories. A category sets department, CRM / Field assignment, default assignee and SLA used by Create complaint and the task engine."
      meta={
        canView ? (
          <Badge>
            {rows.filter((r) => r.active).length} active of {rows.length}
          </Badge>
        ) : undefined
      }
      actions={
        canView ? (
          <>
            {canEdit ? (
              <Button icon="plus" onClick={() => setEdit({ draft: blank(meta?.slaHours) })}>
                Add category
              </Button>
            ) : null}
          </>
        ) : undefined
      }
    >
      {!canView ? (
        <AccessDenied what="Complaint master" />
      ) : (
        <>
          {!canEdit ? (
            <Alert tone="warning" className="shrink-0">
              Read-only: editing the complaint master needs the Complaint “Control” permission.
            </Alert>
          ) : null}
          <div className="flex min-h-72 flex-1 flex-col overflow-hidden rounded-lg border border-line bg-paper shadow-card">
            <ListBar
              count={list.length}
              of={rows.length}
              noun={['category', 'categories']}
              search={{ value: search.draft, onChange: search.onChange, placeholder: 'Search code, category', label: 'Search categories' }}
            />
            <DataTable
              numberFrom={(page - 1) * limit}
              rows={list.slice((page - 1) * limit, page * limit)}
              rowKey={(r: ComplaintCategory) => r.code}
              minWidth={1050}
              empty={<EmptyState icon="search" title="No matching categories" description="Try another search." />}
              columns={[
                {
                  key: 'code',
                  header: 'Code',
                  cell: (r: ComplaintCategory) => (
                    <span className={`font-medium text-brand-700 ${r.active ? '' : 'opacity-60'}`}>{r.code}</span>
                  ),
                },
                {
                  key: 'cat',
                  header: 'Category / sub-category',
                  cell: (r: ComplaintCategory) => (
                    <span className={r.active ? '' : 'opacity-60'}>
                      {r.category} / {r.subcategory}
                    </span>
                  ),
                },
                { key: 'dept', header: 'Department', cell: (r: ComplaintCategory) => r.department },
                { key: 'team', header: 'Team', cell: (r: ComplaintCategory) => r.team },
                { key: 'assignee', header: 'Default assignee', cell: (r: ComplaintCategory) => name(r.defaultAssignee) },
                { key: 'prio', header: 'Priority', cell: (r: ComplaintCategory) => r.defaultPriority },
                {
                  key: 'sla',
                  header: 'SLA C / H / M / L (h)',
                  cell: (r: ComplaintCategory) => <span className="tabular-nums">{PRIORITIES.map((p) => r.sla[p]).join(' / ')}</span>,
                },
                {
                  key: 'status',
                  header: 'Status',
                  cell: (r: ComplaintCategory) => (
                    <Badge tone={r.active ? 'success' : 'neutral'} dot>
                      {r.active ? 'Active' : 'Inactive'}
                    </Badge>
                  ),
                },
                {
                  key: 'upd',
                  header: 'Updated',
                  cell: (r: ComplaintCategory) => (
                    <span className="whitespace-nowrap text-muted">
                      {when(r.updatedAt)} · {r.updatedBy}
                    </span>
                  ),
                },
                {
                  key: 'act',
                  header: '',
                  cell: (r: ComplaintCategory) =>
                    canEdit ? (
                      <span className="flex gap-1">
                        <Button
                          icon="edit"
                          size="sm"
                          variant="edit-outline"
                          onClick={() =>
                            setEdit({
                              code: r.code,
                              draft: {
                                category: r.category,
                                subcategory: r.subcategory,
                                department: r.department,
                                team: r.team,
                                defaultAssignee: r.defaultAssignee,
                                defaultPriority: r.defaultPriority,
                                sla: { ...r.sla },
                              },
                            })
                          }
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant={r.active ? 'danger-outline' : 'success-outline'}
                          icon={r.active ? 'ban' : 'power'}
                          onClick={() => toggle(r)}
                        >
                          {r.active ? 'Deactivate' : 'Activate'}
                        </Button>
                      </span>
                    ) : null,
                },
              ]}
            />
            {list.length ? (
              <Pagination page={page} limit={limit} total={list.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
            ) : null}
          </div>
          <p className="shrink-0 text-label text-muted">
            Inactive categories are hidden from new complaints; existing complaints keep their category (history is never overwritten).
          </p>
        </>
      )}
      {edit ? <Editor key={edit.code ?? 'new'} initial={edit.draft} code={edit.code} onClose={() => setEdit(null)} /> : null}
    </IntelFrame>
  )
}
