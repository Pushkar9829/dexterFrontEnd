// /finance/team-leaders (rules list), /team-leader/new (?from=<approved rule> = revision) and /team-leader/:id.
// Same as the current Team Leader screens: rules list with search (rule, TL, MF, ATM), status / type / TL filters,
// CSV; rule view (status, value or "pending Finance", details, assigned sites, history, other mappings, review dialog
// with maker-checker and remarks to reject, "Revise rule" for approved rules without a pending revision); rule form
// (TL, auto reporting MF, franchise sites only with search / "add sites mapped to this TL" / clear, type, value — may
// stay blank until Finance decides —, validity, remarks, overlap check, drafts in mock mode, Create / Edit right).
// API mode: success is shown only after the server accepted the rule.
import { ownEntryOk } from '@/lib/access'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from '@/lib/toast'
import { apiEnabled, apiSaveTlRule } from '@/data/payoutApi'
import { downloadCsv } from '@/lib/export'
import { can, useRole } from '@/lib/rbac'
import { inrP, logPayout, nowIso, tlStore, toPaise, useFinanceRules, useTl, type TlRule } from '@/data/payout'
import { TEAM_LEADERS, siteByAtm, useSites } from '@/data/network'
import {
  franchiseSites,
  isBmSite,
  metaOf,
  newRuleId,
  ruleStatus,
  tlConflicts,
  tlMetaStore,
  tlReporting,
  valueLabel,
  type TlMeta,
} from './accounts/model'
import { Timeline } from '@/ds/Timeline'
import {
  FORM_BAR,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  DetailList,
  EmptyState,
  Field,
  Input,
  LinkButton,
  Loading,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
} from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { Icon } from '@/ds/icons'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { AreaTabs, PayoutDataNotice, Status, dateOnly, useFirstLoad, type SelectEvent } from './shared'
import { FIn, FSel } from './table'
import { decideTlRuleOn } from './actions'
import { currentUserName } from '@/lib/auth'

const BASE = '/finance/team-leaders'

/** `fill`: list screens — the page stays put and only the table rows scroll. */
export function TlFrame({
  current,
  title,
  info,
  meta,
  actions,
  breadcrumbs,
  fill = false,
  children,
}: {
  current?: 'rules' | 'calc'
  title: string
  info?: string
  meta?: React.ReactNode
  actions?: React.ReactNode
  breadcrumbs?: { label: string; to: string }[]
  fill?: boolean
  children: React.ReactNode
}) {
  const navigate = useNavigate()
  return (
    <div
      data-fill={fill || undefined}
      data-crisp-page
      className={`${fill ? 'flex min-h-0 flex-1 flex-col' : 'flex flex-col'} ${CRISP_SCOPE}`}
    >
      <AreaTabs current="/finance/team-leaders" />
      <PayoutDataNotice />
      <PageHeader
        title={title}
        info={info}
        meta={meta}
        actions={actions}
        breadcrumbs={breadcrumbs ?? [{ label: 'Team Leaders', to: '/finance/team-leaders' }]}
        singleLine={fill}
      />
      {current ? (
        <div className="mb-3 shrink-0">
          <Tabs
            chips
            className="!mb-0"
            value={current}
            onChange={(v: string) => v !== current && navigate(v === 'calc' ? `${BASE}/calculation` : BASE)}
            tabs={[
              { value: 'rules', label: 'Sharing rules' },
              { value: 'calc', label: 'Monthly calculation' },
            ]}
          />
        </div>
      ) : null}
      <div className={fill ? 'flex min-h-0 flex-1 flex-col gap-2' : 'space-y-3'}>{children}</div>
    </div>
  )
}

export function TlRules() {
  const navigate = useNavigate()
  const role = useRole()
  const { rules } = useTl()
  const meta = tlMetaStore.use()
  const loading = useFirstLoad()
  const [q, setQ] = useState('')
  const [fStatus, setFStatus] = useState('')
  const [fType, setFType] = useState('')
  const [fTl, setFTl] = useState('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(25)
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return rules.filter((r) => {
      const st = ruleStatus(r, metaOf(meta, r.id))
      return (
        (!s || [r.id, r.tlId, r.tlName, r.reportingMf, ...r.siteAtmIds].some((v) => v.toLowerCase().includes(s))) &&
        (!fStatus || st === fStatus) &&
        (!fType || r.type === fType) &&
        (!fTl || r.tlName === fTl)
      )
    })
  }, [rules, meta, q, fStatus, fType, fTl])
  const filtered = Boolean(q || fStatus || fType || fTl)
  const reset = (fn: () => void) => {
    fn()
    setPage(1)
  }
  const download = () => {
    downloadCsv(
      'tl-sharing-rules',
      [
        'Rule ID',
        'TL ID',
        'TL Name',
        'Reporting MF / SMF',
        'Sites',
        'Type',
        'Value',
        'Effective From',
        'Effective To',
        'Status',
        'Maker',
        'Checker',
      ],
      rows.map((r) => {
        const m = metaOf(meta, r.id)
        return [
          r.id,
          r.tlId,
          r.tlName,
          r.reportingMf,
          r.siteAtmIds.join(' '),
          r.type,
          valueLabel(r),
          r.effectiveFrom,
          r.effectiveTo ?? '',
          ruleStatus(r, m),
          m.maker,
          m.checker ?? '',
        ]
      }),
    )
    toast(`Downloaded ${rows.length} rules`)
  }
  return (
    <TlFrame
      current="rules"
      fill
      title="Team leader profit sharing"
      info="Franchise Model sites only — Business Model site profit is never shared with team leaders. Historical versions are kept."
      meta={
        <span className="flex items-center gap-1.5">
          <Badge>{rules.length} rules</Badge>
          {rules.some((r) => ruleStatus(r, metaOf(meta, r.id)) === 'Pending') ? (
            <Badge tone="warning">{rules.filter((r) => ruleStatus(r, metaOf(meta, r.id)) === 'Pending').length} pending</Badge>
          ) : null}
        </span>
      }
      actions={
        <>
          {can('Create', role) ? (
            <LinkButton to={`${BASE}/new`} size="sm" icon="plus">
              New TL sharing rule
            </LinkButton>
          ) : null}
        </>
      }
    >
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <ListBar
          count={rows.length}
          of={rules.length}
          noun={['rule', 'rules']}
          view={
            <Select value={fStatus} onChange={(e: SelectEvent) => reset(() => setFStatus(e.target.value))} aria-label="Status">
              <option value="">Any status</option>
              {['Draft', 'Pending', 'Approved', 'Rejected'].map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </Select>
          }
          search={{
            value: q,
            onChange: (v: string) => reset(() => setQ(v)),
            placeholder: 'Search rule, TL, MF, ATM ID',
            label: 'Search rules',
          }}
        >
          <FiltersButton
            count={[fType, fTl].filter(Boolean).length}
            onReset={() =>
              reset(() => {
                setFType('')
                setFTl('')
              })
            }
          >
            <FilterField label="Sharing type">
              <Select value={fType} onChange={(e: SelectEvent) => reset(() => setFType(e.target.value))} aria-label="Sharing type">
                <option value="">Any type</option>
                <option value="Percentage">Percentage</option>
                <option value="Fixed">Fixed</option>
              </Select>
            </FilterField>
            <FilterField label="Team leader">
              <Select value={fTl} onChange={(e: SelectEvent) => reset(() => setFTl(e.target.value))} aria-label="Team leader">
                <option value="">Any team leader</option>
                {[...new Set(rules.map((r) => r.tlName))].map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          <Button variant="secondary" size="sm" icon="download" onClick={download} disabled={!rows.length}>
            Export CSV
          </Button>
        </ListBar>
        <DataTable
          numberFrom={(page - 1) * limit}
          loading={loading && !rules.length}
          rows={rows.slice((page - 1) * limit, page * limit)}
          rowKey={(r: TlRule) => r.id}
          onRowClick={(r: TlRule) => navigate(`${BASE}/${r.id}`)}
          minWidth={1100}
          empty={<EmptyState icon={filtered ? 'search' : 'users'} title={filtered ? 'No rules match' : 'No TL sharing rules yet'} />}
          columns={[
            {
              key: 'id',
              header: 'Rule ID',
              cell: (r: TlRule) => (
                <Link to={`${BASE}/${r.id}`} className="font-medium whitespace-nowrap text-brand-700 hover:underline">
                  {r.id}
                </Link>
              ),
            },
            {
              key: 'tl',
              header: 'Team leader',
              cell: (r: TlRule) => (
                <span className="block whitespace-nowrap">
                  <span className="block font-medium text-ink">{r.tlName}</span>
                  <span className="block text-caption text-muted">{r.tlId}</span>
                </span>
              ),
            },
            {
              key: 'mf',
              header: 'Reporting MF / SMF',
              cell: (r: TlRule) => (
                <span className="block max-w-[260px] truncate" title={r.reportingMf}>
                  {r.reportingMf}
                </span>
              ),
            },
            { key: 'sites', header: 'Sites', align: 'right', cell: (r: TlRule) => r.siteAtmIds.length },
            { key: 'type', header: 'Type', cell: (r: TlRule) => r.type },
            {
              key: 'val',
              header: 'Share',
              cell: (r: TlRule) => (
                <span className="whitespace-nowrap">
                  {r.value ? valueLabel(r) : <span className="text-warning-700">Pending Finance</span>}
                </span>
              ),
            },
            {
              key: 'eff',
              header: 'Effective',
              cell: (r: TlRule) => (
                <span className="whitespace-nowrap">
                  {dateOnly(r.effectiveFrom)} → {r.effectiveTo ? dateOnly(r.effectiveTo) : 'open'}
                </span>
              ),
            },
            { key: 'st', header: 'Status', cell: (r: TlRule) => <Status value={ruleStatus(r, metaOf(meta, r.id))} /> },
            { key: 'maker', header: 'Maker', cell: (r: TlRule) => <span className="whitespace-nowrap">{metaOf(meta, r.id).maker}</span> },
          ]}
        />
        {rows.length ? (
          <Pagination
            page={page}
            limit={limit}
            total={rows.length}
            onPage={setPage}
            onLimit={(n: number) => {
              setLimit(n)
              setPage(1)
            }}
          />
        ) : null}
      </Card>
    </TlFrame>
  )
}

// ── record: view / create / edit ─────────────────────────────────────────
export function TlRuleRecord() {
  const { id = '' } = useParams()
  const [sp] = useSearchParams()
  const from = sp.get('from') ?? ''
  return <TlRulePage key={`${id}|${from}`} id={id} fromId={from} />
}

function TlRulePage({ id, fromId }: { id: string; fromId: string }) {
  const { rules } = useTl()
  const meta = tlMetaStore.use()
  const loading = useFirstLoad()
  const rule = id ? rules.find((r) => r.id === id) : undefined
  if (id && !rule)
    return (
      <TlFrame title={loading ? 'Loading rule…' : 'Rule not found'} breadcrumbs={[{ label: 'Team Leaders', to: BASE }]}>
        {loading ? (
          <Loading />
        ) : (
          <Card>
            <EmptyState
              icon="search"
              title={`Rule ${id} was not found`}
              action={
                <LinkButton icon="list" to={BASE} variant="brand-outline" size="sm">
                  Back to rules
                </LinkButton>
              }
            />
          </Card>
        )}
      </TlFrame>
    )
  if (rule) {
    const m = metaOf(meta, rule.id)
    const editable = m.draft || rule.status === 'Rejected'
    return editable ? <TlRuleForm rule={rule} meta={m} /> : <TlRuleView rule={rule} meta={m} />
  }
  if (fromId && loading && !rules.some((r) => r.id === fromId))
    return (
      <TlFrame title="Loading rule…">
        <Loading />
      </TlFrame>
    )
  const source = fromId ? rules.find((r) => r.id === fromId && r.status === 'Approved') : undefined
  return <TlRuleForm source={source} />
}

function TlRuleView({ rule, meta }: { rule: TlRule; meta: TlMeta }) {
  const role = useRole()
  const { rules } = useTl()
  const allMeta = tlMetaStore.use()
  const [dlg, setDlg] = useState(false)
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const self = !ownEntryOk() && meta.maker === currentUserName()
  const versions = rules.filter((r) => r.tlId === rule.tlId && r.id !== rule.id)
  const pendingRevision = rules.find((r) => metaOf(allMeta, r.id).replaces === rule.id && r.status === 'Pending')
  const open = () => {
    setNote('')
    setErr('')
    setDlg(true)
  }
  const act = async (approve: boolean) => {
    setBusy(true)
    setErr('')
    const r = await decideTlRuleOn(rule, approve, note)
    setBusy(false)
    if (!r.ok) return setErr(r.error)
    toast(`${rule.id} ${approve ? 'approved' : 'rejected'}`)
    setDlg(false)
  }
  return (
    <TlFrame
      title={`${rule.id} · ${rule.tlName}`}
      breadcrumbs={[{ label: 'Team Leaders', to: BASE }]}
      meta={<Status value={rule.status} />}
      actions={
        <>
          {rule.status === 'Pending' && can('Approve', role) ? (
            <Button size="sm" icon="check" onClick={open}>
              Review &amp; approve
            </Button>
          ) : null}
          {rule.status === 'Approved' && can('Edit', role) && !pendingRevision ? (
            <LinkButton to={`${BASE}/new?from=${rule.id}`} size="sm" icon="edit">
              Revise rule (new version)
            </LinkButton>
          ) : null}
        </>
      }
    >
      {!rule.value ? (
        <Alert tone="warning">
          Share value not set — this rule shows “Rule pending Finance approval” in the monthly calculation until Finance configures it.
        </Alert>
      ) : null}
      {pendingRevision ? (
        <Alert tone="info">
          Revision{' '}
          <Link className="font-medium underline" to={`${BASE}/${pendingRevision.id}`}>
            {pendingRevision.id}
          </Link>{' '}
          is pending approval.
        </Alert>
      ) : null}
      <Card className="overflow-hidden">
        <CardHeader title="Team leader sharing rule" />
        <DetailList
          items={[
            { label: 'Team leader', value: `${rule.tlName} (${rule.tlId})` },
            { label: 'Reporting MF / Super MF', value: rule.reportingMf },
            { label: 'Profit sharing type', value: rule.type },
            { label: 'Share', value: valueLabel(rule) },
            { label: 'Effective', value: `${dateOnly(rule.effectiveFrom)} → ${rule.effectiveTo ? dateOnly(rule.effectiveTo) : 'open'}` },
            { label: 'Maker / checker', value: `${meta.maker} / ${meta.checker ?? '—'}` },
            { label: 'Replaces', value: meta.replaces },
            { label: 'Remarks', value: meta.remarks },
            {
              label: `Assigned franchise sites (${rule.siteAtmIds.length})`,
              value: (
                <span className="flex flex-wrap gap-1.5">
                  {rule.siteAtmIds.map((a) => (
                    <span key={a} className="rounded-md border border-line bg-sunken px-2 py-0.5 font-mono text-caption">
                      {a}
                    </span>
                  ))}
                </span>
              ),
            },
          ]}
        />
      </Card>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader title="History" icon="history" />
          <div className="p-4">
            <Timeline oldestFirst items={meta.history.map((h) => ({ at: h.at, by: h.by, text: h.action, detail: h.detail }))} />
          </div>
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title="Other mappings for this team leader" description="Historical mappings and effective dates are preserved." />
          <div className="p-4">
            {versions.length ? (
              <ul className="space-y-2 text-body">
                {versions.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center gap-2">
                    <Link to={`${BASE}/${v.id}`} className="font-medium text-brand-700 hover:underline">
                      {v.id}
                    </Link>
                    <span>
                      {v.siteAtmIds.length} sites · {valueLabel(v)} · {dateOnly(v.effectiveFrom)} →{' '}
                      {v.effectiveTo ? dateOnly(v.effectiveTo) : 'open'}
                    </span>
                    <Status value={ruleStatus(v, metaOf(allMeta, v.id))} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body text-muted">No other mappings.</p>
            )}
          </div>
        </Card>
      </div>
      <Modal
        open={dlg}
        title={`Review ${rule.id}`}
        description={`Maker ${meta.maker}`}
        onClose={() => setDlg(false)}
        footer={
          <>
            <Button icon="arrowLeft" variant="secondary" onClick={() => setDlg(false)}>
              Back
            </Button>
            <Button variant="danger-outline" icon="x" disabled={self || busy} onClick={() => act(false)}>
              Reject
            </Button>
            <Button icon="check" disabled={self} loading={busy} onClick={() => act(true)}>
              Approve
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {self ? <Alert tone="error">You created this rule, so another user must approve or reject it (maker-checker).</Alert> : null}
          {meta.replaces ? (
            <Alert tone="info">
              On approval {meta.replaces} is closed the day before {dateOnly(rule.effectiveFrom)} and kept in history.
            </Alert>
          ) : null}
          <Field label="Remarks (required to reject)" error={err || undefined}>
            <Textarea
              value={note}
              rows={2}
              invalid={Boolean(err)}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
                setNote(e.target.value)
                setErr('')
              }}
            />
          </Field>
        </div>
      </Modal>
    </TlFrame>
  )
}

type RForm = { tlId: string; sites: string[]; type: 'Percentage' | 'Fixed' | ''; value: string; from: string; to: string; remarks: string }

function TlRuleForm({ rule, meta, source }: { rule?: TlRule; meta?: TlMeta; source?: TlRule }) {
  const navigate = useNavigate()
  const role = useRole()
  const rules = useFinanceRules()
  const sites = useSites()
  const base = rule ?? source
  const [f, setF] = useState<RForm>(() => ({
    tlId: base?.tlId ?? '',
    sites: base?.siteAtmIds ?? [],
    type: base?.type ?? '',
    value: !base?.value ? '' : base.type === 'Fixed' ? String(base.value / 100) : String(base.value),
    from: rule?.effectiveFrom ?? '',
    to: rule?.effectiveTo ?? '',
    remarks: meta?.remarks ?? '',
  }))
  const [mode, setMode] = useState<null | 'draft' | 'submit'>(null)
  const [siteQ, setSiteQ] = useState('')
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof RForm>(k: K, v: RForm[K]) => setF((p) => ({ ...p, [k]: v }))
  const tl = TEAM_LEADERS.find((t) => t.id === f.tlId)
  const rep = useMemo(() => tlReporting(f.tlId, f.sites), [f.tlId, f.sites])
  const eligibleSites = useMemo(() => franchiseSites(sites.sites), [sites])
  const direct = useMemo(() => {
    const ids = new Set(rep.directFranchises)
    return eligibleSites.filter((s) => ids.has(s.frId)).map((s) => s.atmId)
  }, [eligibleSites, rep.directFranchises])
  const matches = useMemo(() => {
    const s = siteQ.trim().toLowerCase()
    if (s.length < 2) return []
    return eligibleSites
      .filter(
        (x) => !f.sites.includes(x.atmId) && [x.atmId, x.siteId, x.district, x.location].some((v) => (v ?? '').toLowerCase().includes(s)),
      )
      .slice(0, 12)
  }, [siteQ, eligibleSites, f.sites])

  const valueNum = f.value.trim() === '' ? 0 : Number(f.value)
  const stored = f.type === 'Fixed' ? toPaise(f.value || 0) : Math.round(valueNum * 100) / 100
  const draftRule = { id: rule?.id ?? '__new__', siteAtmIds: f.sites, effectiveFrom: f.from, effectiveTo: f.to || null }
  const conflicts = f.from && f.sites.length ? tlConflicts(draftRule, source ? [source.id] : meta?.replaces ? [meta.replaces] : []) : []

  const check = (m: typeof mode) => {
    const e: Record<string, string> = {}
    if (m && !f.tlId) e.tlId = 'Select the Team Leader.'
    if (m === 'submit') {
      if (!f.sites.length) e.sites = 'Assign at least one Franchise site.'
      if (!f.type) e.type = 'Select the sharing type.'
      if (!f.from) e.from = 'Select the effective-from date.'
    }
    if (f.value.trim() && (!Number.isFinite(valueNum) || valueNum < 0)) e.value = 'Enter a valid non-negative number.'
    else if (f.type === 'Percentage' && valueNum > 100) e.value = 'Percentage cannot exceed 100.'
    if (f.to && f.from && f.to < f.from) e.to = 'Effective-to must be on or after effective-from.'
    const bm = f.sites.filter(isBmSite)
    if (bm.length) e.sites = `Business Model sites are not allowed: ${bm.join(', ')}.`
    const unknown = f.sites.filter((a) => !siteByAtm(a))
    if (unknown.length) e.sites = `Unknown ATM IDs: ${unknown.join(', ')}.`
    if (m === 'submit' && conflicts.length)
      e.form = `Duplicate TL sharing for an overlapping period: ${conflicts.map((c) => `${c.rule.id} (${c.rule.tlName}) on ${c.sites.join(', ')}`).join('; ')}.`
    return e
  }
  const shown = check(mode)

  const save = async (submit: boolean) => {
    const m = submit ? 'submit' : 'draft'
    setMode(m)
    const e = check(m)
    if (Object.keys(e).length) {
      toast(e.form ?? 'Please fix the highlighted fields.', 'error')
      return
    }
    if (apiEnabled && !submit) {
      toast('Drafts are not stored on the server — submit the rule for approval to save it.', 'error')
      return
    }
    const user = currentUserName()
    const at = nowIso()
    const id = rule?.id ?? newRuleId()
    const next: TlRule = {
      id,
      tlId: f.tlId,
      tlName: tl?.name ?? f.tlId,
      reportingMf: rep.label,
      siteAtmIds: f.sites,
      type: (f.type || 'Percentage') as TlRule['type'],
      value: stored,
      effectiveFrom: f.from,
      effectiveTo: f.to || null,
      status: 'Pending',
    }
    const action = submit ? 'Submitted for approval' : 'Saved as draft'
    const nm: TlMeta = {
      maker: meta?.maker ?? user,
      draft: !submit,
      replaces: meta?.replaces ?? source?.id,
      remarks: f.remarks.trim() || undefined,
      history: [
        ...(meta?.history ?? (source ? [{ at, by: user, action: `Revision of ${source.id}` }] : [])),
        { at, by: user, action, detail: `${next.siteAtmIds.length} sites · ${valueLabel(next)}` },
      ],
    }
    tlStore.set((s) => ({ ...s, rules: rule ? s.rules.map((r) => (r.id === id ? next : r)) : [next, ...s.rules] }))
    tlMetaStore.set((all) => ({ ...all, [id]: nm }))
    logPayout({
      by: user,
      area: 'Team Leader',
      ref: id,
      action: `TL rule ${action.toLowerCase()}`,
      before: source ? `${source.id} ${valueLabel(source)}` : undefined,
      after: `${next.type} ${valueLabel(next)} · ${next.siteAtmIds.length} sites · ${next.effectiveFrom}→${next.effectiveTo ?? 'open'}`,
    })
    if (apiEnabled) {
      setBusy(true)
      const ok = await apiSaveTlRule(rule && !source ? rule.id : null, next)
      setBusy(false)
      if (!ok) return
      toast('TL rule submitted for approval')
      navigate(BASE, { replace: true })
      return
    }
    toast(submit ? `${id} submitted for approval` : `${id} saved as draft`)
    navigate(`${BASE}/${id}`, { replace: true })
  }

  const blocked = !can(rule ? 'Edit' : 'Create', role)
  return (
    <TlFrame
      title={rule ? `Edit ${rule.id}` : source ? `Revise ${source.id}` : 'New TL sharing rule'}
      breadcrumbs={[{ label: 'Team Leaders', to: BASE }]}
      info="Assign franchise sites and the share. The share % / amount is a Finance decision — never defaulted."
      meta={rule ? <Status value={ruleStatus(rule, meta ?? { maker: '', history: [] })} /> : null}
    >
      {blocked ? <Alert tone="warning">Your role ({role}) cannot create or edit TL rules.</Alert> : null}
      {source ? (
        <Alert tone="info">
          Revising {source.id}. The current rule stays in force until this version is approved, then it is closed and kept in history.
        </Alert>
      ) : null}
      {rule?.status === 'Rejected' ? (
        <Alert tone="warning">
          Rejected: {[...(meta?.history ?? [])].reverse().find((h) => h.action === 'Rejected')?.detail ?? '—'}. Correct and resubmit.
        </Alert>
      ) : null}
      {shown.form ? <Alert tone="error">{shown.form}</Alert> : null}
      {!shown.form && conflicts.length > 0 ? (
        <Alert tone="warning">
          Overlaps with {conflicts.map((c) => `${c.rule.id} on ${c.sites.join(', ')}`).join('; ')} — submission will be blocked.
        </Alert>
      ) : null}

      <Card className="overflow-hidden">
        <CardHeader title="1. Team leader" />
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <FSel
            label="Team leader name"
            required
            value={f.tlId}
            disabled={!!source}
            options={TEAM_LEADERS.map((t) => ({ value: t.id, label: `${t.name} (${t.id})` }))}
            all="Select"
            onChange={(v) => set('tlId', v)}
            error={shown.tlId}
          />
          <FIn label="Team leader ID (auto)" value={f.tlId} onChange={() => undefined} disabled />
          <FIn label="Rule ID (auto)" value={rule?.id ?? 'Generated on save'} onChange={() => undefined} disabled />
          <FIn
            label="Reporting MF / Super MF (auto)"
            value={rep.label}
            onChange={() => undefined}
            disabled
            hint="From the approved hierarchy of the assigned sites"
          />
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="2. Assigned franchise sites" description="Only Franchise vertical sites are offered — BM sites are excluded." />
        <div className="p-4">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Search site" className="w-full sm:w-80">
              <Input
                placeholder="ATM ID, Site ID, district"
                value={siteQ}
                aria-label="Search site"
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSiteQ(e.target.value)}
              />
            </Field>
            {direct.length > 0 ? (
              <Button icon="plus" variant="secondary" onClick={() => setF((p) => ({ ...p, sites: [...new Set([...p.sites, ...direct])] }))}>
                Add {direct.length} sites mapped to this TL
              </Button>
            ) : null}
            {f.sites.length > 0 ? (
              <Button icon="x" variant="danger-outline" onClick={() => set('sites', [])}>
                Clear all
              </Button>
            ) : null}
          </div>
          {matches.length > 0 ? (
            <ul className="scrollbar-thin mt-2 max-h-56 overflow-y-auto rounded-lg border border-line">
              {matches.map((s) => (
                <li key={s.atmId} className="flex items-center justify-between border-b border-line px-3 py-1.5 text-body last:border-0">
                  <span>
                    <b className="font-mono">{s.atmId}</b> · {s.siteId} · {s.district}, {s.state} · {s.siteType}
                  </span>
                  <Button variant="secondary" size="sm" icon="plus" onClick={() => setF((p) => ({ ...p, sites: [...p.sites, s.atmId] }))}>
                    Add
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {f.sites.map((a) => (
              <span
                key={a}
                className="inline-flex items-center gap-1 rounded-md border border-line bg-sunken px-2 py-0.5 font-mono text-caption"
              >
                {a}
                <button
                  type="button"
                  aria-label={`Remove ${a}`}
                  className="text-muted hover:text-danger-700"
                  onClick={() => setF((p) => ({ ...p, sites: p.sites.filter((x) => x !== a) }))}
                >
                  <Icon name="x" size={12} />
                </button>
              </span>
            ))}
            {!f.sites.length ? <span className="text-body text-muted">No sites assigned.</span> : null}
          </div>
          {shown.sites ? (
            <p className="mt-1.5 text-label text-danger-700" role="alert">
              {shown.sites}
            </p>
          ) : null}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="3. Share and validity" />
        <div className="p-4">
          {rules.tlShareType || rules.tlSharePct != null || rules.tlShareFixed != null ? (
            <Alert tone="info" className="mb-3">
              Finance configuration: type {rules.tlShareType ?? '—'} · % {rules.tlSharePct ?? '—'} · fixed{' '}
              {rules.tlShareFixed != null ? inrP(rules.tlShareFixed) : '—'}.
            </Alert>
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Profit sharing type" required error={shown.type}>
              <div className="flex h-8 items-center gap-4" role="radiogroup" aria-label="Profit sharing type">
                {(['Percentage', 'Fixed'] as const).map((t) => (
                  <label key={t} className="flex items-center gap-1.5 text-body text-ink">
                    <input
                      type="radio"
                      name="tl-type"
                      className="accent-brand-600"
                      checked={f.type === t}
                      onChange={() => set('type', t)}
                    />
                    {t}
                  </label>
                ))}
              </div>
            </Field>
            <FIn
              label={f.type === 'Fixed' ? 'Fixed share (₹ / month)' : 'Sharing percentage (%)'}
              value={f.value}
              onChange={(v) => set('value', v.replace(/[^\d.]/g, ''))}
              error={shown.value}
              hint={!valueNum ? 'Leave blank until Finance approves — calculation will show “Rule pending Finance approval”.' : undefined}
            />
            <FIn label="Effective from" required type="date" value={f.from} onChange={(v) => set('from', v)} error={shown.from} />
            <FIn label="Effective to" type="date" value={f.to} onChange={(v) => set('to', v)} error={shown.to} hint="Blank = open-ended" />
            <Field label="Remarks" className="sm:col-span-2 lg:col-span-4">
              <Textarea value={f.remarks} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => set('remarks', e.target.value)} />
            </Field>
          </div>
        </div>
      </Card>
      <div className={FORM_BAR}>
        <Button variant="secondary" icon="arrowLeft" onClick={() => navigate(-1)} disabled={busy}>
          Back
        </Button>
        <Button variant="brand-outline" icon="file" onClick={() => save(false)} disabled={blocked || busy}>
          Save draft
        </Button>
        <Button icon="send" onClick={() => save(true)} disabled={blocked} loading={busy}>
          Submit
        </Button>
      </div>
    </TlFrame>
  )
}
