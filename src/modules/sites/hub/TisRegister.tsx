// Master Data › TIS register (v2 of pages/masterdata/hub/TisRegister). TIS creation record for every site (§16): who
// created it, responsible person, photos and close date (client 09.12.2026: no verify / reject / remarks — the TIS is
// closed with its close date on the site's TIS tab).
import { siteLink } from '@/lib/helpers'
import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { useCategories, useSites, type Site } from '@/data/network'
import { useFrMap, useHubRights } from '../masterdata/hub/hooks'
import { Badge } from '@/ds/ui'
import { DataTable, FilterSelect, HubLoad, PageShell, ReadOnlyNote, StatStrip, TableBar, type Col } from './kit'
import { fmtDay } from '@/lib/format'

const statusOf = (s: Site) => (!s.tis ? 'Not created' : s.tis.closedOn || s.tis.verification === 'Verified' ? 'Closed' : 'Open')

export default function TisRegister() {
  return (
    <PageShell
      fill
      refresh={['sites', 'categories']}
      title="TIS register"
      sub="TIS creation record for every site: who created it, responsible person, photos and close date. A TIS is closed by entering its close date on the site’s TIS tab."
    >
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

  const states = useMemo(() => [...new Set(sites.map((s) => s.state))].sort(), [sites])
  const counts = useMemo(
    () => ({
      open: sites.filter((s) => statusOf(s) === 'Open').length,
      closed: sites.filter((s) => statusOf(s) === 'Closed').length,
      none: sites.filter((s) => !s.tis).length,
    }),
    [sites],
  )
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return sites.filter(
      (x) =>
        (status === 'all' || statusOf(x) === status) &&
        (by === 'all' || x.tis?.createdBy === by) &&
        (state === 'all' || x.state === state) &&
        (!s || `${x.siteId} ${x.atmId} ${frName(x.frId)} ${x.tis?.responsible ?? ''} ${x.tis?.otherName ?? ''}`.toLowerCase().includes(s)),
    )
  }, [sites, q, status, by, state, frName])

  const cols: Col<Site>[] = [
    {
      key: 's',
      header: 'Site ID',
      render: (x) => (
        <Link to={siteLink(x.siteId)} className="font-medium text-brand-700 hover:underline">
          {x.siteId}
        </Link>
      ),
    },
    { key: 'a', header: 'ATM ID', render: (x) => x.atmId },
    {
      key: 'c',
      header: 'TIS created by',
      render: (x) =>
        x.tis ? (
          <>
            {x.tis.createdBy}
            {x.tis.otherName ? <div className="text-caption text-muted">{x.tis.otherName}</div> : null}
          </>
        ) : (
          '—'
        ),
    },
    { key: 'r', header: 'Responsible person / entity', render: (x) => x.tis?.responsible ?? '—' },
    { key: 'd', header: 'Creation date', render: (x) => fmtDay(x.tis?.createdOn) },
    { key: 'p', header: 'Photos', render: (x) => (x.tis ? `${x.tis.photos} photo(s)` : '—') },
    {
      key: 'v',
      header: 'Status',
      render: (x) => <Badge tone={statusOf(x) === 'Closed' ? 'success' : x.tis ? 'warning' : 'neutral'}>{statusOf(x)}</Badge>,
    },
    { key: 'cd', header: 'Close date', render: (x) => (x.tis?.closedOn ? fmtDay(x.tis.closedOn) : '—') },
  ]

  return (
    <>
      <StatStrip
        items={[
          { label: 'Open', value: counts.open, tone: 'amber' },
          { label: 'Closed', value: counts.closed, tone: 'green' },
          { label: 'TIS not created', value: counts.none },
        ]}
      />
      {rights.project ? null : <ReadOnlyNote text="Read-only: only Project users can edit or close a TIS." />}
      <DataTable
        rows={rows}
        cols={cols}
        rowKey={(x) => x.siteId}
        noun="sites"
        pageSize={25}
        toolbar={
          <TableBar
            search={q}
            onSearch={setQ}
            placeholder="Site, ATM, franchise, responsible"
            onDownload={() =>
              downloadCsv(
                'tis-register',
                [
                  'Site ID',
                  'ATM ID',
                  'Franchise',
                  'TIS created by',
                  'Other name',
                  'Responsible',
                  'Creation date',
                  'Photos',
                  'Status',
                  'Close date',
                ],
                rows.map((x) => [
                  x.siteId,
                  x.atmId,
                  frName(x.frId),
                  x.tis?.createdBy ?? '',
                  x.tis?.otherName ?? '',
                  x.tis?.responsible ?? '',
                  x.tis?.createdOn ?? '',
                  String(x.tis?.photos ?? ''),
                  statusOf(x),
                  x.tis?.closedOn ?? '',
                ]),
              )
            }
          >
            <FilterSelect label="Status" value={status} onChange={setStatus} options={['Open', 'Closed', 'Not created']} />
            <FilterSelect label="Created by" value={by} onChange={setBy} options={cats.tisCreatedBy.map((c) => c.name)} />
            <FilterSelect label="State" value={state} onChange={setState} options={states} />
          </TableBar>
        }
      />
    </>
  )
}
