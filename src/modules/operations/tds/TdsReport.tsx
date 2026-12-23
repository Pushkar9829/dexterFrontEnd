// MIS & Reports › TDS letters & compliance (`/operations/tds-letters/report`), client 14.12.2026 and 23.12.2026: every TDS
// letter ever uploaded, all months and versions, with its checks, review and access log. View only: no upload, review,
// replace or withdraw here; the letter opens read-only.
import { openTdsAsync, tdsLoader, useTdsLetters, type TdsDoc } from '@/data/tdsLetters'
import { periodLabel } from '@/data/wlaStatements'
import { StatusBadge } from '@/ds/StatusBadge'
import { Button } from '@/ds/ui'
import { fmtSize } from '@/lib/format'
import { useRole } from '@/lib/rbac'
import { countOf, distinct } from '@/modules/reports/ReportAnalytics'
import { MisReport, at, count, money, onDay, percent, type MisColumn } from '@/modules/reports/MisReport'
import { useEodRights } from '../eod/common'
import { opsCan } from '../intel/opsData'
import { NoAccess, siteInfo, useFranchiseContacts } from '../shared'
import { newestFirst, useViewFile } from '../viewFile'

const monthOf = (d: TdsDoc) => (d.month ? periodLabel(d.month) : `${d.period} ${d.fy}`)
const action = (d: TdsDoc) => d.actionTaken ?? (d.status === 'Withdrawn' ? 'Re-upload' : d.reviewedAt ? 'Verified' : 'Review')
const stateOf = (d: TdsDoc) => siteInfo(d.atmId).state

export default function TdsReport() {
  const docs = useTdsLetters()
  const load = tdsLoader.use()
  const role = useRole()
  const rights = useEodRights('TDS Letter')
  const contacts = useFranchiseContacts()
  const viewFile = useViewFile()
  if (!rights.view || role === 'Franchisee') return <NoAccess what="the TDS letters report" />

  /** The report's own columns first, under their own names, then the rest of the letter. */
  const columns: MisColumn<TdsDoc>[] = [
    { header: 'Month', text: monthOf },
    { header: 'ATM ID', text: (d) => d.atmId ?? '' },
    {
      header: 'Franchise Name & Location',
      text: (d) => [d.franchiseName, siteInfo(d.atmId).location].filter(Boolean).join(' · '),
      wide: true,
    },
    { header: 'Mobile No.', text: (d) => siteInfo(d.atmId, contacts).contact },
    { header: 'State', text: stateOf },
    { header: 'CL Date', text: (d) => onDay(d.clDate) },
    { header: 'Status', text: (d) => d.status, cell: (d) => <StatusBadge value={d.status} /> },
    {
      header: 'TDS Letter',
      text: (d) => d.file.name,
      cell: (d) => (
        <Button
          size="sm"
          variant="brand-outline"
          icon="eye"
          title={`${d.file.name} (view only)`}
          onClick={() => viewFile({ fileId: d.fileId, name: d.file.name }, () => openTdsAsync(d.id, 'View'))}
        >
          View
        </Button>
      ),
    },
    { header: 'Action Taken', text: action },
    { header: 'Remark', text: (d) => d.remarks ?? '', wide: true },
    { header: 'Letter ID', text: (d) => d.id },
    { header: 'Letter type', text: (d) => d.docType },
    { header: 'Financial year', text: (d) => d.fy },
    { header: 'Quarter', text: (d) => d.period },
    { header: 'TDS amount', align: 'right', text: (d) => money(d.tdsAmount) },
    { header: 'Hitachi code', text: (d) => d.hitachiCode ?? '' },
    { header: 'Site ID', text: (d) => d.siteId ?? '' },
    { header: 'Franchise ID', text: (d) => d.frId },
    { header: 'File name', text: (d) => d.file.name, wide: true },
    { header: 'File size', align: 'right', text: (d) => (d.file.size ? fmtSize(d.file.size) : '') },
    { header: 'Version', align: 'right', text: (d) => String(d.version) },
    { header: 'Replaces', text: (d) => d.replaces ?? '' },
    { header: 'Replaced by', text: (d) => d.supersededBy ?? '' },
    { header: 'Uploaded by', text: (d) => d.uploadedBy },
    { header: 'Uploader role', text: (d) => d.uploaderRole },
    { header: 'Uploaded on', text: (d) => at(d.uploadedAt) },
    { header: 'Reviewed by', text: (d) => d.reviewedBy ?? '' },
    { header: 'Reviewed on', text: (d) => at(d.reviewedAt) },
    { header: 'Review note', text: (d) => d.reviewNote ?? '', wide: true },
    { header: 'Withdrawn reason', text: (d) => d.withdrawnReason ?? '', wide: true },
    { header: 'Opened', align: 'right', text: (d) => count(d.access.length) },
  ]
  const current = (d: TdsDoc) => (d.supersededBy || d.status === 'Superseded' ? 'Older version' : 'Current version')
  const review = (d: TdsDoc) => (d.reviewedAt ? 'Reviewed' : 'Not reviewed')
  return (
    <MisReport<TdsDoc>
      title="TDS letters & compliance"
      info="Every TDS letter of every month, older versions included, with its amount, file, review and withdrawal details. View only: letters open read-only."
      file="tds-letters-report"
      noun={['letter', 'letters']}
      load={{
        data: load.loading && !docs.length ? null : [...docs].sort(newestFirst),
        error: docs.length ? null : load.error,
        loading: load.loading,
        reload: () => void tdsLoader.reload(),
      }}
      columns={columns}
      canExport={rights.export || opsCan('MIS & Reports', 'Export')}
      rowKey={(d) => d.id}
      date={(d) => d.uploadedAt}
      dateLabel="Uploaded"
      search={(d) => [d.id, d.atmId, d.siteId, d.franchiseName, d.file.name, d.hitachiCode, siteInfo(d.atmId).location]}
      searchHint="Search franchise, ATM, file"
      filters={[
        { key: 'up', label: 'Status', any: 'All statuses', of: (d) => d.status, bar: true },
        { key: 'month', label: 'Month', any: 'All months', of: monthOf },
        { key: 'atm', label: 'ATM ID', any: 'All ATMs', of: (d) => d.atmId },
        { key: 'state', label: 'State', any: 'All states', of: stateOf },
        { key: 'fr', label: 'Franchise', any: 'Any franchise', of: (d) => d.franchiseName },
        { key: 'fy', label: 'Financial year', any: 'All years', of: (d) => d.fy },
        { key: 'type', label: 'Letter type', any: 'All types', of: (d) => d.docType },
        { key: 'version', label: 'Version', any: 'All versions', of: current },
        { key: 'review', label: 'Review', any: 'All', of: review },
      ]}
      facts={(rows) => {
        const done = rows.filter((d) => d.reviewedAt).length
        return [
          { label: 'Letters', value: count(rows.length), icon: 'fileText' },
          { label: 'Current letters', value: countOf(rows, (d) => d.status === 'Active'), icon: 'checkCircle' },
          { label: 'Under rectification', value: countOf(rows, (d) => d.status === 'Withdrawn'), icon: 'alertTriangle', tone: 'warning' },
          { label: 'Older versions', value: countOf(rows, (d) => current(d) === 'Older version'), icon: 'layers' },
          { label: 'Reviewed', value: `${percent(done, rows.length)}%`, icon: 'shield', hint: `${count(done)} letters` },
          { label: 'ATMs covered', value: distinct(rows, (d) => d.atmId), icon: 'atm' },
          { label: 'Franchisees', value: distinct(rows, (d) => d.frId), icon: 'users' },
          { label: 'States', value: distinct(rows, stateOf), icon: 'mapPin' },
        ]
      }}
      groups={[
        { title: 'By status', icon: 'listChecks', by: (d) => d.status, pick: 'up' },
        { title: 'By letter month', icon: 'calendar', by: monthOf, pick: 'month' },
        { title: 'By state', icon: 'mapPin', by: stateOf, pick: 'state' },
        { title: 'By letter type', icon: 'fileText', by: (d) => d.docType, pick: 'type' },
        { title: 'By franchisee', icon: 'users', by: (d) => d.franchiseName, pick: 'fr' },
        {
          title: 'Under rectification, by ATM',
          icon: 'alertTriangle',
          by: (d) => (d.status === 'Withdrawn' ? d.atmId : null),
          pick: 'atm',
        },
        { title: 'By uploader', icon: 'user', by: (d) => d.uploadedBy },
        { title: 'By review', icon: 'shield', by: review, pick: 'review' },
      ]}
    />
  )
}
