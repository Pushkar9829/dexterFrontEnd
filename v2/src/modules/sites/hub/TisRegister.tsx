// Master Data › TIS register (v2 of pages/masterdata/hub/TisRegister). TIS creation record for every site (§16): who
// created it, responsible person, photos, verification and remarks. Project users verify / reject.
import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { nowIso, useCategories, useSites, type Site } from '@/data/network'
import { saveSite } from '../actions'
import { useFrMap, useHubRights } from '@/pages/masterdata/hub/hooks'
import { actor, fmtDate } from '@/pages/masterdata/hub/hubStore'
import { Badge, Button, Modal } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { toneOf } from '../lib'
import { DataTable, FilterSelect, HubLoad, PageShell, ReadOnlyNote, StatStrip, TableBar, TextAreaField, type Col } from './kit'

const statusOf = (s: Site) => s.tis?.verification ?? 'Not created'
const siteLink = (id: string) => `/master-data/sites/${encodeURIComponent(id)}`

export default function TisRegister() {
  return (
    <PageShell title="TIS register" sub="TIS creation record for every site (§16): who created it, responsible person, photos, verification and remarks.">
      <HubLoad which={['sites', 'categories']}>
        <Register />
      </HubLoad>
    </PageShell>
  )
}

function Register() {
  const { sites } = useSites()
  const cats = useCategories()
  const frMap = useFrMap()
  const rights = useHubRights()
  const frName = useCallback((id: string) => frMap.get(id)?.name ?? id, [frMap])
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [by, setBy] = useState('all')
  const [state, setState] = useState('all')
  const [act, setAct] = useState<{ site: Site; mode: 'verify' | 'reject' } | null>(null)

  const states = useMemo(() => [...new Set(sites.map((s) => s.state))].sort(), [sites])
  const counts = useMemo(() => ({ pending: sites.filter((s) => s.tis?.verification === 'Pending').length, verified: sites.filter((s) => s.tis?.verification === 'Verified').length, rejected: sites.filter((s) => s.tis?.verification === 'Rejected').length, none: sites.filter((s) => !s.tis).length }), [sites])
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return sites.filter((x) => (status === 'all' || statusOf(x) === status) && (by === 'all' || x.tis?.createdBy === by) && (state === 'all' || x.state === state) && (!s || `${x.siteId} ${x.atmId} ${frName(x.frId)} ${x.tis?.responsible ?? ''} ${x.tis?.otherName ?? ''}`.toLowerCase().includes(s)))
  }, [sites, q, status, by, state, frName])

  const cols: Col<Site>[] = [
    { key: 's', header: 'Site ID', render: (x) => <Link to={siteLink(x.siteId)} className="font-medium text-brand-700 hover:underline">{x.siteId}</Link> },
    { key: 'a', header: 'ATM ID', render: (x) => x.atmId },
    { key: 'c', header: 'TIS created by', render: (x) => (x.tis ? <>{x.tis.createdBy}{x.tis.otherName ? <div className="text-[11px] text-muted">{x.tis.otherName}</div> : null}</> : '—') },
    { key: 'r', header: 'Responsible person / entity', render: (x) => x.tis?.responsible ?? '—' },
    { key: 'd', header: 'Creation date', render: (x) => fmtDate(x.tis?.createdOn) },
    { key: 'p', header: 'Photos', render: (x) => (x.tis ? `${x.tis.photos} photo(s)` : '—') },
    { key: 'v', header: 'Verification', render: (x) => <Badge tone={x.tis ? toneOf(x.tis.verification) : 'neutral'}>{statusOf(x)}</Badge> },
    { key: 'vb', header: 'Verified by', render: (x) => x.tis?.verifiedBy ?? '—' },
    { key: 'rm', header: 'Remarks', render: (x) => x.tis?.remarks ?? '—' },
    {
      key: 'x',
      header: 'Action',
      render: (x) =>
        rights.project && x.tis && x.tis.verification !== 'Verified' ? (
          <div className="flex gap-1.5">
            <Button size="sm" onClick={() => setAct({ site: x, mode: 'verify' })}>Verify</Button>
            {x.tis.verification === 'Pending' ? <Button size="sm" variant="danger-soft" onClick={() => setAct({ site: x, mode: 'reject' })}>Reject</Button> : null}
          </div>
        ) : (
          '—'
        ),
    },
  ]

  return (
    <>
      <StatStrip
        items={[
          { label: 'Verification pending', value: counts.pending, tone: 'amber' },
          { label: 'Verified', value: counts.verified, tone: 'green' },
          { label: 'Rejected', value: counts.rejected, tone: 'red' },
          { label: 'TIS not created', value: counts.none },
        ]}
      />
      {!rights.project ? <ReadOnlyNote text="Read-only: only Project users can verify or reject a TIS." /> : null}
      <DataTable
        rows={rows}
        cols={cols}
        rowKey={(x) => x.siteId}
        toolbar={
          <TableBar
            search={q}
            onSearch={setQ}
            placeholder="Site, ATM, franchise, responsible…"
            onDownload={() => downloadCsv('tis-register', ['Site ID', 'ATM ID', 'Franchise', 'TIS created by', 'Other name', 'Responsible', 'Creation date', 'Photos', 'Verification', 'Verified by', 'Remarks'], rows.map((x) => [x.siteId, x.atmId, frName(x.frId), x.tis?.createdBy ?? '', x.tis?.otherName ?? '', x.tis?.responsible ?? '', x.tis?.createdOn ?? '', String(x.tis?.photos ?? ''), statusOf(x), x.tis?.verifiedBy ?? '', x.tis?.remarks ?? '']))}
          >
            <FilterSelect label="Verification" value={status} onChange={setStatus} options={['Pending', 'Verified', 'Rejected', 'Not created']} />
            <FilterSelect label="Created by" value={by} onChange={setBy} options={cats.tisCreatedBy.map((c) => c.name)} />
            <FilterSelect label="State" value={state} onChange={setState} options={states} />
          </TableBar>
        }
      />
      {act ? <DecideModal key={act.site.siteId + act.mode} site={act.site} mode={act.mode} onClose={() => setAct(null)} /> : null}
    </>
  )
}

function DecideModal({ site, mode, onClose }: { site: Site; mode: 'verify' | 'reject'; onClose: () => void }) {
  const toast = useToast()
  const [remark, setRemark] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (busy) return
    if (mode === 'reject' && !remark.trim()) return setErr('Give the reason for rejection')
    const before = site.tis?.verification ?? '—'
    setBusy(true)
    const res = await saveSite(
      site.siteId,
      (s) => ({
        tis: s.tis ? { ...s.tis, verification: mode === 'verify' ? 'Verified' : 'Rejected', verifiedBy: actor(), remarks: remark.trim() || s.tis.remarks } : s.tis,
        steps: { ...s.steps, tis: { ...s.steps.tis, status: mode === 'verify' ? 'Completed' : 'Pending', remark: remark.trim() || s.steps.tis?.remark, updatedAt: nowIso() } },
      }),
      { action: mode === 'verify' ? 'TIS verified' : 'TIS rejected', before, after: `${mode === 'verify' ? 'Verified' : 'Rejected'}${remark.trim() ? ` — ${remark.trim()}` : ''}` },
    )
    setBusy(false)
    if (!res.ok) return setErr(res.error)
    onClose()
    toast.success(mode === 'verify' ? `TIS for ${site.siteId} verified` : `TIS for ${site.siteId} rejected`)
  }
  return (
    <Modal
      title={mode === 'verify' ? 'Verify TIS' : 'Reject TIS'}
      description={`${site.siteId} · created by ${site.tis?.createdBy ?? '—'} · ${site.tis?.photos ?? 0} photo(s)`}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>Back</Button>
          <Button variant={mode === 'verify' ? 'primary' : 'danger'} loading={busy} disabled={busy} onClick={save}>{mode === 'verify' ? 'Verify' : 'Reject'}</Button>
        </>
      }
    >
      <TextAreaField label="Remarks" required={mode === 'reject'} value={remark} onChange={(e: { target: { value: string } }) => { setRemark(e.target.value); setErr('') }} error={err} />
    </Modal>
  )
}
