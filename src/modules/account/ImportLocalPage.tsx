// User › Import browser-only data (/user/import-local): one-time import of items the earlier screens kept only in this
// browser's localStorage. Lists what exists here per kind with counts; "Import to server" posts each item through the
// existing create endpoints (awaited one by one) and shows imported / skipped / failed with the reasons. Imported and
// already-on-server items are marked, not deleted; "Clear imported local data" removes them after a confirmation.
// Logic: ./localImport.ts.
import { useMemo, useState } from 'react'
import { apiEnabled } from '@/lib/api'
import { Alert, Badge, Button, Card, CardHeader, ConfirmDialog, DataTable, PageHeader } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { KINDS, NOTHING_STORED, markResults, readMarks, unmark, type ItemResult, type Kind } from './localImport'

const TONE: Record<ItemResult['outcome'], string> = { imported: 'success', skipped: 'neutral', failed: 'danger' }
const LABEL: Record<ItemResult['outcome'], string> = { imported: 'Imported', skipped: 'Already on server / skipped', failed: 'Failed' }

export default function ImportLocalPage() {
  // bump to re-read the browser stores and marks after an import or a clear
  const [rev, setRev] = useState(0)
  const scans = useMemo(() => {
    void rev
    const marks = readMarks()
    return KINDS.map((k) => {
      let items: ReturnType<Kind['scan']> = []
      let error: string | null = null
      try {
        items = k.scan()
      } catch (e) {
        error = e instanceof Error ? e.message : 'Could not read this browser store'
      }
      const m = marks[k.id] ?? {}
      return {
        kind: k,
        items,
        error,
        marks: m,
        imported: items.filter((i) => m[i.key]?.outcome === 'imported').length,
        onServer: items.filter((i) => m[i.key]?.outcome === 'skipped').length,
      }
    })
  }, [rev])
  const total = scans.reduce((s, x) => s + x.items.length, 0)
  const left = scans.reduce((s, x) => s + x.items.length - x.imported - x.onServer, 0)

  return (
    <div className="space-y-3">
      <PageHeader
        title="Import browser-only data"
        breadcrumbs={[
          { label: 'User', to: '/user' },
          { label: 'My account', to: '/user/my-account' },
          { label: 'Import browser-only data' },
        ]}
      />
      <Alert tone="info" title="One-time import">
        Before these screens saved to the server, they kept what you entered only in this browser. That data is not visible to anyone else,
        and not on this screen&apos;s server views. Import each kind below: every item is sent through the normal server endpoint (with its
        usual permission checks), anything the server already has is skipped, and nothing is deleted from this browser until you choose{' '}
        <b>Clear imported local data</b>.
      </Alert>
      {!apiEnabled ? (
        <Alert tone="warning" title="No server connected">
          This build runs without a backend (local demo), so there is nowhere to import to. The browser data below is what the demo screens
          use.
        </Alert>
      ) : null}
      <p className="text-body text-ink-soft">
        Found <b>{total}</b> item(s) in this browser; <b>{left}</b> not imported yet.
      </p>
      {scans.map((s) => (
        <KindCard key={s.kind.id} scan={s} onChanged={() => setRev((n) => n + 1)} />
      ))}
      <Card>
        <CardHeader title="Checked, nothing to import" icon="info" />
        <ul className="space-y-1.5 px-4 py-3 text-body text-ink-soft">
          {NOTHING_STORED.map((n) => (
            <li key={n.title}>
              <b className="text-ink">{n.title}:</b> {n.reason}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}

type Scan = {
  kind: Kind
  items: ReturnType<Kind['scan']>
  error: string | null
  marks: Record<string, { outcome: 'imported' | 'skipped'; reason: string }>
  imported: number
  onServer: number
}

function KindCard({ scan, onChanged }: { scan: Scan; onChanged: () => void }) {
  const toast = useToast()
  const { kind, items, marks } = scan
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null)
  const [results, setResults] = useState<ItemResult[] | null>(null)
  const [confirm, setConfirm] = useState(false)
  const pending = items.filter((i) => !marks[i.key])
  const cleared = items.filter((i) => marks[i.key])

  const importAll = async () => {
    if (busy || !pending.length) return
    setBusy({ done: 0, total: pending.length })
    const out = await kind.run(pending, (done, total) => setBusy({ done, total }))
    markResults(kind.id, out)
    setBusy(null)
    setResults(out)
    onChanged()
    const n = (o: ItemResult['outcome']) => out.filter((r) => r.outcome === o).length
    if (n('failed'))
      toast.error(`${kind.title}: ${n('failed')} failed`, `${n('imported')} imported, ${n('skipped')} skipped. See the reasons below.`)
    else toast.success(`${kind.title}: done`, `${n('imported')} imported, ${n('skipped')} skipped.`)
  }

  const clear = () => {
    const keys = cleared.map((i) => i.key)
    try {
      kind.clear(keys)
      unmark(kind.id, keys)
      toast.success('Local copy cleared', `${keys.length} item(s) removed from this browser.`)
    } catch (e) {
      toast.error('Could not clear the local copy', e instanceof Error ? e.message : undefined)
    }
    setConfirm(false)
    setResults(null)
    onChanged()
  }

  const counts = results
    ? (['imported', 'skipped', 'failed'] as const).map((o) => [o, results.filter((r) => r.outcome === o).length] as const)
    : null
  // the table: last run's results first, otherwise the items with their mark
  const rows: ItemResult[] =
    results ??
    items.map((i) => ({ key: i.key, label: i.label, outcome: marks[i.key]?.outcome ?? 'failed', reason: marks[i.key]?.reason ?? '' }))
  const detail = new Map(items.map((i) => [i.key, i.detail ?? '']))

  return (
    <Card>
      <CardHeader
        title={kind.title}
        description={kind.description}
        icon="database"
        action={
          <Badge tone={items.length ? (pending.length ? 'warning' : 'success') : 'neutral'}>
            {items.length ? `${items.length} in this browser` : 'Nothing stored'}
          </Badge>
        }
      />
      <div className="space-y-3 px-4 py-3">
        <p className="text-caption text-muted">
          Browser store: <span className="font-mono">{kind.sources.join(', ')}</span>
        </p>
        {scan.error ? <Alert tone="error">Could not read the browser store: {scan.error}</Alert> : null}
        {items.length ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-label">
              <Badge tone="warning">{pending.length} not imported</Badge>
              <Badge tone="success">{scan.imported} imported</Badge>
              <Badge>{scan.onServer} already on server</Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button icon="send" loading={!!busy} disabled={!apiEnabled || !!busy || !pending.length} onClick={() => void importAll()}>
                {busy ? `Importing ${busy.done} / ${busy.total}…` : `Import to server (${pending.length})`}
              </Button>
              <Button variant="secondary" icon="trash" disabled={!!busy || !cleared.length} onClick={() => setConfirm(true)}>
                Clear imported local data ({cleared.length})
              </Button>
            </div>
            {counts ? <p className="text-body text-ink-soft">Last run: {counts.map(([o, n]) => `${n} ${o}`).join(', ')}.</p> : null}
            <DataTable
              columns={[
                { key: 'i', header: 'Item', cell: (r: ItemResult) => <span className="font-medium text-ink">{r.label}</span> },
                { key: 'd', header: 'Details', cell: (r: ItemResult) => <span className="text-muted">{detail.get(r.key) || '—'}</span> },
                {
                  key: 's',
                  header: results ? 'Result' : 'Status',
                  cell: (r: ItemResult) =>
                    results || marks[r.key] ? (
                      <Badge tone={TONE[r.outcome]}>{LABEL[r.outcome]}</Badge>
                    ) : (
                      <Badge tone="warning">Not imported</Badge>
                    ),
                },
                { key: 'r', header: 'Reason', cell: (r: ItemResult) => <span className="text-label">{r.reason || '—'}</span> },
              ]}
              rows={rows.slice(0, 300)}
              rowKey={(r: ItemResult) => r.key}
              minWidth={640}
            />
            {rows.length > 300 ? <p className="text-caption text-muted">Showing the first 300 of {rows.length}.</p> : null}
          </>
        ) : (
          <p className="text-body text-muted">Nothing of this kind is stored in this browser.</p>
        )}
      </div>
      <ConfirmDialog
        open={confirm}
        title="Clear imported local data?"
        description={`${cleared.length} item(s) of "${kind.title}" that are already on the server (imported or found there) will be removed from this browser. The server copies are not touched. Items not imported yet stay.`}
        confirmLabel="Clear local copy"
        onConfirm={clear}
        onClose={() => setConfirm(false)}
      />
    </Card>
  )
}
