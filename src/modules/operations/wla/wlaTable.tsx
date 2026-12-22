// client 14.12.2026: the WLA statement table, shared by the operations list and the MIS & Reports (view-only) report:
// S.N. | Month | ATM ID | Franchise Name & Location | Mobile Number | State | Statement | Action Taken | Remark.
// "Statement" is a view-only link to the stored file (no download button).
import type { ReactNode } from 'react'
import { downloadCsv } from '@/lib/export'
import { actorName } from '@/data/workflow'
import { logWlaAccessAsync, periodLabel, type WlaStatement } from '@/data/wlaStatements'
import { StatusBadge } from '@/ds/StatusBadge'
import { Button } from '@/ds/ui'
import { siteInfo } from '../shared'
import { useViewFile } from '../viewFile'

// Here Processed is the last step, and Returned waits for the franchise to send it again.
export const WLA_TONE: Record<string, string> = { Processed: 'success', Returned: 'warning' }
export const WlaStatus = ({ status }: { status: string }) => <StatusBadge value={status} map={WLA_TONE} />

const loc = (x: WlaStatement) => siteInfo(x.atmId || x.siteId)
/** Recorded "Action Taken", else the verification outcome (status) of the statement. */
const actionText = (x: WlaStatement) => x.actionTaken || x.status

/** Column definitions; `actions` adds the operations buttons (review / process / replace …) under Action Taken. */
// client 15.12.2026: actions are performed by clicking the ATM ID (`onAtm`), not by buttons in the row
export function useWlaColumns({
  rows,
  contacts,
  actions,
  onAtm,
}: {
  rows: WlaStatement[]
  contacts: Map<string, string>
  actions?: (x: WlaStatement) => ReactNode
  onAtm?: (x: WlaStatement) => void
}) {
  const viewFile = useViewFile()
  const view = (x: WlaStatement) => viewFile({ fileId: x.fileId, name: x.file.name }, () => logWlaAccessAsync(x.id, actorName(), 'View'))
  return [
    {
      key: 'sn',
      header: 'S.N.',
      align: 'center',
      cell: (x: WlaStatement) => <span className="tabular-nums text-muted">{rows.indexOf(x) + 1}</span>,
    },
    { key: 'period', header: 'Month', cell: (x: WlaStatement) => <span className="whitespace-nowrap">{periodLabel(x.period)}</span> },
    {
      key: 'atm',
      header: 'ATM ID',
      cell: (x: WlaStatement) =>
        onAtm ? (
          <button
            type="button"
            title="Open to review, process, withdraw or replace"
            onClick={(e) => (e.stopPropagation(), onAtm(x))}
            className="whitespace-nowrap font-semibold text-brand-700 underline-offset-2 hover:underline"
          >
            {x.atmId || '—'}
          </button>
        ) : (
          <span className="whitespace-nowrap font-medium text-ink">{x.atmId || '—'}</span>
        ),
    },
    {
      key: 'fr',
      header: 'Franchise Name & Location',
      cell: (x: WlaStatement) => (
        <span className="block max-w-[16rem]">
          <span className="block truncate text-ink" title={x.franchiseName}>
            {x.franchiseName || '—'}
          </span>
          <span className="block truncate text-caption text-muted" title={loc(x).location}>
            {loc(x).location || '—'}
          </span>
        </span>
      ),
    },
    {
      key: 'mob',
      header: 'Mobile Number',
      cell: (x: WlaStatement) => (
        <span className="whitespace-nowrap tabular-nums">{siteInfo(x.atmId || x.siteId, contacts).contact || '—'}</span>
      ),
    },
    { key: 'state', header: 'State', cell: (x: WlaStatement) => <span className="whitespace-nowrap">{loc(x).state || '—'}</span> },
    {
      key: 'stmt',
      header: 'Statement',
      cell: (x: WlaStatement) => (
        <Button
          size="sm"
          variant="brand-outline"
          icon="eye"
          title={`${x.file.name} (view only)`}
          onClick={(e: React.MouseEvent) => (e.stopPropagation(), view(x))}
        >
          View
        </Button>
      ),
    },
    {
      key: 'at',
      header: 'Action Taken',
      cell: (x: WlaStatement) => (
        <span className="flex flex-wrap items-center gap-1 whitespace-nowrap">
          {x.actionTaken ? <span className="font-medium">{x.actionTaken}</span> : <WlaStatus status={x.status} />}
          {actions ? actions(x) : null}
        </span>
      ),
    },
    {
      key: 'rmk',
      header: 'Remark',
      cell: (x: WlaStatement) => (
        <span className="block max-w-[14rem] truncate text-xs" title={x.remarks ?? x.reason}>
          {x.remarks || x.reason || '—'}
        </span>
      ),
    },
  ]
}

/** The same columns as a CSV (opens in Excel); the statement column carries the file name. */
export function exportWlaTable(rows: WlaStatement[], contacts: Map<string, string>, name = 'wla-statements') {
  downloadCsv(
    name,
    ['S.N.', 'Month', 'ATM ID', 'Franchise Name', 'Location', 'Mobile Number', 'State', 'Statement', 'Action Taken', 'Status', 'Remark'],
    rows.map((x, i) => [
      String(i + 1),
      periodLabel(x.period),
      x.atmId,
      x.franchiseName,
      loc(x).location,
      siteInfo(x.atmId || x.siteId, contacts).contact,
      loc(x).state,
      x.file.name,
      actionText(x),
      x.status,
      x.remarks || x.reason || '',
    ]),
  )
}
