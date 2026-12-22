import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, get, post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  FormGrid,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Switch,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { ColumnsPick, pickColumns, useColumnPick, FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { useApi } from '@/lib/useApi'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { PageSwitch } from '@/shell/PageSwitch'
import {
  COMPLIANCE_LABEL,
  ComplianceBadge,
  PERSON_TYPE_LABEL,
  PERSON_TYPES,
  PVC_API,
  PVC_PAGES,
  PvcPill,
  REASON_TEXT,
  daysLabel,
  type PersonRow,
} from './pvc'
import { day, enc, errText } from './shared'

const FILTERS = ['q', 'personType', 'compliance', 'reason', 'status', 'frId'] as const

/** PVC master (spec §33 PVC compliance master report): one row per applicable person with the evaluated compliance. */
export default function PvcPersons() {
  const pick = useColumnPick('legal-pvc-persons')
  const navigate = useNavigate()
  const toast = useToast()
  const allow = useCanIn('Legal')
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [adding, setAdding] = useState(false)
  const query = {
    q: values.q || undefined,
    personType: values.personType || undefined,
    compliance: values.compliance || undefined,
    reason: values.reason || undefined,
    status: values.status || undefined,
    frId: values.frId || undefined,
  }
  const list = useApi(() => get<{ items: PersonRow[] }>(`${PVC_API}/persons`, query), [JSON.stringify(query)])
  const rows = list.data?.items ?? []
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const nonCompliant = rows.filter((r) => r.status !== 'Exited' && r.compliance.complianceStatus === 'NON_COMPLIANT').length
  const ackPending = rows.filter((r) => r.ackPending).length
  const filtered = FILTERS.some((k) => values[k])
  const exportCsv = async () => {
    try {
      const res = await api<Response>(`${PVC_API}/persons/export.csv`, { raw: true, query })
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = 'pvc-compliance-master.csv'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
    } catch (e) {
      toast.error('Export failed', errText(e))
    }
  }
  const rec = (r: PersonRow) => `/legal/pvc/persons/${enc(r.personId)}`

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        breadcrumbs={[{ label: 'Police Verification Report (PVC)', to: '/legal/pvc' }]}
        title="Person register"
        meta={
          list.data ? (
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              {nonCompliant ? <Badge tone="danger">{nonCompliant} non-compliant</Badge> : null}
              {ackPending ? <Badge tone="warning">{ackPending} reminders not acknowledged</Badge> : null}
            </span>
          ) : null
        }
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={list.reload}>
              Refresh
            </Button>
            {allow('Create') ? (
              <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
                New PVC record
              </Button>
            ) : null}
          </>
        }
      />
      <PageSwitch items={PVC_PAGES} active="/legal/pvc/persons" />
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun={['person', 'persons']}
          view={
            values.frId ? (
              <span className="!min-w-0 !flex-none whitespace-nowrap">
                <Badge tone="brand">Franchise {values.frId}</Badge>
              </span>
            ) : null
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search name, employee, franchise or ID',
            label: 'Search persons',
          }}
        >
          <FiltersButton
            count={[values.compliance, values.reason, values.personType, values.status].filter(Boolean).length}
            onReset={() => update({ compliance: '', reason: '', personType: '', status: '' })}
          >
            <FilterField label="Compliance">
              <Select
                value={values.compliance}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ compliance: e.target.value })}
                aria-label="Compliance"
              >
                <option value="">Any compliance</option>
                {Object.entries(COMPLIANCE_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Reason">
              <Select
                value={values.reason}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ reason: e.target.value })}
                aria-label="Reason"
              >
                <option value="">Any reason</option>
                {Object.entries(REASON_TEXT).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Person type">
              <Select
                value={values.personType}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ personType: e.target.value })}
                aria-label="Person type"
              >
                <option value="">Any person type</option>
                {PERSON_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {PERSON_TYPE_LABEL[t]}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Person status">
              <Select
                value={values.status}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ status: e.target.value })}
                aria-label="Person status"
              >
                <option value="">Active and exited</option>
                <option value="Active">Active</option>
                <option value="Exited">Exited</option>
              </Select>
            </FilterField>
          </FiltersButton>
          <ColumnsPick pick={pick} />
          {allow('Export') ? (
            <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={list.loading && !list.data}
            rows={pageRows}
            rowKey={(r: PersonRow) => r.personId}
            onRowClick={(r: PersonRow) => navigate(rec(r))}
            minWidth={1180}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'shield'}
                title={filtered ? 'No matching persons' : 'No PVC records yet'}
                description={
                  filtered ? 'Try another search or filter.' : 'Add employees, field staff and franchise persons who need a valid PVC.'
                }
              />
            }
            columns={pickColumns(pick, [
              {
                key: 'p',
                header: 'Person',
                cell: (r: PersonRow) => (
                  <span className="block">
                    <Link to={rec(r)} className="block max-w-[14rem] truncate font-medium text-ink hover:text-brand-700" title={r.name}>
                      {r.name}
                    </Link>
                    <span className="block whitespace-nowrap text-caption text-muted tabular-nums">
                      {r.personId}
                      {r.employeeId ? ` · ${r.employeeId}` : ''}
                    </span>
                  </span>
                ),
              },
              { key: 't', header: 'Type', cell: (r: PersonRow) => <span className="whitespace-nowrap">{r.personType}</span> },
              {
                key: 'f',
                header: 'Franchise',
                cell: (r: PersonRow) => (
                  <span className="block max-w-[13rem] truncate" title={r.franchiseName ?? r.frId}>
                    {r.franchiseName ?? r.frId ?? <span className="text-subtle">—</span>}
                  </span>
                ),
              },
              {
                key: 'c',
                header: 'Compliance',
                cell: (r: PersonRow) => (
                  <span className="whitespace-nowrap">
                    {r.status === 'Exited' ? <PvcPill status="Person exited" /> : <ComplianceBadge c={r.compliance} />}
                  </span>
                ),
              },
              {
                key: 's',
                header: 'PVC status',
                cell: (r: PersonRow) => (
                  <span className="whitespace-nowrap">
                    <PvcPill status={r.compliance.status} />
                  </span>
                ),
              },
              {
                key: 'n',
                header: 'Certificate',
                cell: (r: PersonRow) => (
                  <span className="text-xs whitespace-nowrap text-muted tabular-nums">
                    {r.current?.certificateNumber || r.pending?.certificateNumber || '—'}
                  </span>
                ),
              },
              {
                key: 'e',
                header: 'Expiry',
                cell: (r: PersonRow) => {
                  const d = r.compliance.daysRemaining
                  return r.compliance.expiryDate ? (
                    <span
                      className={`whitespace-nowrap ${d !== null && d < 0 ? 'font-medium text-danger-700' : d !== null && d <= 30 ? 'font-medium text-warning-700' : ''}`}
                    >
                      {day(r.compliance.expiryDate)}
                      <span className="block text-caption text-muted">
                        {d !== null && d < 0 ? `expired ${daysLabel(d)}` : `${daysLabel(d)} left`}
                      </span>
                    </span>
                  ) : (
                    <span className="text-subtle">—</span>
                  )
                },
              },
              {
                key: 'v',
                header: 'Verified / approved',
                cell: (r: PersonRow) => {
                  const c = r.pending ?? r.current
                  return c ? (
                    <span className="text-xs whitespace-nowrap">
                      {c.verificationStatus} / {c.approvalStatus}
                    </span>
                  ) : (
                    <span className="text-subtle">—</span>
                  )
                },
              },
              {
                key: 'l',
                header: 'Block level',
                cell: (r: PersonRow) =>
                  r.compliance.level === 'None' ? <span className="text-subtle">—</span> : <StatusBadge value={r.compliance.level} />,
              },
              {
                key: 'a',
                header: 'Reminders',
                align: 'right',
                cell: (r: PersonRow) =>
                  r.ackPending ? (
                    <span className="whitespace-nowrap">
                      <Badge tone="warning">{r.ackPending} not acknowledged</Badge>
                    </span>
                  ) : (
                    <span className="text-subtle">—</span>
                  ),
              },
            ])}
          />
        )}
        {rows.length > 0 ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
      <NewPersonDialog
        open={adding}
        onClose={() => setAdding(false)}
        onDone={(id) => {
          setAdding(false)
          toast.success('PVC record created')
          navigate(`/legal/pvc/persons/${enc(id)}`)
        }}
      />
    </div>
  )
}

type Emp = { employeeId: string; name: string; designation?: string; status?: string }

/** Add a person to PVC compliance: from the employee master, or a franchise / other person by name. */
function NewPersonDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (personId: string) => void }) {
  const [personType, setPersonType] = useState<string>('Employee')
  const [employeeId, setEmployeeId] = useState('')
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [frId, setFrId] = useState('')
  const [mandatory, setMandatory] = useState<boolean | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const emps = useApi(
    () =>
      open
        ? get<{ items: Emp[] } | Emp[]>('/employees', { limit: 500 })
            .then((r) => (Array.isArray(r) ? r : r.items))
            .catch(() => [] as Emp[])
        : Promise.resolve([] as Emp[]),
    [open],
  )
  const staffType = personType === 'Employee'
  // FR / MF / SMF belong to a franchise; an employee may be franchise staff (franchise ID optional)
  const frType = ['FR', 'MF', 'SMF'].includes(personType)
  useEffect(() => {
    if (!open) return
    setEmployeeId('')
    setName('')
    setMobile('')
    setFrId('')
    setMandatory(null)
    setErr(null)
  }, [open])
  const active = useMemo(() => (emps.data ?? []).filter((e) => e.status !== 'Exited'), [emps.data])
  const submit = async () => {
    if (staffType && !employeeId && name.trim().length < 2) return setErr('Pick the employee, or enter the name')
    if (!staffType && name.trim().length < 2) return setErr('Enter the name')
    if (frType && !frId.trim()) return setErr('Enter the franchise ID (for example FR-UP-00305)')
    if (mobile && !/^[6-9]\d{9}$/.test(mobile)) return setErr('Mobile: 10 digits starting 6-9')
    setBusy(true)
    setErr(null)
    try {
      const r = await post<{ personId: string }>(`${PVC_API}/persons`, {
        personType,
        employeeId: staffType && employeeId ? employeeId : undefined,
        name: name.trim() || undefined,
        mobile: mobile || undefined,
        frId: frType || (staffType && frId.trim()) ? frId.trim() : undefined,
        pvcMandatory: mandatory ?? undefined,
      })
      onDone(r.personId)
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      size="lg"
      title="New PVC record"
      description="The PVC policy decides whether the person type is PVC-mandatory; management can change it per person."
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="plus" loading={busy} onClick={submit}>
            Create
          </Button>
        </>
      }
    >
      <FormGrid>
        {err ? <Alert className="col-span-full">{err}</Alert> : null}
        <Field label="Person type" required htmlFor="np-type">
          <Select id="np-type" value={personType} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setPersonType(e.target.value)}>
            {PERSON_TYPES.map((t) => (
              <option key={t} value={t}>
                {PERSON_TYPE_LABEL[t]}
              </option>
            ))}
          </Select>
        </Field>
        {staffType ? (
          <Field label="Employee" htmlFor="np-emp" hint="Name, email and manager come from the employee master">
            <Select id="np-emp" value={employeeId} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setEmployeeId(e.target.value)}>
              <option value="">Not in the employee master</option>
              {active.map((e) => (
                <option key={e.employeeId} value={e.employeeId}>
                  {e.name} · {e.employeeId}
                  {e.designation ? ` · ${e.designation}` : ''}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {!staffType || !employeeId ? (
          <Field label="Full name" required htmlFor="np-name">
            <Input
              id="np-name"
              value={name}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
              maxLength={200}
            />
          </Field>
        ) : null}
        {frType || staffType ? (
          <Field label="Franchise ID" required={frType} htmlFor="np-fr" hint={frType ? undefined : 'Only for franchise staff'}>
            <Input
              id="np-fr"
              value={frId}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFrId(e.target.value.toUpperCase())}
              placeholder="FR-UP-00305"
              maxLength={40}
            />
          </Field>
        ) : null}
        <Field label="Mobile" htmlFor="np-mob">
          <Input
            id="np-mob"
            inputMode="numeric"
            value={mobile}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
          />
        </Field>
        <div className="col-span-full flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2 text-body">
          <span>
            <span className="block font-medium text-ink">PVC mandatory</span>
            <span className="text-xs text-muted">
              {mandatory === null
                ? 'From the policy for this person type'
                : mandatory
                  ? 'Marked mandatory by management'
                  : 'Marked not mandatory'}
            </span>
          </span>
          <Switch checked={mandatory ?? true} onChange={(v: boolean) => setMandatory(v)} label="PVC mandatory" />
        </div>
      </FormGrid>
    </Modal>
  )
}
