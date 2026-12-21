// Daily CBR (`/operations/cbr-overview/daily/:recordId`). Ids of the new flow (CBR-…, CL-…) open the live record from the
// CBR Master / Cash Loading Master (the same record page as the registers, with its actions and gates). Older ids
// (`<siteId>-<yyyymmdd>`) open the denomination-wise daily CBR from `/cbr/daily` (dailyStore / saveDaily): edit
// quantities and header fields, locked-day controlled correction, print, previous / next day, denomination search,
// denomination and group filters, CSV export. `?edit=1` opens in edit mode; `?source=report` is view-only.
import { useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { ApiError } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { useReportMode } from '@/hooks/useReportMode'
import { dmy, franchiseeOf, getSite, grp } from '@/data/cbrSites'
import { BANDS, DENOS, GROUPS, amountOf, cbrMaster, dailyForSite, dailyLoader, dailyStore, getDaily, notesOf, reconcile, saveDaily, type DailyCbr, type GroupKey } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import { isFranchiseeSession } from '@/data/cbrApi'
import { kindParam, recordById } from '@/pages/cbr/cashRows'
import { CRISP_SCOPE, Alert, Badge, Button, Card, EmptyState, Field, Input, LinkButton, Loading, Modal, PageHeader, SearchInput, Textarea } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import CashRecordPage from '../cash/CashRecord'
import { registerOf } from '../cash/kinds'
import { day, onSelect } from '../shared'
import { Popover, PrintStyle, reportLink } from './gridTools'

type MetaKey = 'cra' | 'location' | 'bank' | 'indentNo' | 'eodTime'

/** Keyed on the URL id so previous / next day starts with a clean (non-editing) state. */
export default function DailyCbrRoute() {
  const { recordId = '' } = useParams()
  return <DailyCbrPage key={recordId} recordId={recordId} />
}

function DailyCbrPage({ recordId }: { recordId: string }) {
  cbrMaster.store.use()
  clMaster.store.use()
  const cbrLoad = cbrMaster.loader.use()
  const clLoad = clMaster.loader.use()
  const hit = recordById(recordId)
  if (!hit) {
    // a new-flow id while its master is still loading
    if ((/^CBR-/i.test(recordId) && cbrLoad.loading) || (/^CL-/i.test(recordId) && clLoad.loading)) return <Loading label={`Loading ${recordId}…`} />
    return <LegacyDailyCbr recordId={recordId} />
  }
  const back = `/operations/cbr-overview?kind=${kindParam(hit.kind)}&site=${hit.rec.siteId}`
  const base = registerOf(hit.kind === 'CBR' ? 'cbr' : 'cl')
  const reg = { ...base, listPath: back, crumbs: [{ label: hit.kind === 'CBR' ? 'CBR register' : 'Cash loading register', to: base.listPath }, { label: `Datewise ${hit.kind === 'CBR' ? 'CBR' : 'cash loading'}`, to: back }] }
  return <CashRecordPage reg={reg} id={hit.rec.id} />
}

function GroupTable({ groups, d, editing, onQty, denoFilter, hiddenDenos }: { groups: GroupKey[]; d: DailyCbr; editing: boolean; onQty: (g: GroupKey, i: number, v: string) => void; denoFilter: string; hiddenDenos: Set<number> }) {
  const idxs = DENOS.map((_, i) => i).filter((i) => !hiddenDenos.has(DENOS[i]) && (!denoFilter || String(DENOS[i]).includes(denoFilter)))
  const th = 'border-b border-[#dfe5ee] bg-[#f4f6fa] px-3 py-2 text-caption font-bold tracking-wider whitespace-nowrap text-ink-soft uppercase'
  return (
    <div className="scrollbar-thin overflow-x-auto">
      <table className="w-full min-w-[640px] table-fixed border-collapse text-body">
        <colgroup>
          <col className="w-32" />
          {groups.map((g) => [<col key={`${g}q`} />, <col key={`${g}a`} />])}
        </colgroup>
        <thead>
          <tr>
            <th className={`${th} text-left`}>Denomination</th>
            {groups.map((g) => (
              <th key={g} colSpan={2} className={`${th} border-l text-center`}>
                {GROUPS[g]}
              </th>
            ))}
          </tr>
          <tr className="text-caption text-muted">
            <th className="border-b border-line px-3 py-1.5 text-left font-normal">Deno</th>
            {groups.map((g) => [
              <th key={`${g}q`} className="border-b border-l border-line px-3 py-1.5 text-right font-normal">Qty</th>,
              <th key={`${g}a`} className="border-b border-line px-3 py-1.5 text-right font-normal">Amount</th>,
            ])}
          </tr>
        </thead>
        <tbody>
          {idxs.map((i) => (
            <tr key={DENOS[i]} className="border-b border-line">
              <td className="px-3 py-1.5 font-semibold">₹{DENOS[i]}</td>
              {groups.map((g) => {
                const q = d.groups[g][i]
                return [
                  <td key={`${g}q`} className={`border-l border-line px-3 text-right tabular-nums ${editing ? 'bg-brand-50/40 py-1' : 'py-1.5'}`}>
                    {editing ? (
                      <Input aria-label={`${GROUPS[g]} ${DENOS[i]} qty`} inputMode="numeric" className="ml-auto h-7! w-24! text-right" value={q == null ? '' : String(q)} placeholder="—" onChange={onSelect((v) => onQty(g, i, v))} />
                    ) : q == null ? (
                      <span className="text-muted">—</span>
                    ) : (
                      q.toLocaleString('en-IN')
                    )}
                  </td>,
                  <td key={`${g}a`} className="px-3 py-1.5 text-right tabular-nums">
                    {q == null ? <span className="text-muted">—</span> : <span className={q === 0 ? 'text-muted' : ''}>{(q * DENOS[i]).toLocaleString('en-IN')}</span>}
                  </td>,
                ]
              })}
            </tr>
          ))}
          <tr className="bg-brand-50/60 font-semibold">
            <td className="px-3 py-1.5">Total</td>
            {groups.map((g) => {
              const notes = notesOf(d.groups[g])
              return [
                <td key={`${g}q`} className="border-l border-line px-3 py-1.5 text-right tabular-nums">{notes == null ? <span className="text-muted">—</span> : notes.toLocaleString('en-IN')}</td>,
                <td key={`${g}a`} className="px-3 py-1.5 text-right tabular-nums">{amountOf(d.groups[g]).toLocaleString('en-IN')}</td>,
              ]
            })}
          </tr>
        </tbody>
      </table>
    </div>
  )
}

/** Denomination-wise daily CBR (records `<siteId>-<yyyymmdd>`), still reachable from older links. */
function LegacyDailyCbr({ recordId }: { recordId: string }) {
  const { isReport } = useReportMode()
  const [params] = useSearchParams()
  const toast = useToast()
  dailyStore.use()
  const load = dailyLoader.use()
  const saved = getDaily(recordId)
  const [editing, setEditing] = useState(() => !isReport && params.get('edit') === '1' && !!saved)
  const [draft, setDraft] = useState<DailyCbr | null>(() => (!isReport && params.get('edit') === '1' && saved ? saved : null))
  const [busy, setBusy] = useState(false)
  const [deno, setDeno] = useState('')
  const [lockPrompt, setLockPrompt] = useState<{ lockReason: string; reason: string; error: string; busy: boolean } | null>(null)
  const [hiddenDenos, setHiddenDenos] = useState<Set<number>>(new Set())
  const [hiddenGroups, setHiddenGroups] = useState<Set<GroupKey>>(new Set())
  const [panel, setPanel] = useState<'filters' | 'columns' | null>(null)
  const toggle = <T,>(set: (f: (s: Set<T>) => Set<T>) => void, v: T) =>
    set((s) => {
      const n = new Set(s)
      if (n.has(v)) n.delete(v)
      else n.add(v)
      return n
    })

  if (!saved && load.loading) return <Loading label="Loading daily CBR…" />
  if (!saved) return <Navigate to="/operations/cbr-overview" replace />
  const site = getSite(saved.siteId)
  if (!site)
    return (
      <Card className="p-6">
        <EmptyState icon="mapPin" title="Site not in the Site Master" description={`Site ${saved.siteId} is not in the Site Master (yet). Reload once the sites have loaded.`} action={<Button size="sm" variant="secondary" icon="refresh" onClick={() => window.location.reload()}>Reload</Button>} />
      </Card>
    )
  const d = editing && draft ? draft : saved
  const rec = reconcile(d)
  const days = dailyForSite(site.siteId)
  const pos = days.findIndex((x) => x.id === saved.id)
  const prev = days[pos - 1]
  const next = days[pos + 1]
  const fr = franchiseeOf(site)

  const onQty = (g: GroupKey, i: number, v: string) => {
    const clean = v.replace(/\D/g, '')
    setDraft((cur) => {
      const b = cur ?? saved
      const q = [...b.groups[g]]
      q[i] = clean === '' ? null : Number(clean)
      return { ...b, groups: { ...b.groups, [g]: q } }
    })
  }
  const setMeta = (k: MetaKey | 'remarks', v: string) => setDraft((cur) => ({ ...(cur ?? saved), [k]: v }))

  const save = async (correctionReason?: string) => {
    if (!draft) return setEditing(false)
    if (draft.eodTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.eodTime)) return toast.info('EOD time must be HH:MM (24-hour)')
    setBusy(true)
    try {
      await saveDaily(draft, correctionReason)
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.code === 'DAILY_LOCKED' && !isFranchiseeSession()) {
        const lockReason = String((e.details as { reason?: string } | undefined)?.reason ?? 'locked')
        setLockPrompt((p) => ({ lockReason, reason: p?.reason ?? '', error: correctionReason ? e.message : '', busy: false }))
        return
      }
      if (e instanceof ApiError && (e.code === 'STAFF_ENTRY' || e.code === 'DAILY_LOCKED')) {
        toast.error(e.message)
        return
      }
      const msg = e instanceof Error ? e.message : 'Not saved'
      if (lockPrompt) setLockPrompt({ ...lockPrompt, busy: false, error: msg })
      toast.error(`Daily CBR not saved: ${msg}`)
      return
    }
    setBusy(false)
    if (correctionReason) toast.success('Locked day corrected. The reason and the previous values are kept in the correction log.')
    setLockPrompt(null)
    setEditing(false)
    setDraft(null)
    const r = reconcile(draft)
    if (r.diff === 0) toast.success('Daily CBR saved · balanced')
    else toast.info(`Daily CBR saved · difference ₹${grp(r.diff)} flagged`)
  }

  const exportCsv = () => {
    const keys = Object.keys(GROUPS) as GroupKey[]
    downloadCsv(
        `daily-cbr-${d.atmId}-${d.date}`,
        ['Deno', ...keys.flatMap((k) => [`${GROUPS[k]} Qty`, `${GROUPS[k]} Amount`])],
        [
          ...DENOS.map((dn, i) => [String(dn), ...keys.flatMap((k) => { const q = d.groups[k][i]; return [q == null ? '' : String(q), q == null ? '' : String(q * dn)] })]),
          ['Total', ...keys.flatMap((k) => [String(notesOf(d.groups[k]) ?? ''), String(amountOf(d.groups[k]))])],
        ],
      )
  }

  const meta: { label: string; value: string; key?: MetaKey }[][] = [
    [
      { label: 'Date', value: day(d.date) },
      { label: 'CRA', value: d.cra, key: 'cra' },
      { label: 'Location', value: d.location, key: 'location' },
      { label: 'Bank', value: d.bank, key: 'bank' },
    ],
    [
      { label: 'Sr. no.', value: d.srNo },
      { label: "ATM's location", value: d.atmLocation },
      { label: 'ATM ID', value: d.atmId },
      { label: 'Indent / order number', value: d.indentNo, key: 'indentNo' },
      { label: 'EOD time', value: d.eodTime, key: 'eodTime' },
    ],
  ]
  const dayLink = (x?: DailyCbr) => (x ? reportLink(`/operations/cbr-overview/daily/${x.id}`, isReport) : '#')
  const navBtn = (x: DailyCbr | undefined, label: string, icon: string) =>
    x && !editing ? (
      <LinkButton to={dayLink(x)} variant="secondary" size="sm" icon={icon} aria-label={label} title={label} />
    ) : (
      <Button variant="secondary" size="sm" icon={icon} disabled aria-label={label} title={label} />
    )

  return (
    <div data-crisp-page className={`flex flex-col gap-3 pb-8 ${CRISP_SCOPE}`}>
      <PrintStyle landscape />
      <div className="no-print">
        <PageHeader info="Denomination-wise cash movements, balances and switch counter for the selected record."
          title="Daily CBR"
          breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'Datewise CBR', to: reportLink(`/operations/cbr-overview?site=${site.siteId}`, isReport) }]}
          meta={
            <>
              <Badge>{d.atmId}</Badge>
              <Badge>{day(d.date)}</Badge>
              {isReport ? <Badge tone="info">View-only report</Badge> : null}
            </>
          }
          actions={
            <>
              {navBtn(prev, 'Previous day', 'chevronLeft')}
              {navBtn(next, 'Next day', 'chevronRight')}
              {editing ? (
                <>
                  <Button variant="danger-outline" icon="x" size="sm" onClick={() => { setEditing(false); setDraft(null) }}>
                    Cancel
                  </Button>
                  <Button size="sm" icon="check" loading={busy && !lockPrompt} onClick={() => void save()}>
                    Save
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="secondary" size="sm" icon="printer" onClick={() => window.print()}>
                    Print report
                  </Button>
                  {!isReport ? (
                    <Button variant="edit-outline" size="sm" icon="edit" onClick={() => { setDraft(saved); setEditing(true) }}>
                      Edit
                    </Button>
                  ) : null}
                </>
              )}
            </>
          }
        />
        <Card>
          <div className="flex flex-wrap items-start gap-x-8 gap-y-3 px-4 py-3">
            {[
              { label: 'Selected date record', value: day(d.date) },
              { label: 'Site ID', value: site.siteId },
              { label: 'Name of franchisee', value: `${fr.name} · ${site.franchiseId}` },
              { label: 'Site location', value: `${site.location}, ${site.city}` },
              { label: 'Model', value: site.model },
            ].map((i) => (
              <div key={i.label} className="min-w-0 sm:min-w-36">
                <div className="text-caption text-muted">{i.label}</div>
                <div className="mt-0.5 text-body font-medium break-words text-ink">{i.value}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Alert tone={rec.diff === 0 ? 'info' : 'error'} title={`Daily CBR detail · ${rec.diff === 0 ? 'Reconciled to the consolidated record' : `Not reconciled · difference ₹${grp(rec.diff)}`}`}>
        Opening {grp(amountOf(d.groups.opening))} − Dispensed {grp(amountOf(d.groups.dispensed))} − Purge {grp(amountOf(d.groups.purge))} + Replenishment {grp(amountOf(d.groups.replenishment))} + Overage{' '}
        {grp(amountOf(d.groups.overage))} − Shortage {grp(amountOf(d.groups.shortage))} = <b>{grp(rec.expected)}</b> vs Closing <b>{grp(rec.closing)}</b>
        {editing ? ' · Updates live as you edit' : ''}
      </Alert>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
          <div>
            <h2 className="text-title font-semibold tracking-tight text-ink">MONEY SPOT ATM DAILY CBR</h2>
            <p className="mt-0.5 text-label text-muted">
              Daily detail report · all cash movement and balance fields · {d.atmId} · {day(d.date)}
              {d.updatedBy ? ` · Edited by ${d.updatedBy}` : ''}
            </p>
          </div>
          <Badge tone={editing ? 'warning' : 'info'}>{editing ? 'Editing · quantities are editable' : 'Source values preserved'}</Badge>
        </div>

        {meta.map((row, ri) => (
          <div key={ri} className={`grid grid-cols-2 gap-4 border-t border-line px-4 py-3 ${ri === 0 ? 'bg-sunken/60 md:grid-cols-4' : 'md:grid-cols-5'}`}>
            {row.map((m) => (
              <div key={m.label} className="min-w-0">
                <div className="text-caption text-muted">{m.label}</div>
                {editing && m.key ? (
                  <Input aria-label={m.label} className="mt-1" value={m.value} placeholder={m.key === 'eodTime' ? 'HH:MM' : ''} onChange={onSelect((v) => setMeta(m.key!, v))} />
                ) : (
                  <div className="mt-0.5 truncate text-body font-medium">{m.value || <span className="text-muted">—</span>}</div>
                )}
              </div>
            ))}
          </div>
        ))}

        <div className="no-print flex flex-wrap items-center gap-2 border-t border-line px-3 py-2">
          <span className="text-body font-semibold">Daily CBR register</span>
          <span className="text-caption text-muted">1 ATM · 5 denominations</span>
          <SearchInput className="w-full sm:w-56" value={deno} onChange={(v: string) => setDeno(v.replace(/\D/g, ''))} placeholder="Search denomination" aria-label="Search denomination" />
          <div className="relative ml-auto flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" icon="filter" onClick={() => setPanel(panel === 'filters' ? null : 'filters')}>
              Denominations{hiddenDenos.size ? ` · ${hiddenDenos.size} hidden` : ''}
            </Button>
            <Button variant="secondary" size="sm" icon="layers" onClick={() => setPanel(panel === 'columns' ? null : 'columns')}>
              Groups{hiddenGroups.size ? ` · ${hiddenGroups.size} hidden` : ''}
            </Button>
            <Button variant="secondary" size="sm" icon="download" onClick={exportCsv}>
              Export CSV
            </Button>
            <Popover
              open={!!panel}
              onClose={() => setPanel(null)}
              footer={
                <Button icon="eye" size="sm" variant="secondary" onClick={() => (panel === 'filters' ? setHiddenDenos(new Set()) : setHiddenGroups(new Set()))}>
                  Show all
                </Button>
              }
            >
              <div className="mb-1.5 text-caption text-muted">{panel === 'filters' ? 'Show denominations' : 'Show balance groups'}</div>
              {panel === 'filters'
                ? DENOS.map((dn) => (
                    <label key={dn} className="flex items-center gap-2 rounded px-1.5 py-1 text-body hover:bg-sunken">
                      <input type="checkbox" checked={!hiddenDenos.has(dn)} onChange={() => toggle(setHiddenDenos, dn)} />₹{dn}
                    </label>
                  ))
                : (Object.keys(GROUPS) as GroupKey[]).map((g) => (
                    <label key={g} className="flex items-center gap-2 rounded px-1.5 py-1 text-body hover:bg-sunken">
                      <input type="checkbox" checked={!hiddenGroups.has(g)} onChange={() => toggle(setHiddenGroups, g)} />
                      {GROUPS[g]}
                    </label>
                  ))}
            </Popover>
          </div>
        </div>

        {BANDS.slice(0, 2).map((b) => (
          <div key={b.title}>
            <div className="flex flex-wrap justify-between gap-2 border-t border-line bg-brand-50/60 px-4 py-1.5 text-caption">
              <span className="font-semibold text-brand-700">{b.title}</span>
              <span className="text-muted">Same ATM · Sr. no. {d.srNo} · five denominations + total</span>
            </div>
            {b.groups.some((g) => !hiddenGroups.has(g)) ? <GroupTable groups={b.groups.filter((g) => !hiddenGroups.has(g))} d={d} editing={editing} onQty={onQty} denoFilter={deno} hiddenDenos={hiddenDenos} /> : null}
          </div>
        ))}

        <div className="grid border-t border-line lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="border-line lg:border-r">
            <div className="bg-brand-50/60 px-4 py-1.5 text-caption font-semibold text-brand-700">Switch counter</div>
            {!hiddenGroups.has('switch') ? <GroupTable groups={['switch']} d={d} editing={editing} onQty={onQty} denoFilter={deno} hiddenDenos={hiddenDenos} /> : null}
          </div>
          <div>
            <div className="bg-brand-50/60 px-4 py-1.5 text-caption font-semibold text-brand-700">Remarks</div>
            <div className="p-4 text-body">
              {editing ? (
                <Field label="Remarks">
                  <Textarea rows={4} value={d.remarks} onChange={onSelect((v) => setMeta('remarks', v))} placeholder="Add remarks for this ATM" />
                </Field>
              ) : d.remarks ? (
                <p className="text-ink">{d.remarks}</p>
              ) : (
                <p className="text-muted">No remarks supplied for ATM sr. no. {d.srNo}.</p>
              )}
              <div className="mt-4 font-semibold">Reading this report</div>
              <p className="mt-1 text-label text-muted">Qty and Amount are shown separately for each balance group. Denominations repeat across bands for continuity; these are not additional ATM records.</p>
              <p className="mt-1.5 text-label text-muted">
                — is a blank source cell, not zero. Amount = denomination × qty and the Total row is calculated. The switch counter is the host's expected balance (it does not know about overage / shortage found at the EOD count).
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap justify-between gap-2 border-t border-line bg-sunken/60 px-4 py-2 text-caption text-muted">
          <span>
            Opening total {grp(amountOf(d.groups.opening))} · Closing total {grp(amountOf(d.groups.closing))}
          </span>
          <span>Site-level report · {site.siteId}</span>
        </div>
      </Card>
      <p className="no-print text-caption text-muted">
        <Link to={reportLink(`/operations/cbr-overview?site=${site.siteId}`, isReport)} className="inline-flex items-center gap-1 text-brand-700 hover:underline">
          <Icon name="arrowLeft" size={12} /> Back to datewise CBR
        </Link>{' '}
        · Record {dmy(d.date)} · {d.id}
      </p>

      {lockPrompt ? (
        <Modal
          open
          title="This day is locked"
          description={`Daily CBR ${d.atmId} · ${day(d.date)} is locked (${lockPrompt.lockReason}). Save it as a controlled correction: the reason and the previous values are kept.`}
          onClose={() => setLockPrompt(null)}
          footer={
            <>
              <Button variant="danger-outline" icon="x" onClick={() => setLockPrompt(null)}>
                Cancel
              </Button>
              <Button icon="check"
                loading={lockPrompt.busy}
                onClick={() => {
                  const r = lockPrompt.reason.trim()
                  if (r.length < 5) return setLockPrompt({ ...lockPrompt, error: 'Give the correction reason (at least 5 characters).' })
                  setLockPrompt({ ...lockPrompt, busy: true, error: '' })
                  void save(r)
                }}
              >
                Save correction
              </Button>
            </>
          }
        >
          <Field label="Correction reason" required error={lockPrompt.error || undefined}>
            <Textarea rows={3} maxLength={300} value={lockPrompt.reason} onChange={onSelect((v) => setLockPrompt({ ...lockPrompt, reason: v, error: '' }))} />
          </Field>
        </Modal>
      ) : null}
    </div>
  )
}
