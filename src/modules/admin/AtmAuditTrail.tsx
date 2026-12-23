// Audit trail (box): every ATM, and per ATM a downloadable audit-trail PDF in the same layout as the e-sign audit
// trail the client shared (Document Name / ID / Hash / Status, then Sr. No. · Name · Date · Details with IP, activity
// and OS / browser / device). Data: GET /audit/atm-trail (list) and /audit/atm-trail/:siteId (one ATM's events across
// its site record, franchise and onboarding application). Super Admin / Admin only (routeBlock + server).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { get } from '@/lib/api'
import { Button, CRISP_CARD, CRISP_SCOPE, Card, DataTable, EmptyState, ErrorState, PageHeader, PIN_ACTIONS, Pagination } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { fmtDateTime } from '@/lib/dates'
import { useApi } from '@/lib/useApi'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { esc } from '@/modules/finance/print'

type AtmRow = {
  siteId: string
  atmId: string
  frId: string
  franchiseName: string
  location?: string
  city?: string
  state?: string
  operational?: boolean
  events: number
  lastEventAt?: string
}
type Page = { items: AtmRow[]; total: number; page: number; limit: number; pages: number }
type TrailEvent = {
  at: string
  name: string
  role: string
  ip: string
  os: string
  browser: string
  device: string
  record: string
  activity: string
  detail: string
  outcome: string
}
type Trail = {
  document: { name: string; id: string; hash: string; status: string; generatedAt: string }
  site: AtmRow
  events: TrailEvent[]
}

/** 04-08-2023 20:07:09 IST */
const istStamp = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 330 * 60_000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getUTCDate())}-${p(d.getUTCMonth() + 1)}-${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} IST`
}

function trailHtml(t: Trail) {
  const s = t.site
  const rows = t.events
    .map((e, i) => {
      const lines = [
        e.ip ? `<b>IP:</b> ${esc(e.ip)}` : '',
        `<b>Activity:</b> ${esc(e.activity)}${e.outcome === 'failure' ? ' (failed)' : ''}`,
        `<b>Record:</b> ${esc(e.record)}`,
        e.detail ? `<b>Details:</b> ${esc(e.detail)}` : '',
        e.os || e.browser
          ? `<b>OS:</b> ${esc(e.os || '—')}, <b>Browser:</b> ${esc(e.browser || '—')}, <b>Device:</b> ${esc(e.device || '—')}`
          : '',
      ].filter(Boolean)
      return `<tr><td class="n">${i + 1}.</td><td>${esc(e.name)}${e.role ? `<br><span class="m">(${esc(e.role)})</span>` : ''}</td><td class="d">${esc(istStamp(e.at))}</td><td>${lines.join('<br>')}</td></tr>`
    })
    .join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>Audit Trail ${esc(s.atmId)} ${esc(s.siteId)}</title>
<style>
@page{size:A4;margin:16mm 14mm}
body{font:11.5px/1.45 "Times New Roman",Georgia,serif;color:black;margin:0}
h1{text-align:center;font-size:20px;letter-spacing:.04em;margin:6px 0 22px}
.brand{font:600 13px system-ui,sans-serif;color:#1d3276}
table{width:100%;border-collapse:collapse}
.doc td{padding:7px 4px;border-bottom:1px solid #c8c8c8}.doc td:first-child{width:28%;font-weight:bold}
.note{margin:16px 0 22px}
.ev th{text-align:left;border-bottom:1px solid #999;padding:6px 4px}
.ev td{vertical-align:top;padding:7px 4px;border-bottom:1px solid #c8c8c8}
.ev .n{width:5%}.ev .d{width:20%;white-space:nowrap}.ev td:nth-child(2){width:27%}
.m{color:#555}
.foot{margin-top:26px;font:10px system-ui,sans-serif;color:#444}
tr{page-break-inside:avoid}
</style></head><body>
<div class="brand">Dexter India · CRM</div>
<h1>AUDIT TRAIL</h1>
<table class="doc">
<tr><td>Document Name</td><td>${esc(t.document.name)}</td></tr>
<tr><td>Document ID(s)</td><td>${esc(t.document.id)}</td></tr>
<tr><td>Document Hash</td><td>${esc(t.document.hash)}</td></tr>
<tr><td>ATM ID / Site ID</td><td>${esc(s.atmId)} / ${esc(s.siteId)}</td></tr>
<tr><td>Franchise</td><td>${esc(s.franchiseName)} (${esc(s.frId)})</td></tr>
<tr><td>Location</td><td>${esc([s.location, s.city, s.state].filter(Boolean).join(', ') || '—')}</td></tr>
<tr><td>Status</td><td>${esc(t.document.status)}</td></tr>
</table>
<p class="note">This audit trail lists every recorded action on this ATM's site record, its franchise and its onboarding application, from the Dexter India CRM audit log.</p>
<table class="ev"><thead><tr><th>Sr. No.</th><th>Name</th><th>Date</th><th>Details</th></tr></thead>
<tbody>${rows || '<tr><td colspan="4">No recorded activity yet.</td></tr>'}</tbody></table>
<div class="foot">Generated ${esc(istStamp(t.document.generatedAt))} · ${t.events.length} event(s) · Document hash is SHA-256 of the trail content.</div>
<script>window.onload=function(){window.print()}</script>
</body></html>`
}

const FILTERS = ['q'] as const

export default function AtmAuditTrail() {
  const toast = useToast()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const list = useApi(() => get<Page>('/audit/atm-trail', { q: values.q.trim() || undefined, page, limit }), [values.q, page, limit])
  const [busy, setBusy] = useState('')

  /** Open the trail in a print window (Save as PDF). The window opens before the fetch so it is not blocked as a pop-up. */
  const download = async (r: AtmRow) => {
    const w = window.open('', '_blank')
    if (!w) return toast.error('Pop-up blocked', 'Allow pop-ups for this site to download the PDF.')
    w.document.write('<p style="font:13px system-ui;margin:28px">Preparing the audit trail…</p>')
    setBusy(r.siteId)
    try {
      const t = await get<Trail>(`/audit/atm-trail/${encodeURIComponent(r.siteId)}`)
      if (w.closed) return
      w.document.open()
      w.document.write(trailHtml(t))
      w.document.close()
    } catch (e) {
      w.close()
      toast.error('Could not load the audit trail', e instanceof Error ? e.message : String(e))
    } finally {
      setBusy('')
    }
  }

  const total = list.data?.total
  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader title="ATM audit trail" singleLine />
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={total ?? null}
          noun={['ATM', 'ATMs']}
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search ATM ID, Site ID, franchise or location',
            label: 'Search ATMs',
          }}
        />
        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={list.loading && !list.data}
            rows={list.data?.items ?? []}
            rowKey={(r: AtmRow) => r.siteId}
            minWidth={980}
            empty={<EmptyState icon={values.q ? 'search' : 'atm'} title={values.q ? 'No ATM matches' : 'No ATMs yet'} />}
            columns={[
              {
                key: 'sr',
                header: 'S.N.',
                cell: (r: AtmRow) => (
                  <span className="text-muted tabular-nums">{(page - 1) * limit + (list.data?.items.indexOf(r) ?? 0) + 1}</span>
                ),
              },
              {
                key: 'atm',
                header: 'ATM ID',
                cell: (r: AtmRow) => <span className="font-mono text-body whitespace-nowrap">{r.atmId}</span>,
              },
              {
                key: 'site',
                header: 'Site ID',
                cell: (r: AtmRow) => (
                  <Link
                    to={`/projects/site-master/${encodeURIComponent(r.siteId)}`}
                    className="whitespace-nowrap text-brand-700 tabular-nums hover:underline"
                  >
                    {r.siteId}
                  </Link>
                ),
              },
              {
                key: 'fr',
                header: 'Franchise',
                cell: (r: AtmRow) => (
                  <span className="block max-w-[16rem]">
                    <span className="block truncate font-medium" title={r.franchiseName}>
                      {r.franchiseName || '—'}
                    </span>
                    <span className="block text-caption text-muted tabular-nums">{r.frId}</span>
                  </span>
                ),
              },
              {
                key: 'loc',
                header: 'Location',
                cell: (r: AtmRow) => (
                  <span className="block max-w-[14rem] truncate text-ink-soft">{[r.city, r.state].filter(Boolean).join(', ') || '—'}</span>
                ),
              },
              { key: 'ev', header: 'Events', align: 'right', cell: (r: AtmRow) => <span className="tabular-nums">{r.events}</span> },
              {
                key: 'last',
                header: 'Last activity',
                cell: (r: AtmRow) => (
                  <span className="whitespace-nowrap text-muted">{r.lastEventAt ? fmtDateTime(r.lastEventAt) : '—'}</span>
                ),
              },
              {
                key: 'pdf',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (r: AtmRow) => (
                  <Button size="sm" variant="secondary" icon="download" loading={busy === r.siteId} onClick={() => void download(r)}>
                    Download PDF
                  </Button>
                ),
              },
            ]}
          />
        )}
        {total ? (
          <Pagination page={page} limit={limit} total={total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
    </div>
  )
}
