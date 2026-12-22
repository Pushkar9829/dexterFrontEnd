// Setup › Escalation matrix › Hierarchy (v2). Port of the current app's screen: table and flow-tree views,
// filters, add / edit / view / delete. API mode: contacts are stored on the server (/setup-config/escalation-contacts —
// read by all staff, changed by Super Admin / Admin, audited). A contact linked to workflow modules is added to the
// escalation job's overdue e-mail when a task of that module reaches the contact's level. The per-module ladder (hours
// per level) is Setup › Hierarchy & escalation › Escalation Matrix. Without a backend: the current app's sample values.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { WF_MODULES } from '@/data/workflow'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  Badge,
  Button,
  CRISP_SCOPE,
  Card,
  CardHeader,
  ConfirmDialog,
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
} from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { usePageSize } from '@/lib/listState'
import { apiEnabled, contactApi, type ApiContact, type ContactBody } from './api'
import { INITIAL_HIERARCHY, type EscalationLevel, type EscalationNode } from './sampleData'
import { Fact, FormError, IconAction, SampleDataNote, ev, today, useServerRows, useUrlFilters } from './shared'
import { FilterField, ListToolbar } from '../workflow/shared'
import { useMasterOptions } from '@/lib/masters'
import { errMsg } from '@/lib/helpers'

const LEVELS: EscalationLevel[] = ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5']
const LEVEL_TONE: Record<EscalationLevel, string> = {
  'Level 1': 'info',
  'Level 2': 'violet',
  'Level 3': 'warning',
  'Level 4': 'danger',
  'Level 5': 'brand',
}
const LEVEL_TITLE: Record<EscalationLevel, string> = {
  'Level 1': 'First Response / Field Ops',
  'Level 2': 'Zonal / Area Management',
  'Level 3': 'Regional & Nodal Leadership',
  'Level 4': 'Executive / Regulatory Escalation',
  'Level 5': 'Management / Board',
}
const LEVEL_OPTION: Record<EscalationLevel, string> = {
  'Level 1': 'Level 1 (Field Support)',
  'Level 2': 'Level 2 (Zonal Management)',
  'Level 3': 'Level 3 (Regional & Nodal)',
  'Level 4': 'Level 4 (Executive)',
  'Level 5': 'Level 5 (Management)',
}
const LEVEL_TREE: Record<EscalationLevel, string> = {
  'Level 1': 'First Response & Field Investigation',
  'Level 2': 'Zonal Management & Technical Operations',
  'Level 3': 'Regional Governance & Nodal Arbitration',
  'Level 4': 'Executive Office & Board Intervention',
  'Level 5': 'Management & Board',
}
const CATEGORIES = [
  'Cash Exhaustion & CBR',
  'Terminal Hardware (FLM/SLM)',
  'Customer Dispute / Failed TXN',
  'Franchisee Settlement & Payout',
  'Critical Network & Security Breach',
]
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
type Form = {
  level: EscalationLevel
  category: string
  role: string
  contact: string
  email: string
  phone: string
  trigger: string
  backup: string
  modules: string[]
  channels: string[]
  status: EscalationNode['status']
}

const levelNo = (l: EscalationLevel) => Number(l.slice(6))
const fromApi = (c: ApiContact): EscalationNode => {
  const level = `Level ${c.level}` as EscalationLevel
  return {
    id: c.contactId,
    level,
    levelTitle: LEVEL_TITLE[level] ?? '',
    category: c.category,
    role: c.role,
    contactName: c.contactName,
    email: c.email,
    phone: c.phone,
    triggerTime: c.triggerTime,
    channels: c.channels,
    status: c.status,
    backupContact: c.backupContact,
    modules: c.modules,
  }
}

export default function EscalationHierarchy() {
  const toast = useToast()
  // client 17.12.2026: Setup removed, settings final — view only
  const canWrite = false
  const server = useServerRows(contactApi.list, fromApi)
  const [local, setLocal] = useState<EscalationNode[]>(INITIAL_HIERARCHY)
  const nodes = server.rows ?? (apiEnabled ? [] : local)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const f = useUrlFilters(['q', 'level', 'category'] as const)
  const [viewMode, setViewMode] = useState<'table' | 'visual'>('table')
  const [view, setView] = useState<EscalationNode | null>(null)
  const [editing, setEditing] = useState<EscalationNode | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({})
  // Masters (System Configuration › Masters): incident categories and channels are admin-editable lists; the edited
  // contact's own values stay selectable when they were deactivated
  const categories = useMasterOptions('escalationCategories', { current: editing?.category, fallback: CATEGORIES }).options
  const channelOpts = useMasterOptions('escalationChannels', {
    current: editing?.channels,
    fallback: ['Email', 'SMS', 'In-App', 'WhatsApp', 'Phone Alert', 'Direct Call', 'Priority Email', 'Formal Docket', 'Phone Direct'],
  }).options
  const [del, setDel] = useState<EscalationNode | null>(null)

  const search = f.get('q')
  const [limit, setLimit] = usePageSize(25)
  const [page, setPage] = useState(1)
  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    const lvl = f.get('level'),
      cat = f.get('category')
    return nodes.filter(
      (n) =>
        (!q ||
          n.contactName.toLowerCase().includes(q) ||
          n.role.toLowerCase().includes(q) ||
          n.email.toLowerCase().includes(q) ||
          n.category.toLowerCase().includes(q)) &&
        (!lvl || n.level === lvl) &&
        (!cat || n.category === cat),
    )
  }, [nodes, search, f])
  // A filter that shrinks the list never leaves the table on an empty page.
  const pageNo = Math.min(page, Math.max(1, Math.ceil(filtered.length / limit)))

  const openCreate = () => {
    setEditing(null)
    setErrors({})
    setFormError(null)
    setForm({
      level: 'Level 1',
      category: categories.find((c) => !c.inactive)?.value ?? 'Cash Exhaustion & CBR',
      role: '',
      contact: '',
      email: '',
      phone: '',
      trigger: 'Immediate upon breach',
      backup: '',
      modules: [],
      channels: ['Email', 'SMS'],
      status: 'Active',
    })
  }
  const openEdit = (n: EscalationNode) => {
    setEditing(n)
    setErrors({})
    setFormError(null)
    setForm({
      level: n.level,
      category: n.category,
      role: n.role,
      contact: n.contactName,
      email: n.email,
      phone: n.phone,
      trigger: n.triggerTime,
      backup: n.backupContact || '',
      modules: n.modules ?? [],
      channels: n.channels?.length ? n.channels : ['Email'],
      status: n.status,
    })
  }
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((x) => (x ? { ...x, [k]: v } : x))
    setErrors((x) => ({ ...x, [k]: undefined }))
    setFormError(null)
  }
  const save = async () => {
    if (!form || busy) return
    const e: typeof errors = {}
    if (form.role.trim().length < 2) e.role = 'Enter the role / designation.'
    if (form.contact.trim().length < 2) e.contact = 'Enter the contact name.'
    if (form.email.trim() && !EMAIL_RE.test(form.email.trim())) e.email = 'Enter a valid e-mail address.'
    if (form.phone.trim() && !/^\+?[0-9][0-9\s()-]{6,18}$/.test(form.phone.trim())) e.phone = 'Enter a valid phone number.'
    if (form.modules.length && !form.email.trim()) e.email = 'An e-mail is needed to notify this contact on escalation.'
    setErrors(e)
    if (Object.keys(e).length) return
    const levelTitle = LEVEL_TITLE[form.level]
    if (apiEnabled) {
      const body: ContactBody = {
        level: levelNo(form.level),
        category: form.category,
        role: form.role.trim(),
        contactName: form.contact.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        triggerTime: form.trigger.trim(),
        backupContact: form.backup.trim(),
        modules: form.modules,
        status: form.status,
        channels: form.channels.length ? form.channels : ['Email'],
      }
      setBusy(true)
      try {
        if (editing) {
          await contactApi.update(editing.id, body)
          toast.success(`Escalation contact ${body.contactName} updated`)
        } else {
          await contactApi.create(body)
          toast.success(`Added ${body.contactName} to ${form.level}`)
        }
        setForm(null)
        server.reload()
      } catch (err) {
        setFormError(errMsg(err))
      } finally {
        setBusy(false)
      }
      return
    }
    if (editing) {
      setLocal((prev) =>
        prev.map((n) =>
          n.id === editing.id
            ? {
                ...n,
                level: form.level,
                levelTitle,
                category: form.category,
                role: form.role,
                contactName: form.contact,
                email: form.email,
                phone: form.phone,
                triggerTime: form.trigger,
                backupContact: form.backup,
                status: form.status,
              }
            : n,
        ),
      )
      toast.success(`Escalation contact ${form.contact} updated`)
    } else {
      setLocal((prev) => [
        ...prev,
        {
          id: `esc-${Date.now()}`,
          level: form.level,
          levelTitle,
          category: form.category,
          role: form.role,
          contactName: form.contact,
          email: form.email,
          phone: form.phone,
          triggerTime: form.trigger,
          channels: form.channels.length ? form.channels : ['Email'],
          status: 'Active',
          backupContact: form.backup,
        },
      ])
      toast.success(`Added ${form.contact} to ${form.level}`)
    }
    setForm(null)
  }

  const remove = async () => {
    if (!del) return
    if (apiEnabled) {
      setBusy(true)
      try {
        await contactApi.remove(del.id)
        toast.info(`Contact ${del.contactName} removed`)
        setDel(null)
        server.reload()
      } catch (err) {
        toast.error(errMsg(err))
      } finally {
        setBusy(false)
      }
      return
    }
    setLocal((prev) => prev.filter((n) => n.id !== del.id))
    toast.info(`Contact ${del.contactName} removed`)
    setDel(null)
  }

  const exportCsv = async () => {
    if (apiEnabled) {
      try {
        await contactApi.exportCsv(
          {
            q: search || undefined,
            level: f.get('level') ? String(levelNo(f.get('level') as EscalationLevel)) : undefined,
            category: f.get('category') || undefined,
          },
          `escalation-hierarchy-${today()}`,
        )
        toast.success('Escalation hierarchy exported')
      } catch (err) {
        toast.error(errMsg(err, 'Export failed'))
      }
      return
    }
    downloadCsv(
      `escalation-hierarchy-${today()}`,
      [
        '#',
        'Level',
        'Level Title',
        'Incident Category',
        'Role / Designation',
        'Contact Name',
        'Email',
        'Phone',
        'Trigger Condition',
        'Status',
      ],
      filtered.map((n, i) => [
        String(i + 1),
        n.level,
        n.levelTitle,
        n.category,
        n.role,
        n.contactName,
        n.email,
        n.phone,
        n.triggerTime,
        n.status,
      ]),
    )
    toast.success('Escalation hierarchy exported')
  }

  const index = new Map(filtered.map((n, i) => [n.id, i + 1]))
  const columns = [
    { key: 'n', header: 'S.N.', cell: (n: EscalationNode) => <span className="text-muted tabular-nums">{index.get(n.id)}</span> },
    { key: 'lvl', header: 'Tier / level', cell: (n: EscalationNode) => <Badge tone={LEVEL_TONE[n.level]}>{n.level}</Badge> },
    { key: 'cat', header: 'Incident category', cell: (n: EscalationNode) => <span className="whitespace-nowrap">{n.category}</span> },
    {
      key: 'role',
      header: 'Role / designation',
      cell: (n: EscalationNode) => <span className="font-medium whitespace-nowrap text-ink">{n.role}</span>,
    },
    {
      key: 'name',
      header: 'Contact person',
      cell: (n: EscalationNode) => <span className="whitespace-nowrap text-brand-700">{n.contactName}</span>,
    },
    {
      key: 'email',
      header: 'Email ID',
      cell: (n: EscalationNode) => <span className="font-mono text-xs whitespace-nowrap">{n.email}</span>,
    },
    {
      key: 'phone',
      header: 'Phone number',
      cell: (n: EscalationNode) => <span className="font-mono text-xs whitespace-nowrap">{n.phone}</span>,
    },
    {
      key: 'trig',
      header: 'Trigger condition',
      cell: (n: EscalationNode) => (
        <span className="block max-w-[220px] truncate" title={n.triggerTime}>
          {n.triggerTime}
        </span>
      ),
    },
    ...(apiEnabled
      ? [
          {
            key: 'mods',
            header: 'Workflow modules',
            cell: (n: EscalationNode) =>
              n.modules?.length ? (
                <span className="block max-w-[200px] truncate" title={n.modules.join(', ')}>
                  {n.modules.join(', ')}
                </span>
              ) : (
                <span className="text-subtle">—</span>
              ),
          },
        ]
      : []),
    { key: 'st', header: 'Status', cell: (n: EscalationNode) => <StatusBadge value={n.status} /> },
    {
      key: 'x',
      header: 'Actions',
      ...PIN_ACTIONS,
      cell: (n: EscalationNode) => (
        <div className="flex items-center gap-0.5">
          <IconAction icon="eye" label="View contact details" onClick={() => setView(n)} />
          {canWrite ? <IconAction icon="edit" label="Edit contact" onClick={() => openEdit(n)} /> : null}
          {canWrite ? <IconAction icon="trash" label="Delete contact" danger onClick={() => setDel(n)} /> : null}
        </div>
      ),
    },
  ]

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Escalation contacts"
        info={
          <>
            Configure multi-level escalation hierarchy, incident routing paths and key operational contacts.
            {apiEnabled ? (
              <>
                {' '}
                A contact linked to workflow modules is also e-mailed when an overdue task of that module is escalated to the contact&apos;s
                level. Hours per level are set in{' '}
                <Link to="/system-configuration/hierarchy" className="font-medium text-brand-700 hover:underline">
                  Hierarchy &amp; escalation matrix
                </Link>
                .{canWrite ? null : ' These are final and view only.'}
              </>
            ) : null}
          </>
        }
        actions={
          <>
            <Tabs
              chips
              className="!mb-0"
              value={viewMode}
              onChange={(v: string) => setViewMode(v as 'table' | 'visual')}
              tabs={[
                { value: 'table', label: 'Table', icon: 'list' },
                { value: 'visual', label: 'Flow tree', icon: 'layers' },
              ]}
            />
            <Button size="sm" variant="secondary" icon="refresh" onClick={server.reload}>
              Refresh
            </Button>
            {canWrite ? (
              <Button size="sm" icon="plus" onClick={openCreate}>
                Add contact
              </Button>
            ) : null}
          </>
        }
      />
      {apiEnabled ? null : <SampleDataNote what="The escalation hierarchy" />}

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <ListToolbar
          count={filtered.length}
          total={nodes.length}
          noun={['contact', 'contacts']}
          search={search}
          onSearch={(v) => f.set('q', v)}
          placeholder="Search contact, role, category"
          filterCount={[f.get('level'), f.get('category')].filter(Boolean).length}
          onReset={f.clear}
          onExport={() => void exportCsv()}
        >
          <FilterField label="Escalation level">
            <Select value={f.get('level')} onChange={ev((v) => f.set('level', v))} aria-label="Escalation level">
              <option value="">All escalation levels</option>
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {LEVEL_OPTION[l]}
                </option>
              ))}
            </Select>
          </FilterField>
          <FilterField label="Incident category">
            <Select value={f.get('category')} onChange={ev((v) => f.set('category', v))} aria-label="Incident category">
              <option value="">All incident categories</option>
              {categories
                .filter((c) => !c.inactive)
                .map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
            </Select>
          </FilterField>
        </ListToolbar>
        {server.error ? (
          <ErrorState message={server.error} onRetry={server.reload} />
        ) : viewMode === 'table' ? (
          <DataTable
            numberFrom={(pageNo - 1) * limit}
            columns={columns}
            rows={filtered.slice((pageNo - 1) * limit, pageNo * limit)}
            rowKey={(n: EscalationNode) => n.id}
            loading={server.loading && !server.rows}
            minWidth={apiEnabled ? 1380 : 1180}
            empty={<EmptyState icon="users" title="No escalation contacts found" description="No contacts match the selected filters." />}
          />
        ) : (
          <div className="scrollbar-thin min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {/* Flow tree: grouped by level; follows the same filters as the table. */}
            {LEVELS.map((lvl) => {
              const inLevel = filtered.filter((n) => n.level === lvl)
              if (lvl === 'Level 5' && !inLevel.length) return null
              return (
                <Card key={lvl}>
                  <CardHeader
                    title={lvl}
                    description={LEVEL_TREE[lvl]}
                    tone="neutral"
                    action={<span className="text-xs text-muted">{inLevel.length} personnel assigned</span>}
                  />
                  {inLevel.length ? (
                    <div className="grid gap-3 p-3 md:grid-cols-2 lg:grid-cols-3">
                      {inLevel.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => setView(n)}
                          className="rounded-lg border border-line bg-paper p-3 text-left transition hover:border-line-strong hover:shadow-sm"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-caption font-semibold text-brand-700 uppercase">{n.category}</p>
                              <p className="mt-0.5 text-body font-semibold text-ink">{n.role}</p>
                            </div>
                            <Badge tone={LEVEL_TONE[lvl]}>{n.triggerTime}</Badge>
                          </div>
                          <div className="mt-2.5 space-y-1 border-t border-line pt-2.5 text-xs">
                            <p className="flex items-center gap-1.5 font-medium text-ink">
                              <Icon name="user" size={13} className="text-subtle" /> {n.contactName}
                            </p>
                            <p className="flex items-center gap-1.5 font-mono text-ink-soft">
                              <Icon name="mail" size={12} className="text-subtle" /> {n.email}
                            </p>
                            <p className="flex items-center gap-1.5 font-mono text-ink-soft">
                              <Icon name="phone" size={12} className="text-subtle" /> {n.phone}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="px-4 py-4 text-xs text-muted">No personnel at this level.</p>
                  )}
                </Card>
              )
            })}
          </div>
        )}
        {filtered.length && viewMode === 'table' ? (
          <Pagination
            page={pageNo}
            limit={limit}
            total={filtered.length}
            onPage={setPage}
            onLimit={(n: number) => (setLimit(n), setPage(1))}
          />
        ) : null}
      </Card>

      <Modal
        open={!!view}
        title={view ? `Escalation contact: ${view.contactName}` : ''}
        description={view ? `${view.level} · ${view.role}` : ''}
        size="lg"
        onClose={() => setView(null)}
        footer={
          <Button icon="x" variant="secondary" onClick={() => setView(null)}>
            Close
          </Button>
        }
      >
        {view ? (
          <dl className="grid gap-3 sm:grid-cols-2">
            <Fact label="Level">
              <Badge tone={LEVEL_TONE[view.level]}>{view.level}</Badge> <span className="text-xs text-muted">{view.levelTitle}</span>
            </Fact>
            <Fact label="Incident category">{view.category}</Fact>
            <Fact label="Email address">
              <span className="font-mono text-xs">{view.email}</span>
            </Fact>
            <Fact label="Phone number">
              <span className="font-mono text-xs">{view.phone}</span>
            </Fact>
            <Fact label="Channels">{view.channels.join(', ')}</Fact>
            <Fact label="Status">{view.status}</Fact>
            <Fact label="Trigger SLA threshold" wide>
              {view.triggerTime}
            </Fact>
            {apiEnabled ? (
              <Fact label="Workflow modules (escalation e-mail)" wide>
                {view.modules?.length ? view.modules.join(', ') : 'Not linked'}
              </Fact>
            ) : null}
            {view.backupContact ? (
              <Fact label="Designated alternate / backup contact" wide>
                {view.backupContact}
              </Fact>
            ) : null}
          </dl>
        ) : null}
      </Modal>

      <Modal
        open={!!form}
        title={editing ? 'Edit escalation contact' : 'Add escalation contact'}
        description="Assign personnel to escalation tiers for automated incident routing."
        size="xl"
        onClose={() => (busy ? undefined : setForm(null))}
        footer={
          <>
            <Button variant="danger-outline" icon="x" disabled={busy} onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button icon="check" loading={busy} onClick={() => void save()}>
              {editing ? 'Save changes' : 'Add contact'}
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
            <Field label="Tier / escalation level" htmlFor="esc-level">
              <Select id="esc-level" value={form.level} onChange={ev((v) => set('level', v as EscalationLevel))}>
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {LEVEL_OPTION[l]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Incident category" htmlFor="esc-cat">
              <Select id="esc-cat" value={form.category} onChange={ev((v) => set('category', v))}>
                {[
                  ...categories,
                  ...(categories.some((c) => c.value === form.category)
                    ? []
                    : [{ value: form.category, label: form.category, inactive: true }]),
                ].map((c) => (
                  <option key={c.value} value={c.value} disabled={c.inactive && c.value !== form.category}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Role / designation" required error={errors.role} htmlFor="esc-role">
              <Input
                id="esc-role"
                invalid={!!errors.role}
                placeholder="e.g. Zonal Technical Engineer"
                value={form.role}
                onChange={ev((v) => set('role', v))}
              />
            </Field>
            <Field label="Contact officer name" required error={errors.contact} htmlFor="esc-name">
              <Input
                id="esc-name"
                invalid={!!errors.contact}
                placeholder="e.g. Sunil Mehta"
                value={form.contact}
                onChange={ev((v) => set('contact', v))}
              />
            </Field>
            <Field label="Official email ID" error={errors.email} htmlFor="esc-email">
              <Input
                id="esc-email"
                type="email"
                className="font-mono"
                invalid={!!errors.email}
                placeholder="e.g. sunil.mehta@dexter.in"
                value={form.email}
                onChange={ev((v) => set('email', v))}
              />
            </Field>
            <Field label="Mobile / emergency phone" error={errors.phone} htmlFor="esc-phone">
              <Input
                id="esc-phone"
                className="font-mono"
                invalid={!!errors.phone}
                placeholder="e.g. +91 98220 44102"
                value={form.phone}
                onChange={ev((v) => set('phone', v))}
              />
            </Field>
            <Field label="Trigger condition" htmlFor="esc-trig">
              <Input id="esc-trig" placeholder="e.g. Breached 2 Hours SLA" value={form.trigger} onChange={ev((v) => set('trigger', v))} />
            </Field>
            <Field label="Alternate / backup contact" htmlFor="esc-backup">
              <Input
                id="esc-backup"
                placeholder="e.g. Amit Sharma (+91 98220 44108)"
                value={form.backup}
                onChange={ev((v) => set('backup', v))}
              />
            </Field>
            <Field label="Status" htmlFor="esc-status">
              <Select id="esc-status" value={form.status} onChange={ev((v) => set('status', v as Form['status']))}>
                <option>Active</option>
                <option>Under Review</option>
              </Select>
            </Field>
            <fieldset className="sm:col-span-2">
              <legend className="mb-1 text-xs font-medium text-ink-soft">Channels</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 rounded-lg border border-line p-2.5">
                {channelOpts.map((c) => (
                  <label key={c.value} className="flex items-center gap-1.5 text-label">
                    <input
                      type="checkbox"
                      checked={form.channels.includes(c.value)}
                      disabled={c.inactive && !form.channels.includes(c.value)}
                      onChange={(e) =>
                        set('channels', e.target.checked ? [...form.channels, c.value] : form.channels.filter((x) => x !== c.value))
                      }
                    />
                    {c.label}
                  </label>
                ))}
              </div>
            </fieldset>
            {apiEnabled ? (
              <fieldset className="sm:col-span-2">
                <legend className="mb-1 text-xs font-medium text-ink-soft">Workflow modules (escalation e-mail at this level)</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 rounded-lg border border-line p-2.5">
                  {WF_MODULES.map((m) => (
                    <label key={m} className="flex items-center gap-1.5 text-label">
                      <input
                        type="checkbox"
                        checked={form.modules.includes(m)}
                        onChange={(e) => set('modules', e.target.checked ? [...form.modules, m] : form.modules.filter((x) => x !== m))}
                      />
                      {m}
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}
          </form>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={!!del}
        title="Remove escalation contact"
        description={del ? `Remove ${del.contactName} (${del.level}, ${del.category}) from the escalation matrix?` : ''}
        confirmLabel="Remove"
        busy={busy}
        onClose={() => setDel(null)}
        onConfirm={() => void remove()}
      />
    </div>
  )
}
