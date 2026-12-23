// MIS & Reports › Apna App, client 23.12.2026: every Apna app registration with everything recorded on it. View only.
// The app password is never part of it (the server does not return it).
import { useNavigate } from 'react-router-dom'
import { Badge, Button } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { fetchAll } from '@/data/opsApi'
import { useApnaAppRegistrations, type ApnaAppRegistration } from '@/data/apnaAppStore'
import { apiEnabled } from '@/lib/api'
import { useApi } from '@/lib/useApi'
import { openStored } from '@/modules/legal/shared'
import { countOf, distinct } from '@/modules/reports/ReportAnalytics'
import { MisReport, at, count, onDay, percent, type MisColumn } from '@/modules/reports/MisReport'
import { message } from './shared'

type Row = Partial<Omit<ApnaAppRegistration, 'password'>> & {
  appId: string
  hasPassword?: boolean
  passwordSetAt?: string
  passwordSetBy?: string
  createdBy?: string
  updatedBy?: string
  sharedStatus?: string
  remark?: string
  siteId?: string
  model?: string
  pvcDate?: string
  expiryDate?: string
  pvcStatus?: string
  pvcFileId?: string
  pvcFileName?: string
}
const today = () => new Date().toISOString().slice(0, 10)
const pvc = (r: Row) => (!r.pvcDate ? 'No PVC' : r.expiryDate && r.expiryDate.slice(0, 10) < today() ? 'Expired' : 'Valid')

export function ApnaMis() {
  const navigate = useNavigate()
  const toast = useToast()
  const local = useApnaAppRegistrations()
  const load = useApi(
    async (): Promise<Row[]> =>
      apiEnabled ? fetchAll<Row>('/apna-app', { sort: '-createdAt' }) : local.map((r) => ({ ...r, password: undefined, appId: r.id })),
    [],
  )
  /** The consolidated report's own columns first (UAT 07.12.2026 p20), then the rest of the registration. */
  const columns: MisColumn<Row>[] = [
    { header: 'Site ID', text: (r) => r.siteId ?? r.siteLoiNumber ?? '' },
    { header: 'ATM ID', text: (r) => r.atmId ?? '' },
    { header: 'Franchisee Name', text: (r) => r.franchiseName ?? '', wide: true },
    { header: 'Mobile Number', text: (r) => r.franchiseContact ?? '' },
    { header: 'Model', text: (r) => r.model ?? '' },
    { header: 'PVC Date', text: (r) => onDay(r.pvcDate) },
    { header: 'Expiry Date', text: (r) => onDay(r.expiryDate) },
    {
      header: 'Shared Status',
      text: (r) => r.sharedStatus ?? '',
      cell: (r) =>
        r.sharedStatus ? (
          <Badge tone={r.sharedStatus === 'Shared' ? 'success' : 'warning'}>{r.sharedStatus}</Badge>
        ) : (
          <span className="text-subtle">—</span>
        ),
    },
    {
      header: 'Upload',
      text: (r) => r.pvcFileName ?? '',
      cell: (r) =>
        r.pvcFileId ? (
          <Button
            size="sm"
            variant="brand-outline"
            icon="eye"
            title={r.pvcFileName}
            onClick={() => void openStored(r.pvcFileId).catch((x) => toast.error('Could not open the PVC', message(x)))}
          >
            PVC
          </Button>
        ) : (
          <span className="text-subtle">—</span>
        ),
    },
    { header: 'Remark', text: (r) => r.remark ?? '', wide: true },
    { header: 'MF', text: (r) => r.masterFranchise ?? '', wide: true },
    { header: 'Registration ID', text: (r) => r.appId },
    { header: 'Serial no.', text: (r) => r.sn ?? '' },
    { header: 'Site / LOI number', text: (r) => r.siteLoiNumber ?? '' },
    { header: 'Location', text: (r) => r.location ?? '', wide: true },
    { header: 'Franchise e-mail', text: (r) => r.franchiseEmail ?? '' },
    { header: 'MF mobile', text: (r) => r.masterContact ?? '' },
    { header: 'MF e-mail', text: (r) => r.masterEmail ?? '' },
    { header: 'User ID', text: (r) => r.userId ?? '' },
    { header: 'Password set', text: (r) => (r.hasPassword == null ? '' : r.hasPassword ? 'Yes' : 'No') },
    { header: 'Password set on', text: (r) => at(r.passwordSetAt) },
    { header: 'PVC status', text: (r) => r.pvcStatus ?? '' },
    { header: 'Registered on', text: (r) => at(r.createdAt) },
    { header: 'Last updated', text: (r) => at(r.updatedAt) },
  ]
  return (
    <MisReport<Row>
      title="Apna App"
      info="Every Apna app registration with its franchise, master franchise, login and latest PVC. Passwords are never shown. View only."
      file="apna-app-report"
      noun={['registration', 'registrations']}
      load={load}
      columns={columns}
      canExport
      rowKey={(r) => r.appId}
      onOpen={(r) => navigate(`/projects/apna-app/${encodeURIComponent(r.appId)}?source=report`)}
      date={(r) => r.createdAt}
      dateLabel="Registered"
      search={(r) => [
        r.appId,
        r.siteId,
        r.siteLoiNumber,
        r.atmId,
        r.location,
        r.franchiseName,
        r.masterFranchise,
        r.userId,
        r.franchiseContact,
      ]}
      searchHint="Search site, ATM, franchise"
      filters={[
        { key: 'shared', label: 'Shared status', any: 'All', of: (r) => r.sharedStatus, bar: true },
        { key: 'site', label: 'Site ID', any: 'All sites', of: (r) => r.siteId ?? r.siteLoiNumber },
        { key: 'atm', label: 'ATM ID', any: 'All ATMs', of: (r) => r.atmId },
        { key: 'location', label: 'Location', any: 'All locations', of: (r) => r.location },
        { key: 'franchise', label: 'Franchise', any: 'Any franchise', of: (r) => r.franchiseName },
        { key: 'master', label: 'Master franchise', any: 'Any', of: (r) => r.masterFranchise },
        { key: 'model', label: 'Model', any: 'All models', of: (r) => r.model },
        { key: 'pvc', label: 'PVC', any: 'All', of: pvc },
      ]}
      facts={(rows) => {
        const shared = rows.filter((r) => r.sharedStatus === 'Shared').length
        return [
          { label: 'Registrations', value: count(rows.length), icon: 'smartphone' },
          { label: 'Login shared', value: `${percent(shared, rows.length)}%`, icon: 'checkCircle', hint: `${count(shared)} registrations` },
          { label: 'Password set', value: countOf(rows, (r) => r.hasPassword), icon: 'key' },
          { label: 'PVC valid', value: countOf(rows, (r) => pvc(r) === 'Valid'), icon: 'shield' },
          { label: 'PVC expired', value: countOf(rows, (r) => pvc(r) === 'Expired'), icon: 'alertTriangle', tone: 'warning' },
          { label: 'Franchisees', value: distinct(rows, (r) => r.franchiseName), icon: 'users' },
          { label: 'Master franchises', value: distinct(rows, (r) => r.masterFranchise), icon: 'users' },
          { label: 'ATMs', value: distinct(rows, (r) => r.atmId), icon: 'atm' },
        ]
      }}
      groups={[
        { title: 'Login shared', icon: 'listChecks', by: (r) => r.sharedStatus, pick: 'shared' },
        { title: 'PVC', icon: 'shield', by: pvc, pick: 'pvc' },
        { title: 'By model', icon: 'layers', by: (r) => r.model, pick: 'model' },
        { title: 'By master franchise', icon: 'users', by: (r) => r.masterFranchise, pick: 'master' },
        { title: 'By location', icon: 'mapPin', by: (r) => r.location, pick: 'location' },
        { title: 'By franchise', icon: 'store', by: (r) => r.franchiseName, pick: 'franchise' },
      ]}
    />
  )
}
