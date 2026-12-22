// Setup › Complaint Type Master (v2): the client's Category / Complaint Type / FLM Required sheet, with the routing
// department and engineer type per row. API mode: stored on the server (/setup-config/complaint-types — read by staff,
// changed by Super Admin / Admin, audited); rows are activated / deactivated, never deleted, because complaints keep
// the text they were raised with. New complaints (web Create complaint, franchise app) offer the ACTIVE rows; FLM
// Required = NO skips the FLM question in the franchise app. Without a backend: the client's sheet, kept in the page.
import { useMemo, useState } from 'react'
import { downloadCsv } from '@/lib/export'
import {
  Badge,
  Button,
  CRISP_SCOPE,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PIN_ACTIONS,
  PageHeader,
  Pagination,
  Select,
  Switch,
} from '@/ds/ui'
import { usePageSize } from '@/lib/listState'
import { useToast } from '@/ds/useToast'
import { useComplaintMeta } from '@/modules/service/lib'
import { apiEnabled } from './api'
import {
  CLIENT_COMPLAINT_TYPES,
  CT_DEPARTMENTS,
  CT_PRIORITIES,
  ENGINEER_TYPES,
  complaintTypeApi,
  defaultDepartment,
  defaultEngineerType,
  defaultPriority,
  type ComplaintTypeBody,
  type ComplaintTypeRow,
  type CtPriority,
  type EngineerType,
} from './complaintTypeData'
import { FormError, IconAction, SampleDataNote, ev, today, useServerRows, useUrlFilters } from './shared'
import { FilterField, ListToolbar } from '../workflow/shared'
import { errMsg } from '@/lib/helpers'

type Form = {
  category: string
  type: string
  flmRequired: boolean
  department: string
  engineerType: EngineerType
  priority: CtPriority
  active: boolean
}
const yesNo = (b: boolean) => (b ? 'Yes' : 'NO')

/** Filters + table + add / edit dialog. Used by Setup (/setup/complaint-types) and by Operations › Complaint master. */
export function ComplaintTypePanel() {
  const toast = useToast()
  // client 17.12.2026: final — view only (no add / edit / delete)
  const canWrite = false
  const server = useServerRows(complaintTypeApi.list, (r: ComplaintTypeRow) => r)
  const [local, setLocal] = useState<ComplaintTypeRow[]>(CLIENT_COMPLAINT_TYPES)
  const rows = server.rows ?? (apiEnabled ? [] : local)
  const f = useUrlFilters(['q', 'category', 'status', 'flm'] as const)
  const search = f.get('q')
  const [editing, setEditing] = useState<ComplaintTypeRow | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [limit, setLimit] = usePageSize(50)
  const [page, setPage] = useState(1)

  const categories = useMemo(() => [...new Set(rows.map((r) => r.category))], [rows])
  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim()
    const cat = f.get('category'),
      st = f.get('status'),
      flm = f.get('flm')
    return rows.filter(
      (r) =>
        (!q || `${r.typeId} ${r.category} ${r.type} ${r.department} ${r.engineerType}`.toLowerCase().includes(q)) &&
        (!cat || r.category === cat) &&
        (!st || (st === 'Active' ? r.active : !r.active)) &&
        (!flm || yesNo(r.flmRequired) === flm),
    )
  }, [rows, search, f])
  const pageNo = Math.min(page, Math.max(1, Math.ceil(filtered.length / limit)))

  const openCreate = () => {
    setEditing(null)
    setErrors({})
    setFormError(null)
    const category = f.get('category') || ''
    setForm({
      category,
      type: '',
      flmRequired: true,
      department: category ? defaultDepartment(category) : 'Field Service',
      engineerType: category ? defaultEngineerType(category) : 'ATM',
      priority: defaultPriority(category),
      active: true,
    })
  }
  const openEdit = (r: ComplaintTypeRow) => {
    setEditing(r)
    setErrors({})
    setFormError(null)
    setForm({
      category: r.category,
      type: r.type,
      flmRequired: r.flmRequired,
      department: r.department,
      engineerType: r.engineerType,
      priority: r.priority ?? defaultPriority(r.category),
      active: r.active,
    })
  }
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((x) => (x ? { ...x, [k]: v } : x))
    setErrors((x) => ({ ...x, [k]: undefined }))
    setFormError(null)
  }
  // A new category picks its default department / engineer (still changeable).
  const setCategory = (v: string) => {
    setForm((x) =>
      x
        ? {
            ...x,
            category: v,
            ...(editing
              ? {}
              : {
                  department: defaultDepartment(v.trim()),
                  engineerType: defaultEngineerType(v.trim()),
                  priority: defaultPriority(v.trim()),
                }),
          }
        : x,
    )
    setErrors((x) => ({ ...x, category: undefined }))
    setFormError(null)
  }
  const done = () => {
    server.reload()
    useComplaintMeta.invalidate() // pickers read the active rows from /complaints/meta
  }

  const save = async () => {
    if (!form || busy) return
    const e: typeof errors = {}
    const category = form.category.trim()
    const type = form.type.trim()
    if (category.length < 2) e.category = 'Enter the category (at least 2 characters).'
    if (type.length < 2) e.type = 'Enter the complaint type (at least 2 characters).'
    if (
      !e.category &&
      !e.type &&
      rows.some(
        (r) =>
          r.typeId !== editing?.typeId &&
          r.category.toLowerCase() === category.toLowerCase() &&
          r.type.toLowerCase() === type.toLowerCase(),
      )
    )
      e.type = 'This category already has this complaint type.'
    setErrors(e)
    if (Object.keys(e).length) return
    const body: ComplaintTypeBody = {
      category,
      type,
      flmRequired: form.flmRequired,
      department: form.department,
      engineerType: form.engineerType,
      priority: form.priority,
      active: form.active,
    }
    if (apiEnabled) {
      setBusy(true)
      try {
        if (editing) {
          const changed = Object.fromEntries(
            Object.entries(body).filter(([k, v]) => (editing as unknown as Record<string, unknown>)[k] !== v),
          ) as Partial<ComplaintTypeBody>
          if (!Object.keys(changed).length) return setForm(null)
          await complaintTypeApi.update(editing.typeId, changed)
          toast.success(`${editing.typeId} updated`)
        } else {
          const r = await complaintTypeApi.create(body)
          toast.success(`Complaint type ${r.typeId} added`)
        }
        setForm(null)
        done()
      } catch (err) {
        setFormError(errMsg(err))
      } finally {
        setBusy(false)
      }
      return
    }
    if (editing) {
      setLocal((prev) => prev.map((r) => (r.typeId === editing.typeId ? { ...r, ...body, updatedBy: 'You', updatedAt: today() } : r)))
      toast.success(`${editing.typeId} updated`)
    } else {
      const typeId = `CT-${String(local.length + 1).padStart(4, '0')}`
      setLocal((prev) => [
        ...prev,
        {
          ...body,
          typeId,
          active: body.active ?? true,
          sortOrder: (prev.at(-1)?.sortOrder ?? 0) + 10,
          engineerType: form.engineerType,
          updatedBy: 'You',
          updatedAt: today(),
        },
      ])
      toast.success(`Complaint type ${typeId} added`)
    }
    setForm(null)
  }

  const toggle = async (r: ComplaintTypeRow) => {
    const next = !r.active
    if (apiEnabled) {
      if (busy) return
      setBusy(true)
      try {
        await complaintTypeApi.update(r.typeId, { active: next })
        toast.info(`${r.category} / ${r.type} ${next ? 'activated' : 'deactivated'}`)
        done()
      } catch (err) {
        toast.error(errMsg(err))
      } finally {
        setBusy(false)
      }
      return
    }
    setLocal((prev) => prev.map((x) => (x.typeId === r.typeId ? { ...x, active: next } : x)))
    toast.info(`${r.category} / ${r.type} ${next ? 'activated' : 'deactivated'}`)
  }

  const exportCsv = () => {
    downloadCsv(
      `complaint-type-master-${today()}`,
      ['S.N.', 'ID', 'Category', 'Complaint Type', 'FLM Required', 'Priority', 'Department', 'Engineer type', 'Active'],
      filtered.map((r, i) => [
        String(i + 1),
        r.typeId,
        r.category,
        r.type,
        yesNo(r.flmRequired),
        r.priority ?? defaultPriority(r.category),
        r.department,
        `${r.engineerType} engineer`,
        r.active ? 'Yes' : 'No',
      ]),
    )
    toast.success('Complaint types exported')
  }

  const index = new Map(filtered.map((r, i) => [r.typeId, i + 1]))
  const dim = (r: ComplaintTypeRow) => (r.active ? '' : 'opacity-60')
  const columns = [
    { key: 'n', header: 'S.N.', cell: (r: ComplaintTypeRow) => <span className="text-muted tabular-nums">{index.get(r.typeId)}</span> },
    {
      key: 'cat',
      header: 'Category',
      cell: (r: ComplaintTypeRow) => <span className={`whitespace-nowrap font-medium text-ink ${dim(r)}`}>{r.category}</span>,
    },
    {
      key: 'type',
      header: 'Complaint type',
      cell: (r: ComplaintTypeRow) => (
        <span className={`flex items-center gap-1.5 ${dim(r)}`}>
          <span>{r.type}</span>
          {r.legacy ? (
            <Badge tone="neutral" title="Used before the client master; kept for existing complaints">
              Old value
            </Badge>
          ) : null}
        </span>
      ),
    },
    {
      key: 'flm',
      header: 'FLM required',
      cell: (r: ComplaintTypeRow) => <Badge tone={r.flmRequired ? 'brand' : 'neutral'}>{yesNo(r.flmRequired)}</Badge>,
    },
    {
      key: 'prio',
      header: 'Priority',
      cell: (r: ComplaintTypeRow) => <span className="whitespace-nowrap">{r.priority ?? defaultPriority(r.category)}</span>,
    },
    { key: 'dept', header: 'Department', cell: (r: ComplaintTypeRow) => <span className="whitespace-nowrap">{r.department}</span> },
    {
      key: 'eng',
      header: 'Engineer type',
      cell: (r: ComplaintTypeRow) => <span className="whitespace-nowrap">{r.engineerType} engineer</span>,
    },
    {
      key: 'active',
      header: 'Active',
      cell: (r: ComplaintTypeRow) =>
        canWrite ? (
          <span className="flex items-center gap-2">
            <Switch
              checked={r.active}
              disabled={busy}
              onChange={() => void toggle(r)}
              label={r.active ? `Deactivate ${r.type}` : `Activate ${r.type}`}
            />
            <span className="text-xs text-muted">{r.active ? 'Yes' : 'No'}</span>
          </span>
        ) : (
          <Badge tone={r.active ? 'success' : 'neutral'} dot>
            {r.active ? 'Yes' : 'No'}
          </Badge>
        ),
    },
    ...(canWrite
      ? [
          {
            key: 'x',
            header: 'Actions',
            ...PIN_ACTIONS,
            cell: (r: ComplaintTypeRow) => <IconAction icon="edit" label="Edit complaint type" onClick={() => openEdit(r)} />,
          },
        ]
      : []),
  ]

  return (
    <>
      {apiEnabled ? null : <SampleDataNote what="The complaint type master" />}
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <ListToolbar
          count={filtered.length}
          total={rows.length}
          noun={['type', 'types']}
          search={search}
          onSearch={(v) => f.set('q', v)}
          placeholder="Search category, type, department"
          filterCount={[f.get('category'), f.get('flm'), f.get('status')].filter(Boolean).length}
          onReset={f.clear}
          onExport={() => void exportCsv()}
          extra={
            canWrite ? (
              <Button size="sm" icon="plus" onClick={openCreate}>
                Add complaint type
              </Button>
            ) : null
          }
        >
          <FilterField label="Category">
            <Select value={f.get('category')} onChange={ev((v) => f.set('category', v))} aria-label="Category">
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </FilterField>
          <FilterField label="FLM required">
            <Select value={f.get('flm')} onChange={ev((v) => f.set('flm', v))} aria-label="FLM required">
              <option value="">FLM: any</option>
              <option value="Yes">FLM required: Yes</option>
              <option value="NO">FLM required: NO</option>
            </Select>
          </FilterField>
          <FilterField label="Active">
            <Select value={f.get('status')} onChange={ev((v) => f.set('status', v))} aria-label="Active">
              <option value="">Active and inactive</option>
              <option>Active</option>
              <option>Inactive</option>
            </Select>
          </FilterField>
        </ListToolbar>
        {server.error ? (
          <ErrorState message={server.error} onRetry={server.reload} />
        ) : (
          <DataTable
            numberFrom={(pageNo - 1) * limit}
            columns={columns}
            rows={filtered.slice((pageNo - 1) * limit, pageNo * limit)}
            rowKey={(r: ComplaintTypeRow) => r.typeId}
            loading={server.loading && !server.rows}
            minWidth={980}
            empty={
              <EmptyState
                icon="listChecks"
                title="No complaint types found"
                description={rows.length ? 'No complaint types match the selected filters.' : 'No complaint types yet.'}
              />
            }
          />
        )}
        {filtered.length ? (
          <Pagination
            page={pageNo}
            limit={limit}
            total={filtered.length}
            onPage={setPage}
            onLimit={(n: number) => (setLimit(n), setPage(1))}
          />
        ) : null}
      </Card>
      <p className="mt-2 shrink-0 text-label text-muted">
        Inactive types are not offered for new complaints. Existing complaints keep the category and type they were raised with (nothing is
        deleted or rewritten).
        {' This master is final and view only.'}
      </p>

      <Modal
        open={!!form}
        title={editing ? `Edit complaint type: ${editing.typeId}` : 'Add complaint type'}
        description="FLM Required = NO skips the FLM question in the franchise app. Department routes new complaints; engineer type picks the site engineer to call."
        size="lg"
        onClose={() => (busy ? undefined : setForm(null))}
        footer={
          <>
            <Button variant="danger-outline" icon="x" disabled={busy} onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button icon="check" loading={busy} onClick={() => void save()}>
              {editing ? 'Save changes' : 'Add type'}
            </Button>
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
            <Field label="Category" required error={errors.category} htmlFor="ct-cat" hint="Pick an existing category or type a new one.">
              <Input
                id="ct-cat"
                list="ct-cat-list"
                invalid={!!errors.category}
                maxLength={60}
                placeholder="e.g. ATM"
                value={form.category}
                onChange={ev(setCategory)}
              />
              <datalist id="ct-cat-list">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field
              label="Complaint type"
              required
              error={errors.type}
              htmlFor="ct-type"
              hint={editing ? 'Complaints already raised keep the old wording.' : undefined}
            >
              <Input
                id="ct-type"
                invalid={!!errors.type}
                maxLength={100}
                placeholder="e.g. Card Reader Issue"
                value={form.type}
                onChange={ev((v) => set('type', v))}
              />
            </Field>
            <Field label="FLM required" htmlFor="ct-flm">
              <Select id="ct-flm" value={form.flmRequired ? 'Yes' : 'NO'} onChange={ev((v) => set('flmRequired', v === 'Yes'))}>
                <option>Yes</option>
                <option>NO</option>
              </Select>
            </Field>
            <Field label="Active" htmlFor="ct-active">
              <Select id="ct-active" value={form.active ? 'Yes' : 'No'} onChange={ev((v) => set('active', v === 'Yes'))}>
                <option>Yes</option>
                <option>No</option>
              </Select>
            </Field>
            <Field label="Priority" hint="Complaint priority as per this issue" htmlFor="ct-prio">
              <Select id="ct-prio" value={form.priority} onChange={ev((v) => set('priority', v as CtPriority))}>
                {CT_PRIORITIES.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </Select>
            </Field>
            <Field label="Department" htmlFor="ct-dept">
              <Select id="ct-dept" value={form.department} onChange={ev((v) => set('department', v))}>
                {CT_DEPARTMENTS.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </Select>
            </Field>
            <Field label="Engineer type" htmlFor="ct-eng">
              <Select id="ct-eng" value={form.engineerType} onChange={ev((v) => set('engineerType', v as EngineerType))}>
                {ENGINEER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t} engineer
                  </option>
                ))}
              </Select>
            </Field>
          </form>
        ) : null}
      </Modal>
    </>
  )
}

export default function ComplaintTypes() {
  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Complaint Type Master"
        info="Category and complaint type offered when a complaint is raised (web and franchise app), whether FLM is asked first, the department it routes to and the engineer to call."
      />
      <ComplaintTypePanel />
    </div>
  )
}
