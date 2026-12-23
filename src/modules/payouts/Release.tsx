// Release & UTR for an approved payout run (same rules as the current Release panel):
// release to the bank, single and bulk UTR entry, mark reconciled, line hold (maker) and hold release (checker),
// mark failed with a reason and the second-user failure confirmation; segregation-of-duties warnings.
import { useState } from 'react'
import { can } from '@/lib/rbac'
import { useAccess, ownEntryOk } from '@/lib/access'
import { isReportView } from '@/lib/reportView'
import { apiEnabled } from '@/lib/api'
import { getSession, currentUserName } from '@/lib/auth'
import { usePayout, type PayoutBatch, type PayoutLine } from '@/data/payout'
import {
  UTR_RE,
  confirmFailure,
  effNet,
  holdLines,
  isOwnAdjustment,
  releaseOf,
  setRelease,
  unholdLines,
  useExt,
  type PayState,
  type UtrState,
} from './monthly/lib'
import { isServerId } from '@/data/payoutApi'
import { toast } from '@/lib/toast'
import { StatusBadge } from '@/ds/StatusBadge'
import { Alert, Badge, Button, Card, CardHeader, DataTable, Field, Input, LinkButton, Modal, Pagination, Select, Textarea } from '@/ds/ui'
import { dateOnly, inr, today, toneOf, type InputEvent } from './shared'
import { bankStatus, confirmLineFailure, lineHold, releaseRun, type BankResult } from './actions'
import { payoutDebitAccounts, useCompanySettings } from '@/modules/finance/company'

const PAY: PayState[] = ['Ready', 'Released', 'Failed', 'On Hold']
const UTR: UtrState[] = ['Pending', 'Paid', 'Reconciled']
type ReasonBox = { reason: string; error: string; busy?: boolean }

export function ReleaseCard({ batch }: { batch: PayoutBatch }) {
  const { lines: all } = usePayout()
  const ext = useExt()
  const lines = all.filter((l) => l.batchId === batch.id)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [utrDraft, setUtrDraft] = useState<Record<string, string>>({})
  const [bulk, setBulk] = useState<{ text: string; error: string } | null>(null)
  const [failOpen, setFailOpen] = useState<ReasonBox | null>(null)
  const [holdOpen, setHoldOpen] = useState<ReasonBox | null>(null)
  const [confirmFor, setConfirmFor] = useState<{ line: PayoutLine; reason: string; error: string; busy?: boolean } | null>(null)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(25)
  const company = useCompanySettings().settings
  // RBAC phase 6: release = chain finance.payouts.batch · Release (legacy / shadow → can('Edit'), unchanged)
  const { canChain } = useAccess()
  const canRelease = canChain('finance.payouts.batch', 'Release', () => can('Edit')) && batch.status !== 'On Hold'

  // MIS & Reports shows the payments only: no release, UTR or hold step (client 23.12.2026)
  const report = isReportView()
  const editable = can('Edit') && batch.status !== 'On Hold'
  const rel = (l: PayoutLine) => releaseOf(l, batch, ext)
  const rows = lines.slice((page - 1) * limit, page * limit)
  const selected = lines.filter((l) => sel.has(l.id))
  const pool = selected.length ? selected : lines
  const count = (f: (l: PayoutLine) => string) => lines.reduce<Record<string, number>>((m, l) => ({ ...m, [f(l)]: (m[f(l)] ?? 0) + 1 }), {})
  const pays = count((l) => rel(l).pay)
  const utrs = count((l) => rel(l).utrStatus)
  const me = getSession()?.userId ?? currentUserName()

  // Segregation of duties (the server enforces it): the run's maker / submitter and anyone who requested an
  // adjustment on one of its lines cannot release it.
  const meta = ext.meta[batch.id]
  const batchAdjs = ext.adjustments.filter((a) => a.batchId === batch.id)
  const isMaker = ownEntryOk('finance.payouts.batch')
    ? false
    : apiEnabled
      ? !!getSession()?.userId && (meta?.makerId === getSession()?.userId || meta?.submittedBy === getSession()?.userId)
      : batch.maker === currentUserName()
  const isAdjuster = batchAdjs.some((a) => a.status !== 'Rejected' && isOwnAdjustment(a))
  const pendingAdjLines = new Set(batchAdjs.filter((a) => a.status === 'Pending').map((a) => a.lineId)).size

  const failFilter = (l: PayoutLine) => rel(l).pay === 'Released' && rel(l).utrStatus !== 'Reconciled'
  const holdFilter = (l: PayoutLine) => rel(l).pay === 'Ready' || rel(l).pay === 'Failed'

  // API mode: every action calls the server and waits for its answer (actions.ts); success is shown only then, the
  // server's message otherwise, and the store is reloaded. Without an API the local functions run as before.
  const [busy, setBusy] = useState<string | null>(null)
  const [relOpen, setRelOpen] = useState<{ mode: 'NEFT' | 'RTGS' | 'IMPS'; account: string; date: string; error: string } | null>(null)
  const debitAccounts = payoutDebitAccounts(company)
  const serverLines = (ls: PayoutLine[]) => ls.filter((l) => isServerId(l.id))
  const sendStatus = async (name: string, results: BankResult[], done: string, onFail?: (e: string) => void) => {
    if (!results.length) {
      toast('None of these lines is saved on the server yet. Reload the page and try again.', 'error')
      return false
    }
    setBusy(name)
    const out = await bankStatus(batch, results)
    setBusy(null)
    if (out.ok) toast(done)
    else if (onFail) onFail(out.error)
    else toast(out.error, 'error')
    return out.ok
  }

  const openRelease = () => {
    if (!lines.some((l) => rel(l).pay === 'Ready')) return toast('No ready lines to release.', 'error')
    const saved =
      batch.bankAccount && debitAccounts.some((a) => a.value === batch.bankAccount) ? batch.bankAccount : (debitAccounts[0]?.value ?? '')
    setRelOpen({
      mode: (['NEFT', 'RTGS', 'IMPS'] as const).find((m) => m === batch.paymentMode) ?? 'NEFT',
      account: saved,
      date: today(),
      error: '',
    })
  }
  const doRelease = async () => {
    if (!relOpen || busy) return
    if (!relOpen.account)
      return setRelOpen({ ...relOpen, error: 'Choose the company account to pay from. Add one in Finance › Company settings.' })
    if (!apiEnabled) {
      const target = pool.filter((l) => rel(l).pay === 'Ready')
      if (!target.length) return setRelOpen({ ...relOpen, error: 'No ready lines to release.' })
      setRelease(batch, target, (r) => ({ ...r, pay: 'Released', utrStatus: r.utr ? 'Paid' : 'Pending' }), 'Payment released')
      setSel(new Set())
      setRelOpen(null)
      return toast(`Payment released: ${target.length} line(s)`)
    }
    setBusy('release')
    const out = await releaseRun(batch, { paymentMode: relOpen.mode, debitAccount: relOpen.account, valueDate: relOpen.date || undefined })
    setBusy(null)
    if (!out.ok) return setRelOpen((x) => x && { ...x, error: out.error })
    setRelOpen(null)
    setSel(new Set())
    toast(
      `Released ${out.data.count} line(s) to the bank${out.data.held ? ` · ${out.data.held} held (account / negative net / pending adjustment / manual hold)` : ''}`,
      out.data.held ? 'info' : 'success',
    )
  }
  const reconcile = async () => {
    const target = pool.filter((l) => rel(l).utrStatus === 'Paid')
    if (!target.length) return toast('No paid lines (with a UTR) to reconcile.', 'error')
    if (!apiEnabled) {
      setRelease(batch, target, (r) => ({ ...r, utrStatus: 'Reconciled' }), 'UTR reconciled')
      setSel(new Set())
      return toast(`UTR reconciled: ${target.length} line(s)`)
    }
    const results = serverLines(target).flatMap((l): BankResult[] =>
      rel(l).utr ? [{ ref: l.id, status: 'Credited', utr: rel(l).utr }] : [],
    )
    if (await sendStatus('reconcile', results, `UTR reconciled: ${results.length} line(s)`)) setSel(new Set())
  }
  const markFailed = async () => {
    if (!failOpen || busy) return
    if (failOpen.reason.trim().length < 3)
      return setFailOpen({ ...failOpen, error: 'Give the reason, for example the bank’s return reason.' })
    const target = pool.filter(failFilter)
    if (!target.length) {
      setFailOpen(null)
      return toast('Choose released lines without a reconciled UTR. A credited line can never be marked failed.', 'error')
    }
    const reason = failOpen.reason.trim()
    const done = `${target.length} line(s) marked failed. Another user must confirm before they are released again.`
    if (!apiEnabled) {
      setRelease(
        batch,
        target,
        (r) => ({ ...r, pay: 'Failed', utrStatus: 'Pending', utr: undefined, failReason: reason, failSource: 'Manual', failMarkedBy: me }),
        'Payment failed',
      )
      setSel(new Set())
      setFailOpen(null)
      return toast(done, 'info')
    }
    const ok = await sendStatus(
      'fail',
      serverLines(target).map((l) => ({ ref: l.id, status: 'Failed' as const, reason })),
      done,
      (e) => setFailOpen((x) => x && { ...x, error: e }),
    )
    if (ok) {
      setSel(new Set())
      setFailOpen(null)
    }
  }
  const doConfirm = async () => {
    if (!confirmFor || confirmFor.busy) return
    if (confirmFor.reason.trim().length < 3)
      return setConfirmFor({ ...confirmFor, error: 'Give the confirmation note (at least 3 characters).' })
    setConfirmFor({ ...confirmFor, busy: true })
    const out = apiEnabled
      ? await confirmLineFailure(batch, confirmFor.line, confirmFor.reason)
      : { ok: await confirmFailure(batch, confirmFor.line, confirmFor.reason), error: '' }
    if (out.ok) {
      toast(`Failure confirmed for ${confirmFor.line.atmId}. The line is sent again on the next release.`)
      setConfirmFor(null)
    } else setConfirmFor((c) => c && { ...c, busy: false, error: 'error' in out ? out.error : 'Not confirmed' })
  }
  const doHold = async () => {
    if (!holdOpen || holdOpen.busy) return
    if (holdOpen.reason.trim().length < 3) return setHoldOpen({ ...holdOpen, error: 'Give a reason of at least 3 characters.' })
    const target = pool.filter(holdFilter)
    if (!target.length) {
      setHoldOpen(null)
      return toast('Only ready or failed lines can be held.', 'error')
    }
    setHoldOpen({ ...holdOpen, busy: true })
    if (!apiEnabled) {
      const n = await holdLines(batch, target, holdOpen.reason)
      setHoldOpen(null)
      setSel(new Set())
      if (n) toast(`Payment held for ${n} line(s)`)
      return
    }
    const out = await lineHold(
      batch,
      serverLines(target).map((l) => l.id),
      'hold',
      holdOpen.reason,
    )
    if (out.errors.length && !out.done) return setHoldOpen((x) => x && { ...x, busy: false, error: out.errors[0] })
    setHoldOpen(null)
    setSel(new Set())
    if (out.done) toast(`Payment held for ${out.done} line(s)`)
    if (out.errors.length) toast(`Hold failed for ${out.errors.length} of ${target.length} line(s): ${out.errors[0]}`, 'error')
  }
  const backToReady = async () => {
    // API mode: only manual holds can be lifted here; system holds clear when their cause is resolved.
    const held = pool.filter((l) => rel(l).pay === 'On Hold' && (!apiEnabled || rel(l).manualHold))
    const failed = pool.filter((l) => rel(l).pay === 'Failed')
    if (!held.length && !failed.length) {
      const sysHeld = pool.some((l) => rel(l).pay === 'On Hold')
      return toast(
        sysHeld
          ? 'These lines are held by the system, not by a person. They clear when the cause is resolved.'
          : 'No failed or held lines.',
        'error',
      )
    }
    setSel(new Set())
    if (failed.length) {
      // the server has no "back to ready" for a failed line: a second user confirms the failure instead
      if (apiEnabled)
        toast(`${failed.length} failed line(s) return to ready only when another user confirms the failure (“Confirm failure”).`, 'error')
      else {
        setRelease(batch, failed, (r) => ({ ...r, pay: 'Ready' }), 'Back to Ready')
        toast(`Back to ready: ${failed.length} line(s)`)
      }
    }
    if (held.length) {
      if (!apiEnabled) {
        const n = await unholdLines(batch, held)
        if (n) toast(`Hold released for ${n} line(s)`)
        return
      }
      setBusy('unhold')
      const out = await lineHold(
        batch,
        serverLines(held).map((l) => l.id),
        'unhold',
      )
      setBusy(null)
      if (out.done) toast(`Hold released for ${out.done} line(s)`)
      if (out.errors.length) toast(`Hold release failed for ${out.errors.length} of ${held.length} line(s): ${out.errors[0]}`, 'error')
    }
  }
  const saveUtr = async (l: PayoutLine) => {
    const u = (utrDraft[l.id] ?? '').trim().toUpperCase()
    if (!UTR_RE.test(u)) return toast('A UTR is 8 to 22 letters or digits.', 'error')
    const clear = () =>
      setUtrDraft((d) => {
        const n = { ...d }
        delete n[l.id]
        return n
      })
    if (!apiEnabled) {
      setRelease(batch, [l], (r) => ({ ...r, utr: u, utrStatus: 'Paid', paidDate: r.paidDate ?? today() }), 'UTR entered')
      clear()
      return toast(`UTR saved for ${l.atmId}`)
    }
    if (
      await sendStatus(
        `utr:${l.id}`,
        serverLines([l]).map((x) => ({ ref: x.id, status: 'Credited' as const, utr: u })),
        `UTR saved for ${l.atmId}`,
      )
    )
      clear()
  }
  const applyBulk = async () => {
    if (!bulk || busy) return
    const byAtm = new Map(lines.map((l) => [l.atmId.toUpperCase(), l]))
    const ok: { l: PayoutLine; utr: string }[] = []
    const bad: string[] = []
    bulk.text
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((s, i) => {
        const [atm, utr] = s.split(/[,\t;]\s*|\s+/)
        const l = byAtm.get((atm ?? '').toUpperCase())
        const u = (utr ?? '').toUpperCase()
        if (!l) bad.push(`line ${i + 1}: ATM ${atm} is not in this run`)
        else if (rel(l).pay !== 'Released') bad.push(`line ${i + 1}: ${atm} is not released`)
        else if (!UTR_RE.test(u)) bad.push(`line ${i + 1}: the UTR is not valid`)
        else ok.push({ l, utr: u })
      })
    if (!ok.length) return setBulk({ ...bulk, error: bad[0] ?? 'Nothing to apply.' })
    const done = `${ok.length} UTR(s) applied${bad.length ? `, ${bad.length} skipped (${bad.slice(0, 2).join('; ')})` : ''}`
    if (!apiEnabled) {
      const map = new Map(ok.map((o) => [o.l.id, o.utr]))
      setRelease(
        batch,
        ok.map((o) => o.l),
        (r, l) => ({ ...r, utr: map.get(l.id), utrStatus: 'Paid', paidDate: r.paidDate ?? today() }),
        'Bulk UTR upload',
      )
      setBulk(null)
      return toast(done, bad.length ? 'info' : 'success')
    }
    const results = ok.filter((o) => isServerId(o.l.id)).map((o) => ({ ref: o.l.id, status: 'Credited' as const, utr: o.utr }))
    if (await sendStatus('bulk', results, done, (e) => setBulk((b) => b && { ...b, error: e }))) setBulk(null)
  }
  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const allOnPage = rows.length > 0 && rows.every((l) => sel.has(l.id))

  return (
    <div className="space-y-3">
      {batch.status === 'On Hold' ? <Alert tone="warning">The run is on hold. Release the hold to continue payment.</Alert> : null}
      {isMaker || isAdjuster ? (
        <Alert tone="error" title="You cannot release this run">
          {isMaker ? 'You created or submitted it' : 'You requested an adjustment on one of its lines'}, so another checker must release it
          (segregation of duties). The server refuses the release from you.
        </Alert>
      ) : null}
      {pendingAdjLines > 0 ? (
        <Alert tone="warning">
          {pendingAdjLines} line(s) have an adjustment waiting for approval. They are held, not released, until the adjustment is approved
          or rejected.
        </Alert>
      ) : null}

      <Card className="flex h-[65vh] min-h-80 flex-col overflow-hidden">
        <CardHeader
          title="Release & UTR"
          icon="banknote"
          description={
            report ? undefined : selected.length ? `${selected.length} selected` : 'Actions apply to every line when none is selected'
          }
        />
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line px-4 py-2">
          {PAY.map((p) => (
            <Badge key={p} tone={toneOf(p)}>
              {p === 'On Hold' ? 'On hold' : p}: {pays[p] ?? 0}
            </Badge>
          ))}
          <span className="mx-1 h-4 w-px bg-line" aria-hidden="true" />
          {UTR.map((u) => (
            <Badge key={u} tone={toneOf(u)}>
              UTR {u.toLowerCase()}: {utrs[u] ?? 0}
            </Badge>
          ))}
        </div>
        {report ? null : (
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2">
            <Button size="sm" icon="send" disabled={!canRelease} loading={busy === 'release'} onClick={openRelease}>
              Release to bank
            </Button>
            <Button size="sm" variant="secondary" icon="listChecks" disabled={!editable} onClick={() => setBulk({ text: '', error: '' })}>
              Bulk UTR
            </Button>
            <Button
              size="sm"
              variant="success-outline"
              icon="checkCircle"
              disabled={!editable}
              loading={busy === 'reconcile'}
              onClick={() => void reconcile()}
            >
              Mark reconciled
            </Button>
            <Button size="sm" variant="secondary" icon="pause" disabled={!editable} onClick={() => setHoldOpen({ reason: '', error: '' })}>
              Hold
            </Button>
            <Button
              size="sm"
              variant="danger-outline"
              icon="ban"
              disabled={!editable}
              onClick={() => setFailOpen({ reason: '', error: '' })}
            >
              Mark failed
            </Button>
            <Button
              size="sm"
              variant="edit-outline"
              icon="refresh"
              disabled={batch.status === 'On Hold' || !(can('Edit') || can('Approve'))}
              title="Lifting a manual line hold needs the Approve right and a different user than the one who held it"
              loading={busy === 'unhold'}
              onClick={() => void backToReady()}
            >
              Back to ready
            </Button>
            {selected.length ? (
              <Button size="sm" variant="secondary" icon="x" onClick={() => setSel(new Set())}>
                Clear selection
              </Button>
            ) : null}
          </div>
        )}
        <DataTable
          numberFrom={(page - 1) * limit}
          rows={rows}
          rowKey={(l: PayoutLine) => l.id}
          minWidth={980}
          columns={[
            ...(report
              ? []
              : [
                  {
                    key: 'sel',
                    header: (
                      <input
                        type="checkbox"
                        aria-label="Select all on this page"
                        checked={allOnPage}
                        onChange={() =>
                          setSel((s) => {
                            const n = new Set(s)
                            rows.forEach((l) => (allOnPage ? n.delete(l.id) : n.add(l.id)))
                            return n
                          })
                        }
                      />
                    ),
                    className: 'w-8',
                    cell: (l: PayoutLine) => (
                      <input type="checkbox" aria-label={`Select ${l.atmId}`} checked={sel.has(l.id)} onChange={() => toggle(l.id)} />
                    ),
                  },
                ]),
            { key: 'atm', header: 'ATM ID', cell: (l: PayoutLine) => <span className="font-medium">{l.atmId}</span> },
            { key: 'fr', header: 'Franchisee', cell: (l: PayoutLine) => <span className="whitespace-nowrap">{l.frName}</span> },
            {
              key: 'net',
              header: 'Net payable',
              align: 'right',
              cell: (l: PayoutLine) => <span className="tabular-nums">{inr(effNet(l, ext.adjustments))}</span>,
            },
            {
              key: 'pay',
              header: 'Payment',
              cell: (l: PayoutLine) => {
                const r = rel(l)
                return (
                  <span className="block max-w-72">
                    <Badge tone={toneOf(r.pay)}>{r.pay === 'On Hold' ? 'On hold' : r.pay}</Badge>
                    {r.pay === 'Failed' ? (
                      <span className="mt-1 block text-caption leading-snug text-ink-soft">
                        {r.failReason ? (
                          <span className="block truncate" title={r.failReason}>
                            Reason: {r.failReason}
                          </span>
                        ) : null}
                        {r.failSource === 'Manual' ? (
                          <span className="flex flex-wrap items-center gap-1">
                            <Badge tone="warning">Needs a second user to confirm</Badge>
                            {r.failMarkedBy === me && !ownEntryOk('finance.payouts.batch') ? (
                              <span className="text-muted">another user must confirm</span>
                            ) : can('Approve') ? (
                              <Button
                                icon="check"
                                size="sm"
                                variant="danger-outline"
                                onClick={() => setConfirmFor({ line: l, reason: '', error: '' })}
                              >
                                Confirm failure
                              </Button>
                            ) : null}
                          </span>
                        ) : r.failSource ? (
                          <span className="text-muted">
                            {r.failSource === 'Provider' ? 'Reported by the bank' : 'Confirmed by a second user'} · sent again on the next
                            release
                          </span>
                        ) : null}
                      </span>
                    ) : null}
                    {r.pay === 'On Hold' && r.holdReason ? (
                      <span className="mt-1 block truncate text-caption text-warning-700" title={r.holdReason}>
                        {r.holdReason}
                      </span>
                    ) : null}
                    {r.pay === 'On Hold' && r.manualHold && r.holdBy === me && !ownEntryOk('finance.payouts.batch') ? (
                      <span className="mt-0.5 block text-caption text-muted">You held it. Another user must release it.</span>
                    ) : null}
                  </span>
                )
              },
            },
            {
              key: 'utr',
              header: 'UTR',
              cell: (l: PayoutLine) => {
                const r = rel(l)
                return r.pay === 'Released' && r.utrStatus === 'Pending' && editable ? (
                  <span className="flex items-center gap-1">
                    <Input
                      className="w-40! font-mono"
                      aria-label={`UTR for ${l.atmId}`}
                      value={utrDraft[l.id] ?? ''}
                      maxLength={22}
                      placeholder="Enter UTR"
                      onChange={(e: InputEvent) => {
                        const v = e.target.value.toUpperCase()
                        setUtrDraft((d) => ({ ...d, [l.id]: v }))
                      }}
                    />
                    <Button icon="check" variant="brand-outline" size="sm" loading={busy === `utr:${l.id}`} onClick={() => void saveUtr(l)}>
                      Save
                    </Button>
                  </span>
                ) : (
                  <span className="font-mono text-caption">{r.utr ?? '—'}</span>
                )
              },
            },
            { key: 'us', header: 'UTR status', cell: (l: PayoutLine) => <StatusBadge value={rel(l).utrStatus} /> },
            {
              key: 'pd',
              header: 'Paid on',
              cell: (l: PayoutLine) => <span className="whitespace-nowrap text-muted">{dateOnly(rel(l).paidDate)}</span>,
            },
          ]}
        />
        {/* a page change clears the selection, so an action never runs on lines that are no longer on screen */}
        {lines.length > 0 ? (
          <Pagination
            page={page}
            limit={limit}
            total={lines.length}
            onPage={(p: number) => (setPage(p), setSel(new Set()))}
            onLimit={(n: number) => (setLimit(n), setPage(1), setSel(new Set()))}
          />
        ) : null}
      </Card>

      <Modal
        size="lg"
        open={!!relOpen}
        onClose={() => (busy === 'release' ? undefined : setRelOpen(null))}
        title={`Release ${batch.name} to the bank`}
        description={
          apiEnabled
            ? 'Every ready line is sent; the server holds lines with an unverified account, a negative net, a pending adjustment or a manual hold.'
            : `${selected.length ? 'Selected' : 'All'} ready line(s).`
        }
        footer={
          <>
            <Button variant="danger-outline" icon="x" disabled={busy === 'release'} onClick={() => setRelOpen(null)}>
              Cancel
            </Button>
            <Button icon="send" loading={busy === 'release'} disabled={!debitAccounts.length} onClick={() => void doRelease()}>
              Release
            </Button>
          </>
        }
      >
        {relOpen ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Pay from (company account)"
              required
              htmlFor="rel-account"
              className="sm:col-span-2"
              error={relOpen.error || undefined}
              hint={debitAccounts.length ? 'From Finance › Company settings' : undefined}
            >
              {debitAccounts.length ? (
                <Select
                  id="rel-account"
                  value={relOpen.account}
                  invalid={!!relOpen.error}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setRelOpen({ ...relOpen, account: e.target.value, error: '' })}
                >
                  {debitAccounts.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.text}
                    </option>
                  ))}
                </Select>
              ) : (
                <span className="flex flex-wrap items-center gap-2 text-body text-warning-700">
                  No company account is set up.
                  <LinkButton icon="settings" to="/system-configuration/company-settings" size="sm" variant="brand-outline">
                    Company settings
                  </LinkButton>
                </span>
              )}
            </Field>
            <Field label="Payment mode" required htmlFor="rel-mode">
              <Select
                id="rel-mode"
                value={relOpen.mode}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                  setRelOpen({ ...relOpen, mode: e.target.value as 'NEFT' | 'RTGS' | 'IMPS' })
                }
              >
                {['NEFT', 'RTGS', 'IMPS'].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </Select>
            </Field>
            <Field label="Value date" htmlFor="rel-date">
              <Input
                id="rel-date"
                type="date"
                value={relOpen.date}
                onChange={(e: InputEvent) => setRelOpen({ ...relOpen, date: e.target.value })}
              />
            </Field>
          </div>
        ) : null}
      </Modal>
      <Modal
        open={!!failOpen}
        onClose={() => setFailOpen(null)}
        title="Mark payment failed"
        description={`${selected.length ? `${selected.filter(failFilter).length} selected` : 'All released'} line(s) without a reconciled UTR. A second user must confirm a manual failure before the line is released again.`}
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={() => setFailOpen(null)}>
              Cancel
            </Button>
            <Button icon="ban" variant="danger" loading={busy === 'fail'} onClick={() => void markFailed()}>
              Mark failed
            </Button>
          </>
        }
      >
        {failOpen ? (
          <Field label="Reason (for example the bank’s return reason)" required htmlFor="fail-reason" error={failOpen.error || undefined}>
            <Textarea
              id="fail-reason"
              value={failOpen.reason}
              maxLength={300}
              rows={3}
              invalid={!!failOpen.error}
              onChange={(e: InputEvent) => setFailOpen({ reason: e.target.value, error: '' })}
            />
          </Field>
        ) : null}
      </Modal>

      <Modal
        open={!!holdOpen}
        onClose={() => setHoldOpen(null)}
        title="Hold line payment"
        description={`${selected.length ? `${selected.filter(holdFilter).length} selected` : 'All ready or failed'} line(s). Held lines are skipped by the release; another user with the Approve right must release the hold.`}
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={() => setHoldOpen(null)}>
              Cancel
            </Button>
            <Button icon="pause" variant="danger" loading={holdOpen?.busy} onClick={() => void doHold()}>
              Hold lines
            </Button>
          </>
        }
      >
        {holdOpen ? (
          <Field label="Reason" required htmlFor="hold-reason" error={holdOpen.error || undefined}>
            <Textarea
              id="hold-reason"
              value={holdOpen.reason}
              maxLength={500}
              rows={3}
              invalid={!!holdOpen.error}
              onChange={(e: InputEvent) => setHoldOpen({ reason: e.target.value, error: '' })}
            />
          </Field>
        ) : null}
      </Modal>

      <Modal
        open={!!confirmFor}
        onClose={() => setConfirmFor(null)}
        title={confirmFor ? `Confirm failure for ${confirmFor.line.atmId}` : ''}
        description="Dual control: you confirm a failure entered by another user. The line is then sent again on the next release."
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={() => setConfirmFor(null)}>
              Cancel
            </Button>
            <Button icon="check" variant="danger" loading={confirmFor?.busy} onClick={() => void doConfirm()}>
              Confirm failure
            </Button>
          </>
        }
      >
        {confirmFor ? (
          <Field label="Confirmation note" required htmlFor="confirm-reason" error={confirmFor.error || undefined}>
            <Textarea
              id="confirm-reason"
              value={confirmFor.reason}
              maxLength={500}
              rows={3}
              invalid={!!confirmFor.error}
              onChange={(e: InputEvent) => setConfirmFor({ ...confirmFor, reason: e.target.value, error: '', busy: false })}
            />
          </Field>
        ) : null}
      </Modal>

      <Modal
        open={!!bulk}
        onClose={() => setBulk(null)}
        size="lg"
        title="Bulk UTR"
        description="One payment per line: ATM ID, then UTR. Only released lines are updated."
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={() => setBulk(null)}>
              Cancel
            </Button>
            <Button icon="check" loading={busy === 'bulk'} onClick={() => void applyBulk()}>
              Apply UTRs
            </Button>
          </>
        }
      >
        {bulk ? (
          <Field label="ATM ID and UTR" htmlFor="bulk-utr" error={bulk.error || undefined}>
            <Textarea
              id="bulk-utr"
              className="font-mono"
              value={bulk.text}
              rows={8}
              invalid={!!bulk.error}
              placeholder={'MPZA1234, HDFCN26100512345\nMPZA1235, HDFCN26100512346'}
              onChange={(e: InputEvent) => setBulk({ text: e.target.value, error: '' })}
            />
          </Field>
        ) : null}
      </Modal>
    </div>
  )
}
