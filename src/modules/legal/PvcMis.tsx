import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchAll } from '@/data/bizApi'
import { get } from '@/lib/api'
import { useApi } from '@/lib/useApi'
import { countOf, distinct } from '@/modules/reports/ReportAnalytics'
import { MisReport, at, count, onDay, percent, type MisColumn } from '@/modules/reports/MisReport'
import { registerPath } from './data'
import { PERSON_TYPE_LABEL } from './pvc'
import { StatusPill, enc, istDay, useLegalAccess, type PvcRec } from './shared'

// MIS & Reports › PVC status report (client 23.12.2026): every police verification certificate with all its recorded
// fields. View only; a row opens the certificate's own record.

type Rec = PvcRec & { versions?: unknown[]; modificationReason?: string }
type DirSite = { siteId: string; location?: string; district?: string; state?: string }
const typeOf = (r: Rec) => (r.type ? (PERSON_TYPE_LABEL[r.type] ?? r.type) : '')

export default function PvcMis() {
  const navigate = useNavigate()
  const a = useLegalAccess()
  const load = useApi(() => fetchAll<Rec>(registerPath(false, 'pvc'), { sort: '-createdAt' }), [])
  const dir = useApi(
    () =>
      get<{ items: DirSite[] }>('/sites/directory')
        .then((x) => x.items)
        .catch(() => [] as DirSite[]),
    [],
  )
  const sites = useMemo(() => new Map((dir.data ?? []).map((x) => [x.siteId, x])), [dir.data])
  const place = (r: Rec) => {
    const s = sites.get(r.siteId)
    return s?.location?.includes(s.district ?? '') ? s.location : [s?.location, s?.district].filter(Boolean).join(', ')
  }
  const [today, in30] = [istDay(), istDay(30)]
  const validity = (r: Rec) =>
    !r.expiryDate ? 'No expiry date' : r.expiryDate < today ? 'Expired' : r.expiryDate <= in30 ? 'Expiring in 30 days' : 'Valid'
  const daysLeft = (r: Rec) => (r.expiryDate ? Math.round((Date.parse(r.expiryDate) - Date.parse(today)) / 86_400_000) : null)

  /** The register's columns first, under their own names, then the rest of the certificate. */
  const columns: MisColumn<Rec>[] = [
    {
      header: 'ATM ID & Site ID',
      text: (r) => (r.siteId ? `${r.atmId || 'ATM pending'} · ${r.siteId}` : `No site · ${r.personId ?? ''}`),
    },
    { header: 'FR Name & Location', text: (r) => [r.franchiseName, place(r)].filter(Boolean).join(' · '), wide: true },
    { header: 'Type & Model', text: (r) => [typeOf(r), r.model].filter(Boolean).join(' · ') },
    { header: 'PVC Issuance Date', text: (r) => onDay(r.pvcDate) },
    { header: 'Expiry Date', text: (r) => onDay(r.expiryDate) },
    { header: 'Status', text: (r) => r.status, cell: (r) => <StatusPill status={r.status} /> },
    { header: 'PVC', text: (r) => r.fileName ?? '', wide: true },
    { header: 'Remark', text: (r) => r.remark, wide: true },
    { header: 'Validity', text: validity },
    {
      header: 'Days left',
      align: 'right',
      text: (r) => {
        const d = daysLeft(r)
        return d == null ? '' : String(d)
      },
    },
    { header: 'Record', text: (r) => r.pvcId },
    { header: 'Site LOI', text: (r) => r.siteLoi ?? '' },
    { header: 'Franchise ID', text: (r) => r.frId ?? '' },
    { header: 'Person ID', text: (r) => r.personId ?? '' },
    { header: 'Mobile number', text: (r) => r.mobileNumber },
    { header: 'Email', text: (r) => r.email, wide: true },
    { header: 'State', text: (r) => sites.get(r.siteId)?.state ?? '' },
    { header: 'Earlier versions', align: 'right', text: (r) => count(r.versions?.length) },
    { header: 'Change reason', text: (r) => r.modificationReason ?? '', wide: true },
    { header: 'Created on', text: (r) => at(r.createdAt) },
    { header: 'Updated on', text: (r) => at(r.updatedAt) },
  ]
  return (
    <MisReport
      title="PVC status report"
      info="Every police verification certificate with its site or person, dates, validity, file and remark. View only."
      file="pvc-status-report"
      noun={['record', 'records']}
      load={load}
      columns={columns}
      canExport={a.exportCsv}
      rowKey={(r) => r.pvcId}
      onOpen={(r) => navigate(`/legal/pvc/${enc(r.pvcId)}`)}
      date={(r) => r.pvcDate}
      dateLabel="Issued"
      trend="PVC issued"
      search={(r) => [r.pvcId, r.siteId, r.atmId, r.franchiseName, r.mobileNumber, r.personId]}
      searchHint="Search site, ATM, franchise, mobile or record"
      filters={[
        { key: 'status', label: 'Status', any: 'All statuses', of: (r) => r.status, bar: true },
        { key: 'validity', label: 'Expiry', any: 'Any expiry', of: validity },
        { key: 'type', label: 'Type', any: 'Any type', of: typeOf },
        { key: 'model', label: 'Model', any: 'Any model', of: (r) => r.model },
        { key: 'franchise', label: 'Franchise Name', any: 'Any franchise', of: (r) => r.franchiseName },
        { key: 'site', label: 'Site ID', any: 'Any site', of: (r) => r.siteId },
        { key: 'state', label: 'State', any: 'Any state', of: (r) => sites.get(r.siteId)?.state },
      ]}
      facts={(rows) => {
        const active = rows.filter((r) => r.status === 'Active').length
        return [
          { label: 'PVC records', value: count(rows.length), icon: 'shield' },
          { label: 'Active', value: count(active), icon: 'checkCircle', hint: `${percent(active, rows.length)}% of the records` },
          { label: 'Pending', value: countOf(rows, (r) => r.status === 'Pending'), icon: 'clock', tone: 'warning' },
          { label: 'Signature pending', value: countOf(rows, (r) => r.status === 'Signature Pending'), icon: 'edit' },
          { label: 'Not generated', value: countOf(rows, (r) => r.status === 'Not Generated'), icon: 'fileText' },
          {
            label: 'Expiring in 30 days',
            value: countOf(rows, (r) => validity(r) === 'Expiring in 30 days'),
            icon: 'calendar',
            tone: 'warning',
          },
          { label: 'Expired', value: countOf(rows, (r) => validity(r) === 'Expired'), icon: 'alertTriangle', tone: 'danger' },
          { label: 'Without a file', value: countOf(rows, (r) => !r.fileName), icon: 'file' },
          { label: 'Franchisees and persons', value: distinct(rows, (r) => r.franchiseName), icon: 'users' },
        ]
      }}
      groups={[
        { title: 'By status', icon: 'listChecks', by: (r) => r.status, pick: 'status' },
        { title: 'By validity', icon: 'calendar', by: validity, pick: 'validity' },
        { title: 'By type', icon: 'user', by: typeOf, pick: 'type' },
        { title: 'By model', icon: 'layers', by: (r) => r.model, pick: 'model' },
        { title: 'By state', icon: 'mapPin', by: (r) => sites.get(r.siteId)?.state, pick: 'state' },
        {
          title: 'Not active, by franchisee',
          icon: 'alertTriangle',
          by: (r) => (r.status === 'Active' ? null : r.franchiseName),
          pick: 'franchise',
        },
      ]}
    />
  )
}
