// /finance/payouts/accounts/new (?from=<active account id> = account change request) and /accounts/:id.
// Same as the current Beneficiary account screens:
// - view (any status other than Draft / Rejected): status, KYC and payment-eligibility badges, all details (account
//   no. masked), superseded / change-in-progress notices, "Review & approve" (Approve right, pending), "Request account
//   change" (Edit right, active, no change pending), account-change audit trail, previous / other accounts;
// - form (new, change request, Draft / Rejected record): beneficiary type and pick-list from the masters, auto name /
//   vertical / hierarchy, optional site-specific ATM, PAN (auto from KYC), bank, holder, account no. (hidden, show
//   toggle) + confirm (paste disabled), IFSC, type, effective from, document type + upload; the same validation
//   (formats, duplicates, pending change, nothing changed); drafts (mock mode only); Create / Edit right.
// API mode: the account is sent to the server and success is shown only after it accepted it.
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from '@/lib/toast'
import type { FileValue } from '@/components/ui/Form'
import { maskAccount } from '@/lib/mask'
import { can, useRole } from '@/lib/rbac'
import {
  BANKS,
  VERTICALS,
  accountStore,
  logPayout,
  nowIso,
  useBeneficiaryAccounts,
  type BeneficiaryAccount,
  type BeneficiaryType,
  type Vertical,
} from '@/data/payout'
import { siteByAtm, useSites } from '@/data/network'
import { apiCreateAccount, apiEnabled, fileBlock } from '@/data/payoutApi'
import { useFranchises } from '@/data/franchises'
import {
  ACC_RE,
  BENEFICIARY_TYPES,
  DOC_TYPES,
  IFSC_RE,
  PAN_RE,
  accountKey,
  beneficiaryName,
  beneficiaryOptions,
  duplicateOf,
  hierarchyOf,
  kycOf,
  nextAccountId,
  sitesFor,
  verticalForAtm,
} from './accounts/model'
import { useCompanySettings } from '@/modules/finance/company'
import { Timeline } from '@/ds/Timeline'
import {
  CRISP_SCOPE,
  FORM_BAR,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DetailList,
  EmptyState,
  Field,
  Input,
  LinkButton,
  Loading,
  PageHeader,
} from '@/ds/ui'
import { Eligible, ReviewDialog } from './Accounts'
import { AreaTabs, PayoutDataNotice, Status, dateOnly, useFirstLoad } from './shared'
import { FIn, FSel, FileField } from './table'
import { useMasterOptions } from '@/lib/masters'
import { todayIso } from '@/lib/format'
import { currentUserName } from '@/lib/auth'

const BASE = '/finance/payouts/accounts'
const CRUMBS = [{ label: 'Payout bank accounts', to: `${BASE}/beneficiaries` }]

type Form = {
  beneficiaryType: BeneficiaryType | ''
  beneficiaryId: string
  pickText: string
  otherName: string
  otherVertical: Vertical | ''
  atmId: string
  /** Site ID, used while the site has no ATM ID yet (the ATM ID is entered at Tech live). */
  siteRef: string
  pan: string
  bank: string
  holder: string
  accountNo: string
  confirmAccountNo: string
  ifsc: string
  /** Masters: 'bankAccountTypes' (admin-editable) */
  accountType: string
  docType: string
  doc: FileValue
  effectiveFrom: string
}
const blank = (): Form => ({
  beneficiaryType: '',
  beneficiaryId: '',
  pickText: '',
  otherName: '',
  otherVertical: '',
  atmId: '',
  siteRef: '',
  pan: '',
  bank: '',
  holder: '',
  accountNo: '',
  confirmAccountNo: '',
  ifsc: '',
  accountType: '',
  docType: '',
  doc: null,
  effectiveFrom: todayIso(),
})
function fromRecord(a: BeneficiaryAccount, change: boolean): Form {
  const [docType, docName] = a.document?.includes(': ') ? a.document.split(': ') : ['', a.document ?? '']
  return {
    beneficiaryType: a.beneficiaryType,
    beneficiaryId: a.beneficiaryId,
    pickText: `${a.beneficiaryId} · ${a.name}`,
    otherName: a.beneficiaryType === 'Other' ? a.name : '',
    otherVertical: a.vertical,
    atmId: a.atmId ?? '',
    siteRef: a.atmId ? '' : (a.siteId ?? ''),
    pan: a.pan,
    bank: a.bank,
    holder: a.holder,
    accountNo: change ? '' : a.accountNo,
    confirmAccountNo: change ? '' : a.accountNo,
    ifsc: change ? '' : a.ifsc,
    accountType: a.accountType,
    docType: change ? '' : docType || (/statement/i.test(docName) ? 'Bank Statement' : 'Cancelled Cheque'),
    doc: change || !docName ? null : { name: docName, size: 0 },
    effectiveFrom: change ? todayIso() : a.effectiveFrom,
  }
}

function Frame({
  title,
  info,
  meta,
  actions,
  children,
}: {
  title: string
  info?: string
  meta?: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div data-crisp-page className={`flex flex-col ${CRISP_SCOPE}`}>
      <AreaTabs current="/finance/payouts/accounts/beneficiaries" />
      <PayoutDataNotice />
      <PageHeader title={title} info={info} breadcrumbs={CRUMBS} meta={meta} actions={actions} />
      <div className="space-y-3">{children}</div>
    </div>
  )
}

export default function AccountRecordRoute() {
  const { id = '' } = useParams()
  const [sp] = useSearchParams()
  const from = sp.get('from') ?? ''
  return <AccountRecord key={`${id}|${from}`} id={id} fromId={from} />
}

function AccountRecord({ id, fromId }: { id: string; fromId: string }) {
  const accounts = useBeneficiaryAccounts()
  const loading = useFirstLoad()
  const rec = id ? accounts.find((a) => a.id === id) : undefined
  if (id && !rec)
    return (
      <Frame title={loading ? 'Loading account…' : 'Account not found'}>
        {loading ? (
          <Loading />
        ) : (
          <Card>
            <EmptyState
              icon="search"
              title={`Account ${id} was not found`}
              action={
                <LinkButton icon="landmark" to={`${BASE}/beneficiaries`} variant="brand-outline" size="sm">
                  Back to beneficiary accounts
                </LinkButton>
              }
            />
          </Card>
        )}
      </Frame>
    )
  if (rec && rec.status !== 'Draft' && rec.status !== 'Rejected') return <AccountView acc={rec} />
  // a change request waits for the source account (API mode loads it after the first render)
  if (fromId && loading && !accounts.some((a) => a.id === fromId))
    return (
      <Frame title="Loading account…">
        <Loading />
      </Frame>
    )
  const source = fromId ? accounts.find((a) => a.id === fromId && a.status === 'Active') : undefined
  return <AccountForm rec={rec} source={source} />
}

function AccountView({ acc }: { acc: BeneficiaryAccount }) {
  const role = useRole()
  const accounts = useBeneficiaryAccounts()
  const [review, setReview] = useState(false)
  const h = hierarchyOf(acc.beneficiaryType, acc.beneficiaryId)
  const related = accounts
    .filter((a) => a.id !== acc.id && accountKey(a) === accountKey(acc))
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
  const pendingChange = related.find((a) => a.status === 'Pending' || a.status === 'Draft')
  return (
    <Frame
      title={`${acc.id} · ${acc.name}`}
      meta={<Status value={acc.status} />}
      actions={
        <>
          {acc.status === 'Pending' && can('Approve', role) ? (
            <Button size="sm" icon="check" onClick={() => setReview(true)}>
              Review &amp; approve
            </Button>
          ) : null}
          {acc.status === 'Active' && can('Edit', role) && !pendingChange ? (
            <LinkButton to={`${BASE}/new?from=${acc.id}`} size="sm" icon="edit">
              Request account change
            </LinkButton>
          ) : null}
        </>
      }
    >
      {acc.status === 'Superseded' ? (
        <Alert tone="info">
          This account was replaced and is kept for history and effective-date look-ups only. It cannot be used for new payments.
        </Alert>
      ) : null}
      {pendingChange ? (
        <Alert tone="warning">
          A change for this beneficiary is in progress:{' '}
          <Link className="font-medium underline" to={`${BASE}/${pendingChange.id}`}>
            {pendingChange.id}
          </Link>{' '}
          ({pendingChange.status}).
        </Alert>
      ) : null}
      <Card className="overflow-hidden">
        <CardHeader
          title="Beneficiary bank account"
          action={
            <span className="flex flex-wrap gap-1.5">
              <Badge tone={acc.kycVerified ? 'success' : 'warning'}>{acc.kycVerified ? 'KYC verified' : 'KYC not verified'}</Badge>
              <Eligible a={acc} />
            </span>
          }
        />
        <div className="grid lg:grid-cols-2">
          <DetailList
            items={[
              { label: 'Beneficiary type', value: acc.beneficiaryType },
              { label: 'Beneficiary', value: `${acc.name} (${acc.beneficiaryId})` },
              { label: 'Business vertical', value: acc.vertical },
              { label: 'Super MF / MF / Franchisee', value: `${h.smf} / ${h.mf} / ${h.fr}` },
              { label: 'ATM ID / Site ID', value: acc.atmId ? `${acc.atmId} / ${acc.siteId ?? '—'}` : 'All sites (beneficiary level)' },
              { label: 'PAN', value: acc.pan },
              { label: 'Bank', value: acc.bank },
              { label: 'Account holder', value: acc.holder },
            ]}
          />
          <DetailList
            items={[
              { label: 'Account number', value: <span className="font-mono">{maskAccount(acc.accountNo)}</span> },
              { label: 'IFSC', value: <span className="font-mono">{acc.ifsc}</span> },
              { label: 'Account type', value: acc.accountType },
              { label: 'Supporting document', value: acc.document },
              { label: 'Effective from', value: dateOnly(acc.effectiveFrom) },
              { label: 'Maker', value: acc.maker },
              { label: 'Checker', value: acc.checker },
            ]}
          />
        </div>
      </Card>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader title="Account-change audit trail" icon="history" />
          <div className="p-4">
            <Timeline oldestFirst items={acc.history.map((h) => ({ at: h.at, by: h.by, text: h.action, detail: h.detail }))} />
          </div>
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title="Previous / other accounts" description="Old details are retained, never deleted." />
          <div className="p-4">
            {related.length ? (
              <ul className="space-y-2 text-body">
                {related.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2">
                    <Link to={`${BASE}/${r.id}`} className="font-semibold text-brand-700 hover:underline">
                      {r.id}
                    </Link>
                    <span>
                      {r.bank} · {maskAccount(r.accountNo)} · from {dateOnly(r.effectiveFrom)}
                    </span>
                    <Status value={r.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body text-muted">No other accounts.</p>
            )}
          </div>
        </Card>
      </div>
      {review && acc.status === 'Pending' ? <ReviewDialog key={acc.id} acc={acc} onClose={() => setReview(false)} /> : null}
    </Frame>
  )
}

function AccountForm({ rec, source }: { rec?: BeneficiaryAccount; source?: BeneficiaryAccount }) {
  const navigate = useNavigate()
  const accountTypes = useMasterOptions('bankAccountTypes', {
    current: rec?.accountType ?? source?.accountType,
    fallback: ['Current', 'Savings'],
  }).options
  const role = useRole()
  useFranchises()
  const allSites = useSites()
  // bank choices from company settings (the old fixed list until they load), as on the accounts list
  const company = useCompanySettings().settings
  const banks = [
    ...new Set([
      ...(company.banks.length ? company.banks : BANKS),
      ...(rec?.bank ? [rec.bank] : []),
      ...(source?.bank ? [source.bank] : []),
    ]),
  ]
  const [f, setF] = useState<Form>(() => (rec ? fromRecord(rec, false) : source ? fromRecord(source, true) : blank()))
  // Masters: 'financeDocTypes' beneficiary list (DOC_TYPES = offline fallback); the record's stored type stays selectable
  const docTypes = useMasterOptions('financeDocTypes', {
    current: f.docType || undefined,
    fallback: DOC_TYPES,
    filter: { field: 'lists', value: 'beneficiary' },
  }).options
  const [mode, setMode] = useState<null | 'draft' | 'submit'>(null)
  const [showAcc, setShowAcc] = useState(false)
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }))
  const locked = !!source || (!!rec && rec.history.some((h) => h.action.startsWith('Change request')))

  const options = useMemo(() => beneficiaryOptions(f.beneficiaryType), [f.beneficiaryType])
  const kyc = kycOf(f.beneficiaryType, f.beneficiaryId)
  const h = hierarchyOf(f.beneficiaryType, f.beneficiaryId)
  const name = f.beneficiaryType === 'Other' ? f.otherName.trim() : (beneficiaryName(f.beneficiaryType, f.beneficiaryId) ?? '')
  const site = f.atmId.trim()
    ? siteByAtm(f.atmId)
    : f.siteRef.trim()
      ? allSites.sites.find((s) => s.siteId === f.siteRef.trim().toUpperCase())
      : undefined
  const vertical: Vertical | '' =
    f.beneficiaryType === 'Other' ? f.otherVertical : f.beneficiaryId ? (site ? verticalForAtm(site.atmId) : 'Franchise Model') : ''
  const siteOptions = useMemo(() => sitesFor(f.beneficiaryType, f.beneficiaryId).slice(0, 300), [f.beneficiaryType, f.beneficiaryId])
  const panAuto = !!kyc.pan

  const pickBeneficiary = (text: string) => {
    const hit = options.find((o) => `${o.id} · ${o.name}` === text || o.id.toLowerCase() === text.trim().toLowerCase())
    setF((p) => {
      if (!hit) return { ...p, pickText: text, beneficiaryId: '' }
      const k = kycOf(p.beneficiaryType, hit.id)
      return {
        ...p,
        pickText: `${hit.id} · ${hit.name}`,
        beneficiaryId: hit.id,
        pan: k.pan ?? p.pan,
        holder: p.holder || hit.name,
        atmId: '',
        siteRef: '',
      }
    })
  }

  /** Format / duplicate errors always; required-field errors once the user tried to save. */
  const check = (m: 'draft' | 'submit' | null): Record<string, string> => {
    const e: Record<string, string> = {}
    const need = (k: keyof Form, msg: string) => {
      if (!String(f[k] ?? '').trim() && !e[k]) e[k] = msg
    }
    if (m) {
      if (!f.beneficiaryType) e.beneficiaryType = 'Select the beneficiary type.'
      if (f.beneficiaryType === 'Other') need('otherName', 'Enter the beneficiary name.')
      else if (f.beneficiaryType && !f.beneficiaryId)
        e.pickText = f.pickText ? 'Pick a beneficiary from the list.' : 'Select the beneficiary.'
    }
    if (m === 'submit') {
      if (f.beneficiaryType === 'Other') need('otherVertical', 'Select the business vertical.')
      need('pan', 'PAN is required.')
      need('bank', 'Select the bank.')
      need('holder', 'Enter the account holder name.')
      need('accountNo', 'Enter the account number.')
      need('confirmAccountNo', 'Re-enter the account number.')
      need('ifsc', 'Enter the IFSC code.')
      need('accountType', 'Select the account type.')
      need('docType', 'Select the document type.')
      if (!f.doc) e.doc = 'Upload a cancelled cheque or bank statement.'
      need('effectiveFrom', 'Select the effective-from date.')
      if (f.beneficiaryType) {
        const key = accountKey({ beneficiaryType: f.beneficiaryType, beneficiaryId: f.beneficiaryId, atmId: f.atmId.trim() || undefined })
        const other = accountStore.get().find((a) => a.id !== rec?.id && a.status === 'Pending' && accountKey(a) === key)
        if (other) e.form = `A change for this beneficiary is already pending approval (${other.id}).`
      }
    }
    if (!f.atmId.trim() && f.siteRef.trim()) {
      if (!site) e.siteRef = 'Site ID not found in the Site master.'
      else if (f.beneficiaryType === 'Franchisee' && site.frId !== f.beneficiaryId)
        e.siteRef = `This site belongs to another franchise (${site.frId}).`
    }
    if (f.atmId.trim()) {
      if (!site) e.atmId = 'ATM ID not found in the Site master.'
      else if (f.beneficiaryType === 'Franchisee' && site.frId !== f.beneficiaryId)
        e.atmId = `This ATM belongs to another franchise (${site.frId}).`
    }
    if (f.pan && !PAN_RE.test(f.pan)) e.pan = 'PAN format must be AAAAA9999A.'
    if (f.ifsc && !IFSC_RE.test(f.ifsc)) e.ifsc = 'IFSC must be 11 characters: 4 letters, 0, then 6 letters/digits (e.g. HDFC0001234).'
    if (f.accountNo && !ACC_RE.test(f.accountNo)) e.accountNo = 'Account number must be 9–18 digits.'
    if (f.confirmAccountNo && f.confirmAccountNo !== f.accountNo) e.confirmAccountNo = 'Account numbers do not match.'
    if (f.holder && !/^[A-Za-z0-9 .&'()-]{3,}$/.test(f.holder)) e.holder = 'Enter a valid account holder name.'
    const dup = duplicateOf(f.accountNo, f.ifsc, f.beneficiaryId || '__new__', rec?.id)
    if (dup) e.accountNo = `Duplicate: this account no. + IFSC is already mapped to ${dup.name} (${dup.id}). Use a different account.`
    if (
      source &&
      f.accountNo === source.accountNo &&
      f.ifsc === source.ifsc &&
      f.bank === source.bank &&
      f.holder === source.holder &&
      f.accountType === source.accountType
    )
      e.form = 'Nothing changed compared with the current account.'
    if (m === 'submit' && f.doc && !e.doc) {
      const block = fileBlock(f.doc)
      if (block) e.doc = block
    }
    return e
  }
  const shown = check(mode)
  const err = (k: string) => shown[k]

  const save = async (submit: boolean) => {
    const m = submit ? 'submit' : 'draft'
    setMode(m)
    const e = check(m)
    if (Object.keys(e).length) {
      toast(e.form ?? 'Please fix the highlighted fields.', 'error')
      return
    }
    if (apiEnabled && !submit) {
      toast('Drafts are not stored on the server — submit the account for approval to save it.', 'error')
      return
    }
    const user = currentUserName()
    const at = nowIso()
    const newId = rec?.id ?? nextAccountId()
    const benId = f.beneficiaryType === 'Other' ? f.beneficiaryId || `OTH-${newId.replace(/\D/g, '')}` : f.beneficiaryId
    const status: BeneficiaryAccount['status'] = submit ? 'Pending' : 'Draft'
    const action = submit ? (source || locked ? 'Account change submitted' : 'Submitted for approval') : 'Saved as draft'
    const next: BeneficiaryAccount = {
      id: newId,
      beneficiaryType: f.beneficiaryType as BeneficiaryType,
      beneficiaryId: benId,
      name,
      vertical: (vertical || 'Franchise Model') as Vertical,
      atmId: f.atmId.trim() || undefined,
      siteId: site?.siteId,
      pan: f.pan,
      bank: f.bank,
      holder: f.holder.trim(),
      accountNo: f.accountNo,
      ifsc: f.ifsc,
      accountType: (f.accountType || 'Current') as BeneficiaryAccount['accountType'],
      document: f.doc ? `${f.docType || 'Document'}: ${f.doc.name}` : undefined,
      effectiveFrom: f.effectiveFrom,
      status,
      kycVerified: false, // set by the checker at approval
      maker: rec?.maker ?? user,
      history: [
        ...(rec?.history ??
          (source
            ? [
                {
                  at,
                  by: user,
                  action: `Change request for ${source.id}`,
                  detail: `Current: ${source.bank} ${maskAccount(source.accountNo)}`,
                },
              ]
            : [])),
        { at, by: user, action, detail: `${f.bank || '—'} ${f.accountNo ? maskAccount(f.accountNo) : ''} ${f.ifsc}`.trim() },
      ],
    }
    accountStore.set((list) => (rec ? list.map((a) => (a.id === rec.id ? next : a)) : [next, ...list]))
    logPayout({
      by: user,
      area: 'Account Mapping',
      ref: newId,
      action,
      before: source ? `${source.id} ${source.bank} ${maskAccount(source.accountNo)}` : rec ? `${rec.status}` : undefined,
      after: `${status} ${next.bank} ${next.accountNo ? maskAccount(next.accountNo) : ''}`,
    })
    if (apiEnabled) {
      // the server assigns the account id; a change request is a new Pending account that supersedes the old one on approval
      setBusy(true)
      const ok = await apiCreateAccount(next, f.doc?.fileId)
      setBusy(false)
      if (!ok) return
      toast('Account submitted for approval')
      navigate(`${BASE}/approvals`, { replace: true })
      return
    }
    toast(submit ? `${newId} submitted for approval` : `${newId} saved as draft`)
    navigate(`${BASE}/${newId}`, { replace: true })
  }

  const title = rec ? `Edit ${rec.id}` : source ? `Change account · ${source.id}` : 'New beneficiary account'
  const blocked = !can(rec ? 'Edit' : 'Create', role)
  return (
    <Frame
      title={title}
      info="All changes go to a checker; the current account stays in force until approval."
      meta={rec ? <Status value={rec.status} /> : null}
    >
      {rec?.status === 'Rejected' ? (
        <Alert tone="warning">
          Rejected: {[...rec.history].reverse().find((x) => x.action === 'Rejected')?.detail ?? '—'}. Correct and resubmit.
        </Alert>
      ) : null}
      {source ? (
        <Alert tone="info">
          Changing the account of <b>{source.name}</b>. Current: {source.bank} · {maskAccount(source.accountNo)} · {source.ifsc}. Re-enter
          the new account details.
        </Alert>
      ) : null}
      {blocked ? <Alert tone="warning">Your role ({role}) cannot create or edit beneficiary accounts.</Alert> : null}
      {shown.form ? <Alert tone="error">{shown.form}</Alert> : null}

      <Card className="overflow-hidden">
        <CardHeader title="1. Beneficiary" description="Name, vertical and hierarchy are fetched from the approved masters." />
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <FSel
            label="Beneficiary type"
            required
            value={f.beneficiaryType}
            disabled={locked}
            options={BENEFICIARY_TYPES}
            all="Select"
            error={err('beneficiaryType')}
            onChange={(v) =>
              setF((p) => ({
                ...p,
                beneficiaryType: v as BeneficiaryType,
                beneficiaryId: '',
                pickText: '',
                atmId: '',
                siteRef: '',
                pan: '',
              }))
            }
          />
          {f.beneficiaryType === 'Other' ? (
            <>
              <FIn
                label="Beneficiary name"
                required
                value={f.otherName}
                disabled={locked}
                onChange={(v) => set('otherName', v)}
                error={err('otherName')}
              />
              <FSel
                label="Business vertical"
                required
                value={f.otherVertical}
                options={VERTICALS}
                all="Select"
                disabled={locked}
                onChange={(v) => set('otherVertical', v as Vertical)}
                error={err('otherVertical')}
              />
            </>
          ) : (
            <>
              <Field label="Beneficiary" required error={err('pickText')}>
                <Input
                  list="ben-options"
                  placeholder={f.beneficiaryType ? 'Type ID or name and pick' : 'Select the type first'}
                  disabled={!f.beneficiaryType || locked}
                  value={f.pickText}
                  invalid={Boolean(err('pickText'))}
                  aria-label="Beneficiary"
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => pickBeneficiary(e.target.value)}
                />
              </Field>
              <datalist id="ben-options">
                {options.map((o) => (
                  <option key={o.id} value={`${o.id} · ${o.name}`} />
                ))}
              </datalist>
              <FIn
                label="Business vertical"
                value={vertical}
                onChange={() => undefined}
                disabled
                hint="Auto: from the selected site, else Franchise Model"
              />
            </>
          )}
          <FIn label="Beneficiary name (auto)" value={name} onChange={() => undefined} disabled />
          <FIn
            label="Super MF / MF / Franchisee"
            value={f.beneficiaryId ? `${h.smf} / ${h.mf} / ${h.fr}` : ''}
            onChange={() => undefined}
            disabled
            hint={h.tl ? `Mapped under Team Leader ${h.tl}` : undefined}
          />
          <Field
            label="ATM ID (optional — site-specific account)"
            error={err('atmId')}
            hint={
              site
                ? `Site ${site.siteId} · ${site.location || site.district} · ${site.siteType}`
                : 'Leave blank for a beneficiary-level account'
            }
          >
            <Input
              list="atm-options"
              placeholder="Search ATM ID"
              value={f.atmId}
              disabled={locked}
              invalid={Boolean(err('atmId'))}
              aria-label="ATM ID"
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('atmId', e.target.value.toUpperCase())}
            />
          </Field>
          <datalist id="atm-options">
            {siteOptions
              .filter((s) => s.atmId)
              .map((s) => (
                <option key={s.atmId} value={s.atmId}>
                  {s.siteId}
                </option>
              ))}
          </datalist>
          {f.atmId.trim() ? (
            <FIn label="Site ID (auto)" value={site?.siteId ?? ''} onChange={() => undefined} disabled />
          ) : (
            <Field
              label="Site ID (when the ATM ID is not issued yet)"
              error={err('siteRef')}
              hint={
                site
                  ? `${site.location || site.district} · ${site.siteType} · ATM pending (Tech live)`
                  : 'The ATM ID is entered at Tech live'
              }
            >
              <Input
                list="site-options"
                placeholder="Search Site ID"
                value={f.siteRef}
                disabled={locked}
                invalid={Boolean(err('siteRef'))}
                aria-label="Site ID"
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('siteRef', e.target.value.toUpperCase())}
              />
              <datalist id="site-options">
                {siteOptions.map((s) => (
                  <option key={s.siteId} value={s.siteId}>
                    {s.atmId || 'ATM pending'}
                  </option>
                ))}
              </datalist>
            </Field>
          )}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="2. KYC and bank account" />
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <FIn
            label="PAN"
            required
            value={f.pan}
            maxLength={10}
            disabled={panAuto}
            onChange={(v) => set('pan', v.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            error={err('pan')}
            hint={panAuto ? 'Auto-fetched from approved KYC' : `${kyc.status} — enter PAN; the checker validates KYC`}
          />
          <FSel
            label="Bank name"
            required
            value={f.bank}
            options={banks}
            all="Select"
            onChange={(v) => set('bank', v)}
            error={err('bank')}
          />
          <FIn
            label="Account holder name"
            required
            value={f.holder}
            onChange={(v) => set('holder', v)}
            error={err('holder')}
            hint="As printed on the cheque / statement"
          />
          <Field label="Account number" required error={err('accountNo')}>
            <div className="relative">
              <Input
                type={showAcc ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="off"
                maxLength={18}
                value={f.accountNo}
                invalid={Boolean(err('accountNo'))}
                aria-label="Account number"
                className="pr-9"
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('accountNo', e.target.value.replace(/\D/g, ''))}
              />
              <Button
                variant="secondary"
                size="icon-sm"
                icon="eye"
                className="absolute top-0.5 right-0.5"
                onClick={() => setShowAcc((s) => !s)}
                aria-label={showAcc ? 'Hide account number' : 'Show account number'}
                aria-pressed={showAcc}
              />
            </div>
          </Field>
          <Field
            label="Confirm account number"
            required
            error={err('confirmAccountNo')}
            hint={f.confirmAccountNo && f.confirmAccountNo === f.accountNo ? 'Matches' : 'Re-type (paste disabled)'}
          >
            <Input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={18}
              value={f.confirmAccountNo}
              invalid={Boolean(err('confirmAccountNo'))}
              aria-label="Confirm account number"
              onPaste={(e: React.ClipboardEvent) => e.preventDefault()}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('confirmAccountNo', e.target.value.replace(/\D/g, ''))}
            />
          </Field>
          <FIn
            label="IFSC code"
            required
            maxLength={11}
            value={f.ifsc}
            onChange={(v) => set('ifsc', v.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            error={err('ifsc')}
          />
          <FSel
            label="Account type"
            required
            value={f.accountType}
            options={accountTypes.map((o) => ({ value: o.value, label: o.label }))}
            all="Select"
            onChange={(v) => set('accountType', v)}
            error={err('accountType')}
          />
          <FIn
            label="Effective from"
            required
            type="date"
            value={f.effectiveFrom}
            onChange={(v) => set('effectiveFrom', v)}
            error={err('effectiveFrom')}
            hint="Payments on/after this date use this account"
          />
          <FIn
            label="Status"
            value={rec?.status ?? 'Draft (new)'}
            onChange={() => undefined}
            disabled
            hint="Draft → Pending → Active / Rejected"
          />
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="3. Supporting document" />
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
          <FSel
            label="Document type"
            required
            value={f.docType}
            options={docTypes}
            all="Select"
            onChange={(v) => set('docType', v)}
            error={err('docType')}
          />
          <FileField
            label="Upload"
            required
            value={f.doc}
            onChange={(v) => set('doc', v)}
            error={err('doc')}
            entity="PayoutBeneficiary"
            purpose="payout-beneficiary"
            accept=".pdf,.jpg,.jpeg,.png"
            maxMb={5}
          />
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
    </Frame>
  )
}
