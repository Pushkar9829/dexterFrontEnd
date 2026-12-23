// /finance/payouts/accounts/beneficiaries and /approvals: beneficiary bank accounts and the maker-checker queue,
// as one page with two tabs. Same data and rules as the current Account Mapping screens: search, type / status /
// bank / eligibility filters, CSV downloads, "account in force on a date", review dialog with KYC check,
// approve (supersedes the old account) / reject with remarks. Payout data and the account form stay on the current screens.
import { accessCanChain, ownEntryOk } from '@/lib/access'
import { useMemo, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { can, useRole } from '@/lib/rbac'
import { downloadCsv } from '@/lib/export'
import { maskAccount } from '@/lib/mask'
import { useBeneficiaryAccounts, type BeneficiaryAccount } from '@/data/payout'
import { useCompanySettings } from '@/modules/finance/company'
import { ACCOUNT_STATUSES, BENEFICIARY_TYPES, accountInForce, accountKey, kycOf, paymentEligible } from './accounts/model'
import { toast } from '@/lib/toast'
import {
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  Field,
  Input,
  LinkButton,
  Modal,
  PageHeader,
  Pagination,
  Segmented,
  Select,
  Textarea,
} from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { decideAccountOn } from './actions'
import { AreaTabs, PayoutDataNotice, Status, dateOnly, today, useFirstLoad, type InputEvent, type SelectEvent, NoteLine } from './shared'
import { Table } from '@/ds/Table'
import { currentUserName } from '@/lib/auth'

const CSV_HEAD = [
  'Account ID',
  'Beneficiary Type',
  'Beneficiary ID',
  'Beneficiary',
  'Vertical',
  'ATM ID',
  'Bank',
  'Holder',
  'Account No. (masked)',
  'IFSC',
  'Account Type',
  'Effective From',
  'Status',
  'KYC Verified',
  'Payment Eligible',
  'Maker',
  'Checker',
]
const csvRow = (a: BeneficiaryAccount) => [
  a.id,
  a.beneficiaryType,
  a.beneficiaryId,
  a.name,
  a.vertical,
  a.atmId ?? '',
  a.bank,
  a.holder,
  maskAccount(a.accountNo),
  a.ifsc,
  a.accountType,
  a.effectiveFrom,
  a.status,
  a.kycVerified ? 'Yes' : 'No',
  paymentEligible(a) ? 'Yes' : 'No',
  a.maker,
  a.checker ?? '',
]
const FILTERS = ['q', 'type', 'status', 'bank', 'elig', 'maker'] as const
const BASE = '/finance/payouts/accounts'

export function Eligible({ a }: { a: BeneficiaryAccount }) {
  return paymentEligible(a) ? (
    <Badge tone="success">Payment-eligible</Badge>
  ) : (
    <Badge>{a.status !== 'Active' ? 'Not active' : 'KYC pending'}</Badge>
  )
}

export default function Accounts() {
  const role = useRole()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const accounts = useBeneficiaryAccounts()
  // bank filter choices from the company settings (the old fixed list until they load); banks on record stay selectable
  const company = useCompanySettings().settings
  const bankChoices = [...new Set([...company.banks, ...accounts.map((a) => a.bank).filter(Boolean)])]
  const loading = useFirstLoad()
  const queue = pathname.endsWith('/approvals')
  const { values, page, update, clear } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [reviewId, setReviewId] = useState<string | null>(null)
  // ?review=<account id> (e.g. from the Payouts overview) opens that account's review dialog directly
  const [sp, setSp] = useSearchParams()
  const linkedReview = sp.get('review')
  const closeReview = () => {
    setReviewId(null)
    if (linkedReview)
      setSp(
        (prev) => {
          const q = new URLSearchParams(prev)
          q.delete('review')
          return q
        },
        { replace: true },
      )
  }
  const [lookup, setLookup] = useState(false)
  const user = currentUserName()

  const pending = accounts.filter((a) => a.status === 'Pending')
  const makers = [...new Set(pending.map((a) => a.maker))]
  const kpi = {
    active: accounts.filter((a) => a.status === 'Active').length,
    eligible: accounts.filter(paymentEligible).length,
    superseded: accounts.filter((a) => a.status === 'Superseded').length,
  }

  const rows = useMemo(() => {
    const s = values.q.trim().toLowerCase()
    if (queue)
      return pending.filter(
        (a) =>
          (!s || [a.id, a.name, a.beneficiaryId, a.bank, a.ifsc, a.maker].some((v) => v.toLowerCase().includes(s))) &&
          (!values.type || a.beneficiaryType === values.type) &&
          (!values.maker || a.maker === values.maker),
      )
    return accounts.filter(
      (a) =>
        (!s ||
          [a.id, a.name, a.beneficiaryId, a.atmId ?? '', a.bank, a.ifsc, a.holder].some((v) => v.toLowerCase().includes(s)) ||
          a.accountNo.endsWith(s)) &&
        (!values.type || a.beneficiaryType === values.type) &&
        (!values.status || a.status === values.status) &&
        (!values.bank || a.bank === values.bank) &&
        (!values.elig || (values.elig === 'yes') === paymentEligible(a)),
    )
  }, [accounts, pending, queue, values.q, values.type, values.status, values.bank, values.elig, values.maker])
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = Boolean(values.q || values.type || values.status || values.bank || values.elig || values.maker)
  const openReviewId =
    reviewId ??
    (linkedReview && accessCanChain('finance.payouts.beneficiary', 'Approve', () => can('Approve', role), role) ? linkedReview : null)
  const reviewing = openReviewId ? accounts.find((a) => a.id === openReviewId && a.status === 'Pending') : undefined
  const isChange = (a: BeneficiaryAccount) =>
    accounts.some((x) => x.id !== a.id && x.status === 'Active' && accountKey(x) === accountKey(a))

  const clearAll = () => {
    search.reset()
    clear()
  }
  const exportCsv = () => {
    downloadCsv(queue ? 'account-approvals' : 'beneficiary-accounts', CSV_HEAD, rows.map(csvRow))
    toast(`Downloaded ${rows.length} records`)
  }
  const switchTab = (v: string) => {
    if ((v === 'approvals') !== queue) {
      search.reset()
      navigate(`${BASE}/${v}`)
    }
  }

  const accountCols = [
    {
      key: 'ben',
      header: 'Beneficiary',
      cell: (a: BeneficiaryAccount) => (
        <span className="block">
          <span className="block font-medium text-ink">{a.name}</span>
          <span className="block text-caption text-muted">
            {a.beneficiaryType} · {a.beneficiaryId} · {a.id}
          </span>
        </span>
      ),
    },
    {
      key: 'vert',
      header: 'Vertical',
      cell: (a: BeneficiaryAccount) => (
        <span className="whitespace-nowrap">{a.vertical === 'Business Model' ? 'Business model' : 'Franchise model'}</span>
      ),
    },
    { key: 'atm', header: 'ATM ID', cell: (a: BeneficiaryAccount) => <span className="whitespace-nowrap">{a.atmId || '—'}</span> },
    { key: 'bank', header: 'Bank', cell: (a: BeneficiaryAccount) => <span className="whitespace-nowrap">{a.bank}</span> },
    {
      key: 'acc',
      header: 'Account no.',
      cell: (a: BeneficiaryAccount) => <span className="font-mono text-xs whitespace-nowrap">{maskAccount(a.accountNo)}</span>,
    },
    { key: 'ifsc', header: 'IFSC', cell: (a: BeneficiaryAccount) => <span className="font-mono text-xs whitespace-nowrap">{a.ifsc}</span> },
    {
      key: 'eff',
      header: 'Effective from',
      cell: (a: BeneficiaryAccount) => <span className="whitespace-nowrap">{dateOnly(a.effectiveFrom)}</span>,
    },
    { key: 'st', header: 'Status', cell: (a: BeneficiaryAccount) => <Status value={a.status} /> },
    {
      key: 'kyc',
      header: 'KYC',
      cell: (a: BeneficiaryAccount) =>
        a.kycVerified ? (
          <span className="inline-flex items-center gap-1 text-success-700">
            <Icon name="checkCircle" size={14} />
            Verified
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-warning-700">
            <Icon name="alertTriangle" size={14} />
            Not verified
          </span>
        ),
    },
    { key: 'pay', header: 'Payment', cell: (a: BeneficiaryAccount) => <Eligible a={a} /> },
  ]
  const queueCols = [
    {
      key: 'ben',
      header: 'Beneficiary',
      cell: (a: BeneficiaryAccount) => (
        <span className="block">
          <span className="block font-medium text-ink">{a.name}</span>
          <span className="block text-caption text-muted">
            {a.beneficiaryType} · {a.beneficiaryId} · {a.id}
          </span>
        </span>
      ),
    },
    {
      key: 'req',
      header: 'Request',
      cell: (a: BeneficiaryAccount) => (isChange(a) ? <Badge tone="violet">Account change</Badge> : <Badge tone="info">New account</Badge>),
    },
    { key: 'bank', header: 'Bank', cell: (a: BeneficiaryAccount) => <span className="whitespace-nowrap">{a.bank}</span> },
    {
      key: 'acc',
      header: 'Account no.',
      cell: (a: BeneficiaryAccount) => <span className="font-mono text-xs whitespace-nowrap">{maskAccount(a.accountNo)}</span>,
    },
    { key: 'ifsc', header: 'IFSC', cell: (a: BeneficiaryAccount) => <span className="font-mono text-xs whitespace-nowrap">{a.ifsc}</span> },
    {
      key: 'eff',
      header: 'Effective from',
      cell: (a: BeneficiaryAccount) => <span className="whitespace-nowrap">{dateOnly(a.effectiveFrom)}</span>,
    },
    { key: 'kyc', header: 'KYC', cell: (a: BeneficiaryAccount) => kycOf(a.beneficiaryType, a.beneficiaryId).status },
    {
      key: 'maker',
      header: 'Maker',
      cell: (a: BeneficiaryAccount) => (
        <span className="whitespace-nowrap">
          {a.maker}
          {a.maker === user ? <span className="ml-1 text-caption text-warning-700">(you)</span> : null}
        </span>
      ),
    },
    {
      key: 'act',
      header: '',
      align: 'right',
      cell: (a: BeneficiaryAccount) => (
        <span className="flex justify-end gap-1">
          <LinkButton icon="eye" to={`${BASE}/${a.id}`} size="sm" variant="brand-outline">
            Details
          </LinkButton>
          <Button
            icon="eye"
            size="sm"
            variant="brand-outline"
            disabled={!accessCanChain('finance.payouts.beneficiary', 'Approve', () => can('Approve', role), role)}
            onClick={() => setReviewId(a.id)}
          >
            Review
          </Button>
        </span>
      ),
    },
  ]

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <AreaTabs current="/finance/payouts/accounts/beneficiaries" />
      <PayoutDataNotice />
      <PageHeader
        title="Payout bank accounts"
        meta={
          <>
            <Badge>{accounts.length} accounts</Badge>
            {pending.length ? <Badge tone="warning">{pending.length} waiting for approval</Badge> : null}
            <Badge tone="success">{kpi.eligible} payment-eligible</Badge>
          </>
        }
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
              Export CSV
            </Button>
            <LinkButton to={BASE} variant="brand-outline" size="sm" icon="fileText">
              Payout data
            </LinkButton>
            <Button variant="brand-outline" size="sm" icon="calendar" onClick={() => setLookup(true)}>
              Account on a date
            </Button>
            {can('Create', role) ? (
              <LinkButton to={`${BASE}/new`} size="sm" icon="plus">
                New account
              </LinkButton>
            ) : null}
          </>
        }
      />
      {queue && !accessCanChain('finance.payouts.beneficiary', 'Approve', () => can('Approve', role), role) ? (
        <NoteLine tone="warning" text={`Your role (${role}) can see this queue but cannot approve account changes.`} />
      ) : null}

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <ListBar
          count={rows.length}
          noun={['account', 'accounts']}
          view={
            <Segmented
              neutral
              label="View"
              value={queue ? 'approvals' : 'beneficiaries'}
              onChange={switchTab}
              options={[
                { value: 'beneficiaries', label: 'All accounts', count: accounts.length },
                { value: 'approvals', label: 'Waiting for approval', count: pending.length },
              ]}
            />
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: queue ? 'Search ID, beneficiary, bank, maker' : 'Search ID, name, ATM, bank, IFSC, last digits',
            label: 'Search accounts',
          }}
        >
          <FiltersButton
            count={[values.type, values.maker, values.status, values.bank, values.elig].filter(Boolean).length}
            onReset={() => update({ type: '', maker: '', status: '', bank: '', elig: '' })}
          >
            <FilterField label="Beneficiary type">
              <Select value={values.type} onChange={(e: SelectEvent) => update({ type: e.target.value })} aria-label="Beneficiary type">
                <option value="">All types</option>
                {BENEFICIARY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </FilterField>
            {queue ? (
              <FilterField label="Maker">
                <Select value={values.maker} onChange={(e: SelectEvent) => update({ maker: e.target.value })} aria-label="Maker">
                  <option value="">Any maker</option>
                  {makers.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </FilterField>
            ) : (
              <>
                <FilterField label="Status">
                  <Select value={values.status} onChange={(e: SelectEvent) => update({ status: e.target.value })} aria-label="Status">
                    <option value="">Any status</option>
                    {ACCOUNT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                        {s === 'Active' ? ` (${kpi.active})` : s === 'Superseded' ? ` (${kpi.superseded}, history kept)` : ''}
                      </option>
                    ))}
                  </Select>
                </FilterField>
                <FilterField label="Bank">
                  <Select value={values.bank} onChange={(e: SelectEvent) => update({ bank: e.target.value })} aria-label="Bank">
                    <option value="">Any bank</option>
                    {bankChoices.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </Select>
                </FilterField>
                <FilterField label="Payment eligibility">
                  <Select
                    value={values.elig}
                    onChange={(e: SelectEvent) => update({ elig: e.target.value })}
                    aria-label="Payment eligibility"
                  >
                    <option value="">Any eligibility</option>
                    <option value="yes">Payment-eligible</option>
                    <option value="no">Not eligible</option>
                  </Select>
                </FilterField>
              </>
            )}
          </FiltersButton>
        </ListBar>
        <DataTable
          numberFrom={(page - 1) * limit}
          loading={loading && !accounts.length}
          rows={pageRows}
          rowKey={(a: BeneficiaryAccount) => a.id}
          onRowClick={
            queue
              ? (a: BeneficiaryAccount) =>
                  accessCanChain('finance.payouts.beneficiary', 'Approve', () => can('Approve', role), role) && setReviewId(a.id)
              : (a: BeneficiaryAccount) => navigate(`${BASE}/${a.id}`)
          }
          minWidth={queue ? 1100 : 1200}
          empty={
            <EmptyState
              icon={filtered ? 'search' : queue ? 'checkCircle' : 'landmark'}
              title={filtered ? 'No accounts match' : queue ? 'Nothing is waiting for approval' : 'No beneficiary accounts yet'}
              description={
                filtered
                  ? 'Try another search or filter.'
                  : queue
                    ? 'New accounts and account changes appear here for a checker.'
                    : 'Add the bank account a franchisee, MF or team leader is paid into.'
              }
              action={
                filtered ? (
                  <Button icon="refresh" variant="edit-outline" size="sm" onClick={clearAll}>
                    Reset filters
                  </Button>
                ) : null
              }
            />
          }
          columns={queue ? queueCols : accountCols}
        />
        {rows.length > 0 ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>

      {reviewing ? <ReviewDialog key={reviewing.id} acc={reviewing} onClose={closeReview} /> : null}
      <LookupDialog open={lookup} accounts={accounts} onClose={() => setLookup(false)} />
    </div>
  )
}

/** Checker review: current vs proposed details, KYC check, approve / reject with remarks. */
export function ReviewDialog({ acc, onClose }: { acc: BeneficiaryAccount; onClose: () => void }) {
  const accounts = useBeneficiaryAccounts()
  const kyc = kycOf(acc.beneficiaryType, acc.beneficiaryId)
  const [kycOk, setKycOk] = useState(kyc.verified)
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const current = accounts.find((a) => a.id !== acc.id && a.status === 'Active' && accountKey(a) === accountKey(acc))
  const self = !ownEntryOk() && acc.maker === currentUserName()
  const act = async (approve: boolean) => {
    setBusy(true)
    setErr('')
    const r = await decideAccountOn(acc, approve, kycOk, note)
    setBusy(false)
    if (!r.ok) return setErr(r.error)
    toast(approve ? `${acc.id} approved${current ? `; ${current.id} superseded` : ''}` : `${acc.id} rejected`)
    onClose()
  }
  const fields: [string, string | undefined, string | undefined][] = [
    ['Bank', current?.bank, acc.bank],
    ['Holder', current?.holder, acc.holder],
    ['Account no.', current ? maskAccount(current.accountNo) : undefined, maskAccount(acc.accountNo)],
    ['IFSC', current?.ifsc, acc.ifsc],
    ['Account type', current?.accountType, acc.accountType],
    ['PAN', current?.pan, acc.pan],
    ['Effective from', current?.effectiveFrom, acc.effectiveFrom],
    ['Document', current?.document, acc.document],
  ]
  return (
    <Modal
      open
      size="xl"
      onClose={onClose}
      title={`Review ${acc.id}`}
      description={`${acc.beneficiaryType} · ${acc.name} · maker ${acc.maker}`}
      footer={
        <>
          <Button icon="arrowLeft" variant="secondary" onClick={onClose}>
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
        {self ? <Alert tone="error">You made this change, so another user must approve or reject it (maker-checker).</Alert> : null}
        <div className="overflow-hidden rounded-lg border border-line">
          <Table dense>
            <thead>
              <tr>
                <th>Field</th>
                <th>Current (in force)</th>
                <th>Proposed</th>
              </tr>
            </thead>
            <tbody>
              {fields.map(([f, a, b]) => (
                <tr key={f}>
                  <td className="text-muted">{f}</td>
                  <td>{a || '—'}</td>
                  <td className={a && a !== b ? 'font-semibold text-brand-700' : ''}>{b || '—'}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
        {current ? <p className="text-xs text-muted">On approval {current.id} becomes superseded and stays in history.</p> : null}
        <div className="rounded-lg border border-line p-3">
          <p className="font-medium text-ink">KYC check</p>
          <p className="mb-2 text-xs text-muted">
            System: {kyc.status}
            {kyc.pan ? ` · KYC PAN ${kyc.pan}` : ''}
            {kyc.pan && kyc.pan !== acc.pan ? ' (differs from the entered PAN)' : ''}
          </p>
          <label className="flex items-center gap-2 text-body text-ink">
            <input type="checkbox" checked={kycOk} onChange={(e) => setKycOk(e.target.checked)} />
            KYC verified: PAN and bank proof match the beneficiary
          </label>
          {!kycOk ? (
            <p className="mt-1.5 text-xs text-warning-700">Without KYC the account becomes active but is not payment-eligible.</p>
          ) : null}
        </div>
        <Field label="Remarks (required to reject)" htmlFor="review-note" error={err || undefined}>
          <Textarea
            id="review-note"
            value={note}
            rows={2}
            invalid={!!err}
            onChange={(e: InputEvent) => (setNote(e.target.value), setErr(''))}
          />
        </Field>
      </div>
    </Modal>
  )
}

/** Which approved account a payment on a date would use (latest effective-from on or before the date). */
function LookupDialog({ open, accounts, onClose }: { open: boolean; accounts: BeneficiaryAccount[]; onClose: () => void }) {
  const [ben, setBen] = useState('')
  const [date, setDate] = useState(today)
  const [atm, setAtm] = useState('')
  const options = useMemo(() => {
    const seen = new Map<string, string>()
    accounts.forEach((a) => seen.set(a.beneficiaryId, `${a.beneficiaryId} · ${a.name}`))
    return [...seen.entries()]
  }, [accounts])
  const id = options.find(([, l]) => l === ben)?.[0] ?? ben.trim()
  const hit = id && date ? accountInForce(accounts, id, date, atm.trim() || undefined) : undefined
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Account in force on a date"
      description="Payments use the approved account whose effective-from date is the latest on or before the payment date."
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Beneficiary" htmlFor="eff-ben" className="sm:col-span-2">
          <Input
            id="eff-ben"
            list="eff-ben-list"
            value={ben}
            placeholder="Search beneficiary ID or name"
            onChange={(e: InputEvent) => setBen(e.target.value)}
          />
        </Field>
        <datalist id="eff-ben-list">
          {options.map(([k, l]) => (
            <option key={k} value={l} />
          ))}
        </datalist>
        <Field label="Payment date" htmlFor="eff-date">
          <Input id="eff-date" type="date" value={date} onChange={(e: InputEvent) => setDate(e.target.value)} />
        </Field>
        <Field label="ATM ID (optional)" htmlFor="eff-atm">
          <Input id="eff-atm" value={atm} onChange={(e: InputEvent) => setAtm(e.target.value)} />
        </Field>
      </div>
      {id ? (
        <div className="mt-3">
          {hit ? (
            <Alert tone="success" title={`${hit.id} · ${hit.bank}`}>
              {maskAccount(hit.accountNo)} · {hit.ifsc} · effective {dateOnly(hit.effectiveFrom)} · {hit.status} ·{' '}
              {paymentEligible(hit) ? 'payment-eligible' : hit.status !== 'Active' ? 'not active' : 'KYC pending'}
              <LinkButton icon="eye" to={`${BASE}/${hit.id}`} variant="brand-outline" size="sm" className="mt-2">
                Open account
              </LinkButton>
            </Alert>
          ) : (
            <Alert tone="warning">No approved account is in force for this beneficiary on {dateOnly(date)}.</Alert>
          )}
        </div>
      ) : null}
    </Modal>
  )
}
