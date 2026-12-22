// Page frame of the Financial Report sheets (current app: pages/reports/financial/Shell.tsx + Attachments.tsx).
// Title + subtitle, the report tab strip (all reports on a list page, only the current one on a record / ATM page),
// right-of-tabs controls (F.Y. / month chooser, "View-only report mode"), report heading with chip and meta lines,
// notes and the footer line.
import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { dmy, type Attachment, type Row, parseAttachment } from '@/data/reportsFinancial'
import { Badge, Button, Modal, PageHeader, Select } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { REPORTS_CRUMB } from '../shared'
import { fmtSize } from '@/lib/format'

export const FIN_TABS = [
  { slug: 'bs', label: 'BS' },
  { slug: 'axis-icd', label: 'Axis & ICD' },
  { slug: 'clf', label: 'CLF' },
  { slug: 'sd', label: 'SD' },
  { slug: 'ffm-eod', label: 'FFM EOD' },
  { slug: 'overage-deposit', label: 'Overage deposit' },
  { slug: 'dlr2', label: 'DLR2' },
  { slug: 'dlr3', label: 'DLR3' },
]

export const FOOTER = 'Reports respect your workspace permissions. Exports are recorded in the audit trail.'

/** Every Reports & MIS path opens in report mode (as in the current app), so the sheets are view-only. */
export const ViewOnly = () => <Badge tone="info">View-only report mode</Badge>

export function InfoNote({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-lg border border-brand-100 bg-brand-50/60 px-3.5 py-3 text-label">
      <Icon name="info" size={15} className="mt-px shrink-0 text-brand-600" />
      <div>
        <div className="font-semibold text-ink">{title}</div>
        <div className="mt-1 text-ink-soft">{children}</div>
      </div>
    </div>
  )
}

/** "Source reference entries" card: allowed values shown as chips. */
export function SourceEntries({ sub, groups, foot }: { sub: string; groups: { label: string; values: string[] }[]; foot?: ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-paper px-3.5 py-3.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-body font-semibold text-ink">Source reference entries</h3>
        <span className="text-caption text-muted">{sub}</span>
      </div>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        {groups.map((g) => (
          <div key={g.label}>
            <div className="mb-2 text-caption font-semibold text-ink">
              {g.label} · {g.values.length} entries
            </div>
            <div className="flex flex-wrap gap-1.5">
              {g.values.map((v) => (
                <Badge key={v}>{v}</Badge>
              ))}
            </div>
          </div>
        ))}
      </div>
      {foot ? <p className="mt-3 text-caption text-muted">{foot}</p> : null}
    </section>
  )
}

export function ChipSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <Select
      className="w-44!"
      aria-label={label}
      value={value}
      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  )
}

export function FinancialFrame({
  sub,
  only,
  tabRight,
  name,
  chip,
  meta,
  metaRight,
  banner,
  children,
  notes,
  footerLeft = FOOTER,
  footerRight,
}: {
  sub: string
  only?: string
  tabRight?: ReactNode
  name: ReactNode
  chip?: ReactNode
  meta?: ReactNode
  metaRight?: ReactNode
  banner?: ReactNode
  children: ReactNode
  notes?: ReactNode
  footerLeft?: ReactNode
  footerRight?: ReactNode
}) {
  const tabs = only ? FIN_TABS.filter((t) => t.slug === only) : FIN_TABS
  return (
    <div className="min-w-0 pb-6">
      <PageHeader title="Financial Report" breadcrumbs={[REPORTS_CRUMB, { label: 'Financial Report' }]} />
      <p className="-mt-2 mb-2 text-body text-muted">{sub}</p>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-line">
        <nav className="scrollbar-thin -mb-px flex min-w-0 gap-1 overflow-x-auto" aria-label="Financial reports">
          {tabs.map((t) => (
            <NavLink
              key={t.slug}
              to={`/reports/financial/${t.slug}`}
              end={false}
              className={({ isActive }) =>
                `shrink-0 border-b-2 px-3 py-2 text-body font-medium whitespace-nowrap transition ${isActive ? 'border-brand-600 text-brand-700' : 'border-transparent text-muted hover:text-ink'}`
              }
            >
              {t.label}
            </NavLink>
          ))}
        </nav>
        {tabRight ? <div className="flex flex-wrap items-center gap-2 pb-1.5">{tabRight}</div> : null}
      </div>
      <div className="mb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-title font-semibold text-ink">{name}</h2>
          {chip ? <Badge tone="brand">{chip}</Badge> : null}
        </div>
        {meta || metaRight ? (
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-label text-muted">
            <span>{meta}</span>
            {metaRight ? <span className="flex items-center gap-2">{metaRight}</span> : null}
          </div>
        ) : null}
      </div>
      {banner ? <div className="mb-3">{banner}</div> : null}
      {children}
      {notes ? <div className="mt-4 space-y-3">{notes}</div> : null}
      <div className="mt-4 flex flex-wrap justify-between gap-2 text-caption text-muted">
        <span>{footerLeft}</span>
        {footerRight ? <span>{footerRight}</span> : null}
      </div>
    </div>
  )
}

/** Overage deposit "Attached" cell (view mode): opens the stored file, or "Not attached". */
export function AttachLink({ row, onView }: { row: Row; onView: (a: Attachment) => void }) {
  const att = parseAttachment(row.attached)
  if (!att) return <span className="text-muted">Not attached</span>
  return (
    <button
      type="button"
      onClick={() => onView(att)}
      title={att.name}
      className="flex max-w-full items-center gap-1 text-label font-medium text-brand-700 hover:underline"
    >
      <Icon name="file" size={12} className="shrink-0" /> <span className="truncate">{att.name}</span>
    </button>
  )
}

export function AttachmentModal({ file, onClose }: { file: Attachment; onClose: () => void }) {
  return (
    <Modal
      open
      size="xl"
      title={file.name}
      description={`${file.size ? fmtSize(file.size) : 'Size unknown'}${file.uploadedAt ? ` · uploaded ${dmy(file.uploadedAt)}` : ''}${file.by ? ` by ${file.by}` : ''}`}
      onClose={onClose}
      footer={
        <>
          {file.dataUrl ? (
            <a
              href={file.dataUrl}
              download={file.name}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-paper px-3 text-body font-medium hover:bg-sunken"
            >
              <Icon name="download" size={15} /> Download
            </a>
          ) : null}
          <Button onClick={onClose}>Close</Button>
        </>
      }
    >
      {file.dataUrl?.startsWith('data:image') ? (
        <img src={file.dataUrl} alt={file.name} className="mx-auto max-h-[60vh] rounded-lg border border-line" />
      ) : file.dataUrl?.startsWith('data:application/pdf') ? (
        <object data={file.dataUrl} type="application/pdf" className="h-[60vh] w-full rounded-lg border border-line">
          <p className="p-4 text-body text-muted">PDF preview is not supported in this browser — use Download.</p>
        </object>
      ) : (
        <div className="flex items-center gap-3 rounded-lg border border-line bg-sunken px-4 py-5 text-body">
          <Icon name="fileText" size={26} className="text-brand-600" />
          <div>
            <div className="font-semibold text-ink">{file.name}</div>
            <div className="text-muted">
              {file.dataUrl
                ? 'This file type cannot be previewed — use Download.'
                : 'Stored file reference. Files larger than 300 KB and imported records keep metadata only until the document service is connected.'}
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}
