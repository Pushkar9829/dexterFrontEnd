// Consent management (DPDP parameters 1, 5, 6) + privacy notices.
// Also holds the fill-layout pieces shared by the DPDP pages (PrivacyPage, PrivacyGrid, CardTabs, FillCard, SlimNote):
// header with count badges, one filter row inside the table card, fixed table where only the rows scroll.
import { useContext, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { ChevronRight, Download, FileSignature, History, Plus, Search, Undo2, type LucideIcon } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { Pagination } from '@/components/ui/Pagination'
import { SelectField, TextAreaField, TextField } from '@/components/ui/Form'
import { toast } from '@/lib/toast'
import { downloadCsv } from '@/lib/export'
import { cn } from '@/lib/cn'
import { PageTrailContext, trailFor } from '@/lib/pageTrail'
import { maskEmail, maskMobile } from '@/lib/mask'
import {
  logPrivacy,
  privacyStore,
  shortId,
  usePrivacy,
  withdrawConsent,
  type ConsentChannel,
  type ConsentRecord,
  type LegalBasis,
  type PrivacyNotice,
} from '@/data/privacy'
import { ConfirmModal, DataGrid, FormActions, Note, PageShell, type Col, type FilterDef } from '../security/kit'
import { fmtDT, inDateRange } from '../security/util'
import { currentUserName } from '@/lib/auth'

// ── Shared fill layout for the DPDP pages ──

/** Page root: one-line header (crumbs › title, count badges, actions) and a fill body. Outside v2 it falls back to PageShell. */
export function PrivacyPage({
  back = '/governance',
  backLabel = 'Back to Governance',
  Icon,
  color,
  title,
  sub,
  meta,
  actions,
  children,
}: {
  back?: string
  backLabel?: string
  Icon: LucideIcon
  color?: string
  title: string
  sub?: string
  meta?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  const section = useContext(PageTrailContext)
  const { pathname } = useLocation()
  if (!section)
    return (
      <PageShell back={back} backLabel={backLabel} Icon={Icon} color={color} title={title} sub={sub} actions={actions}>
        {meta && <div className="flex flex-wrap items-center gap-1.5">{meta}</div>}
        {children}
      </PageShell>
    )
  const crumbs = trailFor(section, [{ label: backLabel.replace(/^Back to /, ''), to: back }], title, pathname)
  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col gap-3">
      <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex max-w-full min-w-0 items-center gap-1.5">
          {crumbs.map((c) => (
            <span key={c.to} className="flex shrink-0 items-center gap-1.5 text-[13px] text-muted">
              <Link to={c.to} className="hover:text-brand-700">
                {c.label}
              </Link>
              <ChevronRight size={12} className="text-subtle" />
            </span>
          ))}
          <h1 className="max-w-full min-w-0 truncate text-lg font-semibold tracking-tight text-ink">{title}</h1>
        </div>
        {meta && <div className="flex flex-wrap items-center gap-1.5">{meta}</div>}
        {actions && <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {sub && (
        <p className="-mt-1.5 shrink-0 truncate text-[12.5px] text-muted" title={sub}>
          {sub}
        </p>
      )}
      {children}
    </div>
  )
}

/** One-line banner (full text in the tooltip). */
export function SlimNote({ text, tone = 'blue' }: { text: string; tone?: 'blue' | 'amber' | 'red' }) {
  const c =
    tone === 'amber'
      ? 'border-amber-200 bg-amber-50 text-amber-800'
      : tone === 'red'
        ? 'border-red-200 bg-red-50 text-red-800'
        : 'border-blue-200 bg-blue-50 text-blue-800'
  return (
    <div className={cn('shrink-0 truncate rounded-lg border px-3 py-1.5 text-[12px]', c)} title={text}>
      {text}
    </div>
  )
}

/** The table card: fills the page height; header rows inside it are shrink-0. */
export function FillCard({ children }: { children: ReactNode }) {
  return <div className="flex min-h-72 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-white shadow-xs">{children}</div>
}

/** Section tabs at the top of the table card. */
export function CardTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { value: T; label: string; count?: number }[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div role="tablist" className="flex shrink-0 items-center gap-1 overflow-x-auto overflow-y-hidden border-b border-line px-3">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          type="button"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            'h-10 shrink-0 border-b-2 px-3 text-[13px] whitespace-nowrap transition-colors',
            value === t.value ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted hover:text-ink',
          )}
        >
          {t.label}
          {t.count != null && (
            <span className="ml-1.5 rounded-full bg-surface px-1.5 py-px text-[11px] font-medium text-muted">{t.count}</span>
          )}
        </button>
      ))}
    </div>
  )
}

/** A column; `truncate` = max width in px, the cell truncates with the full value as tooltip. */
export type GCol<T> = Col<T> & { truncate?: number }

const PAGE_SIZES = [10, 25, 50, 100]
/** Rows per page in the URL (?limit=), same as the v2 list pages. */
function usePageSizeParam(fallback: number): [number, (n: number) => void] {
  const [params, setParams] = useSearchParams()
  const asked = Number(params.get('limit'))
  const limit = PAGE_SIZES.includes(asked) ? asked : fallback
  const set = (n: number) =>
    setParams(
      (prev) => {
        const q = new URLSearchParams(prev)
        if (n === fallback) q.delete('limit')
        else q.set('limit', String(n))
        return q
      },
      { replace: true },
    )
  return [limit, set]
}

const ctl = 'h-9 rounded-lg border border-line bg-white px-2.5 text-[12.5px] font-medium text-ink outline-none focus:border-[#0066FF]'

/** Search + filters + dates + Download on one line, sticky-header table (only rows scroll), pagination. */
export function PrivacyGrid<T>({
  rows,
  cols,
  rowKey,
  filters = [],
  date,
  fileName,
  searchPlaceholder = 'Search…',
  actions,
  actionsLabel = 'Action',
  empty = 'No records match the current search / filters.',
  head,
  minWidth = 900,
}: {
  rows: T[]
  cols: GCol<T>[]
  rowKey: (r: T) => string
  filters?: FilterDef<T>[]
  date?: (r: T) => string | undefined
  fileName: string
  searchPlaceholder?: string
  actions?: (r: T) => ReactNode
  actionsLabel?: string
  empty?: string
  head?: ReactNode
  minWidth?: number
}) {
  const [q, setQ] = useState('')
  const [fv, setFv] = useState<Record<string, string>>({})
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = usePageSizeParam(25)

  const options = useMemo(
    () => Object.fromEntries(filters.map((f) => [f.key, f.options ?? [...new Set(rows.map(f.get).filter(Boolean))].sort()])),
    [filters, rows],
  )
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    return rows.filter((r) => {
      if (s && !cols.some((c) => c.value(r).toLowerCase().includes(s))) return false
      for (const f of filters) if (fv[f.key] && f.get(r) !== fv[f.key]) return false
      if (date && !inDateRange(date(r), from, to)) return false
      return true
    })
  }, [rows, cols, filters, fv, q, date, from, to])
  // A filter that shrinks the list never leaves the table on an empty page.
  const pageNo = Math.min(page, Math.max(1, Math.ceil(filtered.length / limit)))
  const visible = filtered.slice((pageNo - 1) * limit, pageNo * limit)
  const active = q || from || to || Object.values(fv).some(Boolean)
  const reset = () => {
    setQ('')
    setFv({})
    setFrom('')
    setTo('')
    setPage(1)
  }
  const download = () => {
    downloadCsv(
      fileName,
      cols.map((c) => c.label),
      filtered.map((r) => cols.map((c) => c.value(r))),
    )
    toast(`Downloaded ${filtered.length} record${filtered.length === 1 ? '' : 's'}`)
  }

  return (
    <FillCard>
      {head}
      <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2">
        <div className="relative min-w-44 flex-[1.8]">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input
            type="search"
            aria-label="Search"
            placeholder={searchPlaceholder}
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setPage(1)
            }}
            className="h-9 w-full rounded-lg border border-line bg-surface pr-3 pl-9 text-[13px] outline-none transition-colors focus:border-[#0066FF] focus:bg-white"
          />
        </div>
        {filters.map((f) => (
          <select
            key={f.key}
            aria-label={f.label}
            title={f.label}
            value={fv[f.key] ?? ''}
            onChange={(e) => {
              setFv((p) => ({ ...p, [f.key]: e.target.value }))
              setPage(1)
            }}
            className={cn(ctl, 'min-w-[6.5rem] flex-1')}
          >
            <option value="">All {/^[A-Z][a-z]/.test(f.label) ? f.label[0].toLowerCase() + f.label.slice(1) : f.label}</option>
            {options[f.key].map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        ))}
        {date && (
          <>
            <input
              type="date"
              aria-label="From date"
              title="From date"
              value={from}
              onChange={(e) => (setFrom(e.target.value), setPage(1))}
              className={cn(ctl, 'w-[8.5rem] shrink-0')}
            />
            <input
              type="date"
              aria-label="To date"
              title="To date"
              value={to}
              onChange={(e) => (setTo(e.target.value), setPage(1))}
              className={cn(ctl, 'w-[8.5rem] shrink-0')}
            />
          </>
        )}
        {active && (
          <button
            type="button"
            onClick={reset}
            className="shrink-0 px-1 text-[12px] font-medium whitespace-nowrap text-primary hover:underline"
          >
            Reset
          </button>
        )}
        <Button variant="secondary" size="sm" icon={<Download size={13} />} onClick={download} className="h-9 shrink-0">
          Download
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-separate border-spacing-0 text-left text-[12.5px]" style={{ minWidth }}>
          <thead>
            <tr>
              {cols.map((c) => (
                <th
                  key={c.key}
                  className="sticky top-0 z-10 border-b border-line bg-surface px-3 py-2.5 text-[11px] font-semibold tracking-wider whitespace-nowrap text-muted uppercase"
                >
                  {c.label}
                </th>
              ))}
              {actions && (
                <th className="sticky top-0 z-10 border-b border-line bg-surface px-3 py-2.5 text-right text-[11px] font-semibold tracking-wider whitespace-nowrap text-muted uppercase">
                  {actionsLabel}
                </th>
              )}
            </tr>
          </thead>
          <tbody className="[&>tr:not(:last-child)>td]:border-b [&>tr>td]:border-line/70">
            {visible.map((r) => (
              <tr key={rowKey(r)} className="transition-colors hover:bg-surface/50">
                {cols.map((c) => (
                  <td key={c.key} className={cn('px-3 py-2.5', c.className)}>
                    {c.render ? (
                      c.render(r)
                    ) : c.truncate ? (
                      <span className="block truncate" style={{ maxWidth: c.truncate }} title={c.value(r)}>
                        {c.value(r) || '—'}
                      </span>
                    ) : (
                      c.value(r) || '—'
                    )}
                  </td>
                ))}
                {actions && (
                  <td className="px-3 py-2.5 text-right">
                    <div className="flex flex-nowrap justify-end gap-1.5 whitespace-nowrap">{actions(r)}</div>
                  </td>
                )}
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={cols.length + (actions ? 1 : 0)} className="py-10 text-center text-muted">
                  {empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {filtered.length > 0 && (
        <div className="shrink-0 border-t border-line">
          <Pagination
            page={pageNo}
            pageSize={limit}
            total={filtered.length}
            onPage={setPage}
            onPageSize={(n) => (setLimit(n), setPage(1))}
          />
        </div>
      )}
    </FillCard>
  )
}

/** Truncating text with the full value as tooltip (for custom cell renders). */
export const Trunc = ({ text, w, className }: { text: string; w: number; className?: string }) => (
  <span className={cn('block truncate', className)} style={{ maxWidth: w }} title={text}>
    {text}
  </span>
)

type Tab = 'records' | 'history' | 'notices'
const BASES: LegalBasis[] = [
  'Consent',
  'Legitimate use — employment',
  'Legitimate use — legal obligation',
  'Legitimate use — voluntarily provided',
]
const CHANNELS: ConsentChannel[] = ['Mobile App', 'Web Portal', 'Paper form', 'Email']
const maskContact = (v: string) => (v.includes('@') ? maskEmail(v) : maskMobile(v))

function RecordConsent({ onClose }: { onClose: () => void }) {
  const p = usePrivacy()
  const published = p.notices.find((n) => n.status === 'Published')
  const [f, setF] = useState({ principal: '', principalRef: '', contact: '', principalType: '', purpose: '', legalBasis: '', channel: '' })
  const [err, setErr] = useState<Record<string, string>>({})
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }))
  const submit = () => {
    const e: Record<string, string> = {}
    ;(['principal', 'principalRef', 'contact', 'principalType', 'purpose', 'legalBasis', 'channel'] as const).forEach((k) => {
      if (!f[k].trim()) e[k] = 'Required.'
    })
    if (!published) e.notice = 'Publish a privacy notice first — consent must be linked to a notice.'
    setErr(e)
    if (Object.keys(e).length || !published) return
    const at = new Date().toISOString()
    const by = currentUserName()
    const id = shortId('CNS')
    const c: ConsentRecord = {
      id,
      principal: f.principal.trim(),
      principalRef: f.principalRef.trim(),
      contact: f.contact.trim(),
      principalType: f.principalType as ConsentRecord['principalType'],
      purpose: f.purpose.trim(),
      legalBasis: f.legalBasis as LegalBasis,
      givenOn: at,
      channel: f.channel as ConsentChannel,
      noticeVersion: published.version,
      status: 'Active',
    }
    privacyStore.set((s) => ({
      ...s,
      consents: [c, ...s.consents],
      consentEvents: [
        {
          id: shortId('CEV'),
          consentId: id,
          principal: c.principal,
          principalRef: c.principalRef,
          at,
          action: 'Given',
          purpose: c.purpose,
          channel: c.channel,
          by,
        },
        ...s.consentEvents,
      ],
    }))
    logPrivacy(by, 'Consent recorded', id, `${c.principal} — ${c.purpose} (${c.legalBasis}, notice ${c.noticeVersion})`)
    toast(`Consent ${id} recorded.`)
    onClose()
  }
  return (
    <Modal
      title="Record consent / legal basis"
      sub="Record the consent or other lawful basis before collecting personal data."
      onClose={onClose}
      width={680}
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Data principal"
            required
            value={f.principal}
            onChange={(e) => set('principal', e.target.value)}
            error={err.principal}
          />
          <TextField
            label="Reference (account / application ID)"
            required
            value={f.principalRef}
            onChange={(e) => set('principalRef', e.target.value)}
            error={err.principalRef}
          />
          <TextField
            label="Email or mobile"
            required
            value={f.contact}
            onChange={(e) => set('contact', e.target.value)}
            error={err.contact}
          />
          <SelectField
            label="Principal type"
            required
            options={['Employee', 'Franchisee', 'Applicant', 'Customer']}
            value={f.principalType}
            onChange={(e) => set('principalType', e.target.value)}
            error={err.principalType}
          />
          <TextField
            label="Purpose"
            required
            className="sm:col-span-2"
            value={f.purpose}
            onChange={(e) => set('purpose', e.target.value)}
            error={err.purpose}
            placeholder="Specific purpose, e.g. Franchise onboarding & KYC verification"
          />
          <SelectField
            label="Legal basis"
            required
            options={BASES}
            value={f.legalBasis}
            onChange={(e) => set('legalBasis', e.target.value)}
            error={err.legalBasis}
          />
          <SelectField
            label="Channel"
            required
            options={CHANNELS}
            value={f.channel}
            onChange={(e) => set('channel', e.target.value)}
            error={err.channel}
          />
        </div>
        {published ? (
          <Note>Linked to the published privacy notice {published.version}.</Note>
        ) : (
          <Note tone="red">{err.notice ?? 'No published privacy notice.'}</Note>
        )}
        <FormActions onBack={onClose} onSubmit={submit} submitLabel="Record consent" />
      </div>
    </Modal>
  )
}

function NoticeForm({ onClose }: { onClose: () => void }) {
  const p = usePrivacy()
  const [f, setF] = useState({ version: '', title: 'Privacy Notice — Franchise & Employees', language: 'English + Hindi', summary: '' })
  const [err, setErr] = useState<Record<string, string>>({})
  const save = (publish: boolean) => {
    const e: Record<string, string> = {}
    if (!/^v\d+(\.\d+)?$/.test(f.version.trim())) e.version = 'Use a version like v1.4.'
    else if (p.notices.some((n) => n.version === f.version.trim())) e.version = 'This version already exists.'
    if (!f.title.trim()) e.title = 'Required.'
    if (!f.language.trim()) e.language = 'Required.'
    if (f.summary.trim().length < 10) e.summary = 'Summarise what the notice covers / what changed.'
    setErr(e)
    if (Object.keys(e).length) return
    const at = new Date().toISOString()
    const by = currentUserName()
    const n: PrivacyNotice = {
      id: shortId('NTC'),
      version: f.version.trim(),
      title: f.title.trim(),
      language: f.language.trim(),
      summary: f.summary.trim(),
      status: publish ? 'Published' : 'Draft',
      publishedOn: publish ? at : undefined,
      updatedBy: by,
    }
    privacyStore.set((s) => ({
      ...s,
      notices: [n, ...s.notices.map((x) => (publish && x.status === 'Published' ? { ...x, status: 'Superseded' as const } : x))],
    }))
    logPrivacy(by, publish ? 'Privacy notice published' : 'Privacy notice draft saved', n.version, n.summary)
    toast(publish ? `Notice ${n.version} published.` : `Draft ${n.version} saved.`, publish ? 'success' : 'info')
    onClose()
  }
  return (
    <Modal title="New privacy notice version" onClose={onClose} width={640}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField
            label="Version"
            required
            value={f.version}
            onChange={(e) => setF({ ...f, version: e.target.value })}
            error={err.version}
            placeholder="v1.4"
          />
          <TextField
            label="Title"
            required
            className="sm:col-span-2"
            value={f.title}
            onChange={(e) => setF({ ...f, title: e.target.value })}
            error={err.title}
          />
          <TextField
            label="Language(s)"
            required
            value={f.language}
            onChange={(e) => setF({ ...f, language: e.target.value })}
            error={err.language}
          />
          <TextAreaField
            label="Summary / changes"
            required
            className="sm:col-span-3"
            value={f.summary}
            onChange={(e) => setF({ ...f, summary: e.target.value })}
            error={err.summary}
          />
        </div>
        <FormActions onBack={onClose} onDraft={() => save(false)} onSubmit={() => save(true)} submitLabel="Publish" />
      </div>
    </Modal>
  )
}

export default function Consent() {
  const p = usePrivacy()
  const [params] = useSearchParams()
  const [tab, setTab] = useState<Tab>(params.get('tab') === 'notices' ? 'notices' : params.get('tab') === 'history' ? 'history' : 'records')
  const [adding, setAdding] = useState(false)
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [withdraw, setWithdraw] = useState<ConsentRecord | null>(null)
  const [person, setPerson] = useState<{ ref: string; name: string } | null>(null)
  const [publishId, setPublishId] = useState<PrivacyNotice | null>(null)

  const cols: GCol<ConsentRecord>[] = [
    { key: 'id', label: 'Consent ID', value: (c) => c.id, className: 'font-mono text-[11px] whitespace-nowrap text-muted' },
    {
      key: 'who',
      label: 'Data principal',
      value: (c) => `${c.principal} ${c.principalRef}`,
      render: (c) => (
        <>
          <Trunc text={c.principal} w={150} className="font-medium text-ink" />
          <Trunc text={`${c.principalRef} · ${c.principalType} · ${maskContact(c.contact)}`} w={150} className="text-[10.5px] text-muted" />
        </>
      ),
    },
    { key: 'purpose', label: 'Purpose', value: (c) => c.purpose, truncate: 160 },
    { key: 'basis', label: 'Legal basis', value: (c) => c.legalBasis, truncate: 130, className: 'text-[11.5px] text-muted' },
    { key: 'given', label: 'Given on', value: (c) => fmtDT(c.givenOn), className: 'whitespace-nowrap text-muted' },
    {
      key: 'ch',
      label: 'Channel',
      value: (c) => `${c.channel} · notice ${c.noticeVersion}`,
      className: 'whitespace-nowrap',
      render: (c) => (
        <>
          {c.channel}
          <span className="block text-[10.5px] text-muted">Notice {c.noticeVersion}</span>
        </>
      ),
    },
    {
      key: 'st',
      label: 'Status',
      value: (c) => c.status,
      className: 'whitespace-nowrap',
      render: (c) => (
        <>
          <Badge tone={c.status === 'Active' ? 'green' : c.status === 'Withdrawn' ? 'red' : 'gray'}>{c.status}</Badge>
          {c.withdrawnOn && <span className="mt-0.5 block text-[10.5px] text-muted">{fmtDT(c.withdrawnOn)}</span>}
        </>
      ),
    },
  ]
  const tabs = (
    <CardTabs
      tabs={[
        { value: 'records', label: 'Consent records', count: p.consents.length },
        { value: 'history', label: 'Consent history', count: p.consentEvents.length },
        { value: 'notices', label: 'Privacy notices', count: p.notices.length },
      ]}
      value={tab}
      onChange={setTab}
    />
  )
  const notice = p.notices.find((n) => n.status === 'Published')

  return (
    <PrivacyPage
      back="/governance/privacy"
      backLabel="Back to DPDP compliance"
      Icon={FileSignature}
      color="text-emerald-600 bg-emerald-50 border-emerald-200"
      title="Consent & notices"
      sub="Consent or other lawful basis before collecting personal data, easy withdrawal and full consent history."
      meta={
        <>
          <Badge tone="green">{p.consents.filter((c) => c.status === 'Active').length} active</Badge>
          <Badge tone="red">{p.consents.filter((c) => c.status === 'Withdrawn').length} withdrawn</Badge>
          <Badge tone="blue">{new Set(p.consents.map((c) => c.principalRef)).size} principals</Badge>
          <Badge tone="purple">Notice {notice?.version ?? '—'}</Badge>
        </>
      }
      actions={
        tab === 'notices' ? (
          <Button icon={<Plus size={15} />} onClick={() => setNoticeOpen(true)}>
            New notice version
          </Button>
        ) : (
          <Button icon={<Plus size={15} />} onClick={() => setAdding(true)}>
            Record consent
          </Button>
        )
      }
    >
      {tab === 'records' && (
        <PrivacyGrid
          key="records"
          head={tabs}
          rows={p.consents}
          cols={cols}
          rowKey={(c) => c.id}
          fileName="consent-records"
          searchPlaceholder="Search principal, purpose, reference…"
          filters={[
            { key: 'st', label: 'Statuses', get: (c) => c.status, options: ['Active', 'Withdrawn', 'Expired'] },
            { key: 'basis', label: 'Legal bases', get: (c) => c.legalBasis, options: BASES },
            {
              key: 'type',
              label: 'Principal types',
              get: (c) => c.principalType,
              options: ['Employee', 'Franchisee', 'Applicant', 'Customer'],
            },
            { key: 'ch', label: 'Channels', get: (c) => c.channel, options: CHANNELS },
          ]}
          date={(c) => c.givenOn}
          minWidth={1100}
          actions={(c) => (
            <>
              <Button
                size="sm"
                variant="secondary"
                icon={<History size={13} />}
                onClick={() => setPerson({ ref: c.principalRef, name: c.principal })}
              >
                History
              </Button>
              {c.status === 'Active' && c.legalBasis === 'Consent' && (
                <Button size="sm" variant="danger" icon={<Undo2 size={13} />} onClick={() => setWithdraw(c)}>
                  Withdraw
                </Button>
              )}
            </>
          )}
        />
      )}
      {tab === 'history' && (
        <PrivacyGrid
          key="history"
          head={tabs}
          rows={p.consentEvents}
          rowKey={(e) => e.id}
          fileName="consent-history"
          searchPlaceholder="Search principal, purpose…"
          filters={[
            { key: 'a', label: 'Actions', get: (e) => e.action, options: ['Given', 'Withdrawn', 'Renewed'] },
            { key: 'who', label: 'Principals', get: (e) => e.principal },
          ]}
          date={(e) => e.at}
          cols={[
            { key: 'at', label: 'Date & time', value: (e) => fmtDT(e.at), className: 'whitespace-nowrap text-muted' },
            { key: 'who', label: 'Data principal', value: (e) => `${e.principal} (${e.principalRef})`, truncate: 240 },
            {
              key: 'a',
              label: 'Action',
              value: (e) => e.action,
              className: 'whitespace-nowrap',
              render: (e) => <Badge tone={e.action === 'Withdrawn' ? 'red' : 'green'}>{e.action}</Badge>,
            },
            { key: 'p', label: 'Purpose', value: (e) => e.purpose, truncate: 260 },
            { key: 'ch', label: 'Channel', value: (e) => e.channel, className: 'whitespace-nowrap' },
            {
              key: 'by',
              label: 'Recorded by',
              value: (e) => `${e.by}${e.note ? ` — ${e.note}` : ''}`,
              truncate: 240,
              className: 'text-muted',
            },
          ]}
        />
      )}
      {tab === 'notices' && (
        <PrivacyGrid
          key="notices"
          head={tabs}
          rows={p.notices}
          rowKey={(n) => n.id}
          fileName="privacy-notices"
          searchPlaceholder="Search version, title, summary…"
          filters={[{ key: 'st', label: 'Statuses', get: (n) => n.status, options: ['Draft', 'Published', 'Superseded'] }]}
          cols={[
            { key: 'v', label: 'Version', value: (n) => n.version, className: 'font-mono font-semibold whitespace-nowrap' },
            { key: 't', label: 'Title', value: (n) => n.title, truncate: 260 },
            { key: 'l', label: 'Language', value: (n) => n.language, className: 'whitespace-nowrap' },
            { key: 's', label: 'Summary', value: (n) => n.summary, truncate: 320, className: 'text-muted' },
            { key: 'pub', label: 'Published', value: (n) => fmtDT(n.publishedOn), className: 'whitespace-nowrap text-muted' },
            {
              key: 'st',
              label: 'Status',
              value: (n) => n.status,
              className: 'whitespace-nowrap',
              render: (n) => <Badge tone={n.status === 'Published' ? 'green' : n.status === 'Draft' ? 'amber' : 'gray'}>{n.status}</Badge>,
            },
          ]}
          actions={(n) =>
            n.status === 'Draft' ? (
              <Button size="sm" onClick={() => setPublishId(n)}>
                Publish
              </Button>
            ) : (
              <span className="text-[11px] text-muted">—</span>
            )
          }
        />
      )}

      {adding && <RecordConsent onClose={() => setAdding(false)} />}
      {noticeOpen && <NoticeForm onClose={() => setNoticeOpen(false)} />}
      {withdraw && (
        <ConfirmModal
          title={`Withdraw consent ${withdraw.id}?`}
          sub={`${withdraw.principal} — ${withdraw.purpose}. Processing based on this consent stops; earlier processing stays lawful.`}
          confirmLabel="Withdraw consent"
          danger
          reasonLabel="How was the withdrawal received?"
          onConfirm={(note) => {
            const ok = withdrawConsent(withdraw.id, currentUserName(), 'Web Portal', note)
            toast(ok ? 'Consent withdrawn.' : 'Consent is no longer active.', ok ? 'success' : 'info')
            setWithdraw(null)
          }}
          onClose={() => setWithdraw(null)}
        />
      )}
      {publishId && (
        <ConfirmModal
          title={`Publish notice ${publishId.version}?`}
          sub="The currently published notice becomes Superseded. New consents link to this version."
          confirmLabel="Publish"
          onConfirm={() => {
            const at = new Date().toISOString()
            const by = currentUserName()
            privacyStore.set((s) => ({
              ...s,
              notices: s.notices.map((x) =>
                x.id === publishId.id
                  ? { ...x, status: 'Published', publishedOn: at, updatedBy: by }
                  : x.status === 'Published'
                    ? { ...x, status: 'Superseded' }
                    : x,
              ),
            }))
            logPrivacy(by, 'Privacy notice published', publishId.version)
            toast(`Notice ${publishId.version} published.`)
            setPublishId(null)
          }}
          onClose={() => setPublishId(null)}
        />
      )}
      {person && (
        <Modal title={`Consent history — ${person.name}`} sub={person.ref} onClose={() => setPerson(null)} width={820}>
          <DataGrid
            rows={p.consentEvents.filter((e) => e.principalRef === person.ref)}
            rowKey={(e) => e.id}
            fileName={`consent-history-${person.ref}`}
            pageSize={8}
            filters={[{ key: 'a', label: 'Actions', get: (e) => e.action, options: ['Given', 'Withdrawn', 'Renewed'] }]}
            cols={[
              { key: 'at', label: 'When', value: (e) => fmtDT(e.at), className: 'whitespace-nowrap text-muted' },
              {
                key: 'a',
                label: 'Action',
                value: (e) => e.action,
                render: (e) => <Badge tone={e.action === 'Withdrawn' ? 'red' : 'green'}>{e.action}</Badge>,
              },
              { key: 'p', label: 'Purpose', value: (e) => e.purpose },
              { key: 'ch', label: 'Channel', value: (e) => e.channel },
              { key: 'by', label: 'By', value: (e) => e.by },
            ]}
          />
        </Modal>
      )}
    </PrivacyPage>
  )
}
