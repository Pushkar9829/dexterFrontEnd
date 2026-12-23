// client 14.12.2026: the TDS letters table, shared by the operations list and the MIS & Reports (view-only) report:
// SN | Month | ATM ID | Franchise Name & Location | Mobile No. | State | CL Date | Status | TDS Letter | Action Taken | Remark.
// No Site ID. Only the current letter of each ATM + month shows (older, superseded versions are left out) and the
// ones under rectification (withdrawn, waiting for a corrected upload). "TDS Letter" is a view-only link.
import { useMemo, type ReactNode } from 'react'
import { downloadCsv } from '@/lib/export'
import { openTdsAsync, type TdsDoc } from '@/data/tdsLetters'
import { periodLabel } from '@/data/wlaStatements'
import { Badge, Button } from '@/ds/ui'
import { day, siteInfo } from '../shared'
import { newestFirst, useViewFile } from '../viewFile'
import { fyOf, quarterOf } from './period'

export type TdsRow = { key: string; d: TdsDoc; month: string; status: 'Uploaded' | 'Rectification'; action: string }
export const TDS_ROW_STATUSES = ['Uploaded', 'Rectification'] as const

/** Letters of `month` (older quarterly letters without a month: that month's FY + quarter). */
export const inMonth = (d: TdsDoc, month: string) => (d.month ? d.month === month : d.fy === fyOf(month) && d.period === quarterOf(month))

/** The current letter per ATM (franchise when no ATM) for the month: the newest version; shown when Active or Withdrawn. */
export function useTdsRows(docs: TdsDoc[], month: string): TdsRow[] {
  return useMemo(() => {
    const latest = new Map<string, TdsDoc>()
    for (const d of docs.filter((x) => inMonth(x, month)).sort(newestFirst)) {
      const k = d.atmId ? `a:${d.atmId}` : `f:${d.frId}`
      if (!latest.has(k)) latest.set(k, d)
    }
    return [...latest.entries()]
      .filter(([, d]) => d.status === 'Active' || d.status === 'Withdrawn')
      .map(([key, d]) => ({
        key,
        d,
        month: d.month ?? month,
        status: d.status === 'Active' ? ('Uploaded' as const) : ('Rectification' as const),
        action: d.actionTaken ?? (d.status === 'Withdrawn' ? 'Re-upload' : d.reviewedAt ? 'Verified' : 'Review'),
      }))
      .sort((a, b) => (a.d.atmId ?? '').localeCompare(b.d.atmId ?? ''))
  }, [docs, month])
}

/** Column definitions; `actions` adds the operations buttons (review / replace / withdraw) under Action Taken. */
// client 15.12.2026: actions are performed by clicking the ATM ID (`onAtm`), not by buttons in the row
export function useTdsColumns({
  rows,
  contacts,
  actions,
  onAtm,
}: {
  rows: TdsRow[]
  contacts: Map<string, string>
  actions?: (r: TdsRow) => ReactNode
  onAtm?: (r: TdsRow) => void
}) {
  const viewFile = useViewFile()
  return [
    {
      key: 'sn',
      header: 'SN',
      align: 'center',
      cell: (r: TdsRow) => <span className="tabular-nums text-muted">{rows.indexOf(r) + 1}</span>,
    },
    { key: 'month', header: 'Month', cell: (r: TdsRow) => <span className="whitespace-nowrap">{periodLabel(r.month)}</span> },
    {
      key: 'atm',
      header: 'ATM ID',
      cell: (r: TdsRow) =>
        onAtm ? (
          <button
            type="button"
            title="Open to review, replace or withdraw"
            onClick={(e) => (e.stopPropagation(), onAtm(r))}
            className="whitespace-nowrap font-semibold text-brand-700 underline-offset-2 hover:underline"
          >
            {r.d.atmId || '—'}
          </button>
        ) : (
          <span className="whitespace-nowrap font-medium text-ink">{r.d.atmId || '—'}</span>
        ),
    },
    {
      key: 'fr',
      header: 'Franchise Name & Location',
      cell: (r: TdsRow) => (
        <span className="block max-w-[16rem]">
          <span className="block truncate text-ink" title={r.d.franchiseName}>
            {r.d.franchiseName || '—'}
          </span>
          <span className="block truncate text-caption text-muted">{siteInfo(r.d.atmId).location || '—'}</span>
        </span>
      ),
    },
    {
      key: 'mob',
      header: 'Mobile No.',
      cell: (r: TdsRow) => <span className="whitespace-nowrap tabular-nums">{siteInfo(r.d.atmId, contacts).contact || '—'}</span>,
    },
    { key: 'state', header: 'State', cell: (r: TdsRow) => <span className="whitespace-nowrap">{siteInfo(r.d.atmId).state || '—'}</span> },
    { key: 'cl', header: 'CL Date', cell: (r: TdsRow) => <span className="whitespace-nowrap">{r.d.clDate ? day(r.d.clDate) : '—'}</span> },
    {
      key: 'st',
      header: 'Status',
      cell: (r: TdsRow) => (
        <Badge
          tone={r.status === 'Uploaded' ? 'success' : 'warning'}
          title={r.status === 'Rectification' ? r.d.withdrawnReason : undefined}
        >
          {r.status}
        </Badge>
      ),
    },
    {
      key: 'letter',
      header: 'TDS Letter',
      cell: (r: TdsRow) => (
        <Button
          size="sm"
          variant="brand-outline"
          icon="eye"
          title={`${r.d.file.name} (view only)`}
          onClick={() => viewFile({ fileId: r.d.fileId, name: r.d.file.name }, () => openTdsAsync(r.d.id, 'View'))}
        >
          View
        </Button>
      ),
    },
    {
      key: 'at',
      header: 'Action Taken',
      cell: (r: TdsRow) => (
        <span className="flex flex-wrap items-center gap-1 whitespace-nowrap">
          <span className={`font-medium ${r.action === 'Verified' ? 'text-success-700' : 'text-warning-700'}`}>{r.action}</span>
          {actions ? actions(r) : null}
        </span>
      ),
    },
    {
      key: 'rmk',
      header: 'Remark',
      cell: (r: TdsRow) => (
        <span className="block max-w-[14rem] truncate text-xs" title={r.d.remarks ?? r.d.withdrawnReason}>
          {r.d.remarks || r.d.withdrawnReason || '—'}
        </span>
      ),
    },
  ]
}

/** The same columns as a CSV (opens in Excel); the letter column carries the file name. */
export function exportTdsTable(rows: TdsRow[], contacts: Map<string, string>, name = 'tds-letters') {
  downloadCsv(
    name,
    [
      'SN',
      'Month',
      'ATM ID',
      'Franchise Name',
      'Location',
      'Mobile No.',
      'State',
      'CL Date',
      'Status',
      'TDS Letter',
      'Action Taken',
      'Remark',
    ],
    rows.map((r, i) => [
      String(i + 1),
      periodLabel(r.month),
      r.d.atmId ?? '',
      r.d.franchiseName,
      siteInfo(r.d.atmId).location,
      siteInfo(r.d.atmId, contacts).contact,
      siteInfo(r.d.atmId).state,
      r.d.clDate ?? '',
      r.status,
      r.d.file.name,
      r.action,
      r.d.remarks || r.d.withdrawnReason || '',
    ]),
  )
}
