// MIS & Reports › WLA statement (`/operations/wla-statements/report`), client 14.12.2026 and 23.12.2026: every WLA
// statement, all months and versions, with its checks, verification, processing and history. View only: no upload,
// review, process, withdraw or replace here; the statement opens read-only.
import { actorName } from '@/data/workflow'
import { logWlaAccessAsync, periodLabel, useWlaStatements, wlaLoader, type WlaStatement } from '@/data/wlaStatements'
import { Button } from '@/ds/ui'
import { fmtSize } from '@/lib/format'
import { countOf, distinct } from '@/modules/reports/ReportAnalytics'
import { MisReport, at, count, onDay, percent, type MisColumn } from '@/modules/reports/MisReport'
import { useEodRights } from '../eod/common'
import { opsCan } from '../intel/opsData'
import { NoAccess, siteInfo, useFranchiseContacts } from '../shared'
import { newestFirst, useViewFile } from '../viewFile'
import { WlaStatus } from './wlaTable'

const place = (x: WlaStatement) => siteInfo(x.atmId || x.siteId)
const action = (x: WlaStatement) => x.actionTaken || x.status
const version = (x: WlaStatement) => (x.replacedBy ? 'Older version' : 'Current version')

export default function WlaReport() {
  const list = useWlaStatements()
  const load = wlaLoader.use()
  const rights = useEodRights('WLA Statement')
  const contacts = useFranchiseContacts()
  const viewFile = useViewFile()
  if (!rights.view) return <NoAccess what="the WLA statement report" />

  /** The report's own columns first, under their own names, then the rest of the statement. */
  const columns: MisColumn<WlaStatement>[] = [
    { header: 'Month', text: (x) => periodLabel(x.period) },
    { header: 'ATM ID', text: (x) => x.atmId },
    { header: 'Franchise Name & Location', text: (x) => [x.franchiseName, place(x).location].filter(Boolean).join(' · '), wide: true },
    { header: 'Mobile Number', text: (x) => siteInfo(x.atmId || x.siteId, contacts).contact },
    { header: 'State', text: (x) => place(x).state },
    {
      header: 'Statement',
      text: (x) => x.file.name,
      cell: (x) => (
        <Button
          size="sm"
          variant="brand-outline"
          icon="eye"
          title={`${x.file.name} (view only)`}
          onClick={() => viewFile({ fileId: x.fileId, name: x.file.name }, () => logWlaAccessAsync(x.id, actorName(), 'View'))}
        >
          View
        </Button>
      ),
    },
    { header: 'Action Taken', text: action },
    { header: 'Remark', text: (x) => x.remarks ?? '', wide: true },
    { header: 'Status', text: (x) => x.status, cell: (x) => <WlaStatus status={x.status} /> },
    { header: 'Statement ID', text: (x) => x.id },
    { header: 'Site ID', text: (x) => x.siteId },
    { header: 'Franchise ID', text: (x) => x.frId },
    { header: 'WLA account', text: (x) => x.wlaAccount },
    { header: 'Bank', text: (x) => x.bank, wide: true },
    { header: 'Period from', text: (x) => onDay(x.periodFrom) },
    { header: 'Period to', text: (x) => onDay(x.periodTo) },
    { header: 'Hitachi code', text: (x) => x.hitachiCode ?? '' },
    { header: 'CL Date', text: (x) => onDay(x.clDate) },
    { header: 'File name', text: (x) => x.file.name, wide: true },
    { header: 'File size', align: 'right', text: (x) => (x.file.size ? fmtSize(x.file.size) : '') },
    { header: 'Password protected', text: (x) => (x.passwordProtected ? 'Yes' : 'No') },
    { header: 'Readable', text: (x) => (x.readableFlag ? 'Yes' : 'No') },
    { header: 'Version', align: 'right', text: (x) => String(x.version) },
    { header: 'Replaces', text: (x) => x.replaces ?? '' },
    { header: 'Replaced by', text: (x) => x.replacedBy ?? '' },
    { header: 'Channel', text: (x) => x.channel },
    { header: 'Uploaded by', text: (x) => x.uploadedBy },
    { header: 'Uploaded on', text: (x) => at(x.uploadedAt) },
    { header: 'Verified by', text: (x) => x.verifiedBy ?? '' },
    { header: 'Verified on', text: (x) => at(x.verifiedAt) },
    { header: 'Processed by', text: (x) => x.processedBy ?? '' },
    { header: 'Processed on', text: (x) => at(x.processedAt) },
    { header: 'Return reason', text: (x) => x.reason ?? '', wide: true },
    { header: 'Withdrawn by', text: (x) => x.withdrawnBy ?? '' },
    { header: 'Withdrawn on', text: (x) => at(x.withdrawnAt) },
    { header: 'Withdraw reason', text: (x) => x.withdrawReason ?? '', wide: true },
    { header: 'Opened', align: 'right', text: (x) => count(x.access.length) },
  ]
  return (
    <MisReport<WlaStatement>
      title="WLA statement"
      info="Every WLA statement of every month, older versions included, with its account, file, verification, processing and withdrawal details. View only: statements open read-only."
      file="wla-statement-report"
      noun={['statement', 'statements']}
      load={{
        data: load.loading && !list.length ? null : [...list].sort(newestFirst),
        error: list.length ? null : load.error,
        loading: load.loading,
        reload: () => void wlaLoader.reload(),
      }}
      columns={columns}
      canExport={rights.export || opsCan('MIS & Reports', 'Export')}
      rowKey={(x) => x.id}
      date={(x) => x.uploadedAt}
      dateLabel="Uploaded"
      search={(x) => [x.id, x.franchiseName, x.atmId, x.siteId, x.file.name, x.hitachiCode, place(x).location]}
      searchHint="Search franchise, ATM, location, file"
      filters={[
        { key: 'status', label: 'Status', any: 'All statuses', of: (x) => x.status, bar: true },
        { key: 'period', label: 'Month', any: 'All months', of: (x) => periodLabel(x.period) },
        { key: 'state', label: 'State', any: 'All states', of: (x) => place(x).state },
        { key: 'bank', label: 'Bank', any: 'All banks', of: (x) => x.bank },
        { key: 'fr', label: 'Franchise', any: 'Any franchise', of: (x) => x.franchiseName },
        { key: 'atm', label: 'ATM ID', any: 'All ATMs', of: (x) => x.atmId },
        { key: 'channel', label: 'Channel', any: 'Any channel', of: (x) => x.channel },
        { key: 'version', label: 'Version', any: 'All versions', of: version },
      ]}
      facts={(rows) => {
        const done = rows.filter((x) => x.processedAt || x.status === 'Processed').length
        return [
          { label: 'Statements', value: count(rows.length), icon: 'fileText' },
          { label: 'Processed', value: `${percent(done, rows.length)}%`, icon: 'checkCircle', hint: `${count(done)} statements` },
          { label: 'Not verified yet', value: countOf(rows, (x) => !x.verifiedAt && !x.withdrawnAt), icon: 'clock', tone: 'warning' },
          { label: 'Returned', value: countOf(rows, (x) => x.status === 'Returned'), icon: 'alertTriangle', tone: 'warning' },
          { label: 'Password protected', value: countOf(rows, (x) => x.passwordProtected), icon: 'lock' },
          { label: 'Older versions', value: countOf(rows, (x) => x.replacedBy), icon: 'layers' },
          { label: 'ATMs covered', value: distinct(rows, (x) => x.atmId), icon: 'atm' },
          { label: 'Franchisees', value: distinct(rows, (x) => x.frId), icon: 'users' },
        ]
      }}
      groups={[
        { title: 'By status', icon: 'listChecks', by: (x) => x.status, pick: 'status' },
        { title: 'By statement month', icon: 'calendar', by: (x) => periodLabel(x.period), pick: 'period' },
        { title: 'By state', icon: 'mapPin', by: (x) => place(x).state, pick: 'state' },
        { title: 'By bank', icon: 'building', by: (x) => x.bank, pick: 'bank' },
        { title: 'By franchisee', icon: 'users', by: (x) => x.franchiseName, pick: 'fr' },
        { title: 'By channel', icon: 'smartphone', by: (x) => x.channel, pick: 'channel' },
        { title: 'By action taken', icon: 'edit', by: action },
        { title: 'By uploader', icon: 'user', by: (x) => x.uploadedBy },
      ]}
    />
  )
}
