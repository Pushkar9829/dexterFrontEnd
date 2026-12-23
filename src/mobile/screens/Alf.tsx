// ALF request (Operations spec §4 / §17: franchise can request ALF for Self Funding sites) and the daily indent /
// cash withdrawal submission (§2.1: these come from the franchise app and fill the CBR / Cash Loading record).
// API: GET / POST /my/alf/records (+ /submit) and GET / POST /my/cash-submissions. Without the server (demo build)
// the screen explains that requests need the live app.
import { useMemo, useState } from 'react'
import { ClipboardList, HandCoins, SearchX, Send } from 'lucide-react'
import { apiEnabled, get, post } from '@/lib/api'
import { errMsg } from '@/data/opsApi'
import { fmtDate, useMyScope } from '../data/mobileSession'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { useMasterOptions } from '@/lib/masters'
import {
  MBanner,
  MButton,
  MCard,
  MEmpty,
  MFacts,
  MField,
  MHero,
  MInput,
  MList,
  MPill,
  MRow,
  MScreen,
  MSection,
  MSegment,
  MSelect,
  MSkeleton,
  MTextarea,
  inr,
} from '../ui'
import { FranchiseBar } from './ops/parts'
import { useActionAccess, useView } from '../nav'
import { todayIso } from '@/lib/format'

/** Daily indent / withdrawal (/my/cash-submissions): the server takes View Own / Create on either cash register. */
const CASH_KEYS = ['ops.cbr', 'ops.cash-loading']

/** fallback of the admin-editable 'alfPurposes' master (mock mode / offline) */
const PURPOSES = [
  'High weekend / festival demand',
  'Delayed settlement credit',
  'Cash-out risk (low cassette balance)',
  'Salary-day demand',
  'Bank holiday buffer',
  'Other',
] as const
type AlfRow = {
  alfId: string
  atmId: string
  requestDate: string
  requestedAmountPaise: number
  approvedAmountPaise?: number
  purpose: string
  status: string
  siteId?: string
  atmLocation?: string
  remarks?: string
  rejectReason?: string
  disbursementDate?: string
  disbursementRef?: string
  expectedRecoveryDate?: string
  actualRecoveryDate?: string
  recoveries?: { recoveryId: string; date: string; amountPaise: number; mode: string; remarks?: string }[]
}
type SubRow = { submissionId: string; atmId: string; date: string; dailyIndentPaise: number; cashWithdrawalPaise: number; usedBy?: string }
type Page<T> = { items: T[] }
const toPaise = (v: string) => Math.round((Number(v) || 0) * 100)
const TONE: Record<string, 'amber' | 'emerald' | 'rose' | 'sky' | 'slate'> = {
  Draft: 'slate',
  Submitted: 'amber',
  Verified: 'sky',
  Approved: 'emerald',
  Recovered: 'emerald',
  Closed: 'slate',
  Rejected: 'rose',
}

export default function Alf() {
  const can = useActionAccess()
  // RBAC: the indent & withdrawal tab follows the cash registers (CBR / Cash Loading), not ALF
  const cashOk = can(CASH_KEYS, ['View', 'View Own', 'Create'], true)
  const [picked, setTab] = useState<'alf' | 'cash'>('alf')
  const tab = cashOk ? picked : 'alf'
  return (
    <MScreen>
      <FranchiseBar />
      <MHero
        tone="brand"
        icon={HandCoins}
        eyebrow="Cash requests"
        title={tab === 'alf' ? 'ALF request' : 'Daily indent & withdrawal'}
        subtitle={
          tab === 'alf'
            ? 'Ask for Additional Loading Funds for your Self Funding ATMs. CRM verifies and Admin approves.'
            : 'Report the day’s indent and cash withdrawal per ATM. They fill your CBR / cash loading entry.'
        }
      />
      {cashOk ? (
        <MSegment
          value={tab}
          onChange={setTab}
          options={[
            { value: 'alf', label: 'ALF' },
            { value: 'cash', label: 'Indent & withdrawal' },
          ]}
        />
      ) : null}
      {!apiEnabled ? (
        <MBanner tone="info" title="Live app only">
          Requests are sent to the Dexter server. This demo build has no server connection.
        </MBanner>
      ) : tab === 'alf' ? (
        <AlfTab />
      ) : (
        <CashTab />
      )}
    </MScreen>
  )
}

/** One request: the same facts as the CRM record (AlfRegister), read-only. */
function AlfRecord({ r }: { r: AlfRow }) {
  const recovered = (r.recoveries ?? []).reduce((a, x) => a + x.amountPaise, 0)
  const day = (d?: string) => (d ? fmtDate(d) : undefined)
  return (
    <>
      <MCard className="p-3.5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="text-[16px] font-bold text-slate-900">{r.alfId}</span>
          <MPill tone={TONE[r.status] ?? 'slate'}>{r.status}</MPill>
        </div>
        <MFacts
          items={[
            { label: 'Request date', value: fmtDate(r.requestDate) },
            { label: 'Site ID / ATM ID', value: [r.siteId, r.atmId].filter(Boolean).join(' / ') },
            { label: 'Requested amount', value: inr(r.requestedAmountPaise / 100) },
            { label: 'Purpose / reason', value: r.purpose },
            { label: 'ATM location', value: r.atmLocation },
            { label: 'Remarks', value: r.remarks },
          ]}
        />
      </MCard>
      {r.rejectReason && r.status === 'Rejected' ? (
        <MBanner tone="error" title="Request rejected">
          {r.rejectReason}
        </MBanner>
      ) : null}
      <MSection title="Disbursement, recovery and outstanding">
        <MCard className="p-3.5">
          <MFacts
            items={[
              { label: 'Approved amount', value: r.approvedAmountPaise != null ? inr(r.approvedAmountPaise / 100) : undefined },
              { label: 'Disbursement date', value: day(r.disbursementDate) },
              { label: 'Disbursement ref', value: r.disbursementRef },
              { label: 'Expected recovery date', value: day(r.expectedRecoveryDate) },
              { label: 'Actual recovery date', value: day(r.actualRecoveryDate) },
              { label: 'Recovered / adjusted', value: inr(recovered / 100) },
              {
                label: 'Outstanding amount',
                value: inr(r.approvedAmountPaise == null ? 0 : Math.max(0, r.approvedAmountPaise - recovered) / 100),
              },
            ]}
          />
        </MCard>
      </MSection>
      {r.recoveries?.length ? (
        <MSection title="Recovery / adjustment entries">
          <MList>
            {r.recoveries.map((x) => (
              <MRow
                key={x.recoveryId}
                icon={HandCoins}
                tone="emerald"
                title={`${x.mode} · ${inr(x.amountPaise / 100)}`}
                subtitle={[fmtDate(x.date), x.remarks].filter(Boolean).join(' · ')}
              />
            ))}
          </MList>
        </MSection>
      ) : null}
    </>
  )
}

function AlfTab() {
  const scope = useMyScope()
  const toast = useToast()
  const sfSites = useMemo(() => scope.sites.filter((s) => s.siteType === 'SF'), [scope.sites])
  const list = useApi(() => get<Page<AlfRow>>('/my/alf/records', { limit: 50 }), [])
  const canRequest = useActionAccess()('ops.alf', 'Request', true) // POST /my/alf/records: ALF · Request
  const [atmId, setAtm] = useState('')
  const [date, setDate] = useState(todayIso())
  const [amount, setAmount] = useState('')
  const purposes = useMasterOptions('alfPurposes', { fallback: PURPOSES }).options
  const [picked, setPurpose] = useState('')
  const purpose = picked
  const [remarks, setRemarks] = useState('')
  const [busy, setBusy] = useState(false)
  const atm = atmId || sfSites[0]?.atmId || ''
  const amountErr = amount && !(Number(amount) > 0) ? 'Enter an amount above zero' : undefined
  const send = async () => {
    setBusy(true)
    try {
      const r = await post<AlfRow>('/my/alf/records', {
        atmId: atm,
        requestDate: date,
        requestedAmountPaise: toPaise(amount),
        purpose,
        remarks: remarks.trim() || undefined,
        submit: true,
      })
      toast.success('ALF request sent', `${r.alfId} is with CRM for verification.`)
      setAmount('')
      setPurpose('')
      setRemarks('')
      list.reload()
    } catch (e) {
      toast.error('Could not send the request', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const v = useView<'list' | 'record'>('list')
  const rec = v.view === 'record' ? list.data?.items.find((r) => r.alfId === v.id) : undefined
  if (rec) return <AlfRecord r={rec} />
  return (
    <>
      {canRequest ? (
        <MSection title="New request">
          {sfSites.length ? (
            <div className="grid gap-3">
              <MField label="ATM (Self Funding)" required>
                <MSelect value={atm} onChange={(e) => setAtm(e.target.value)}>
                  {sfSites.map((s) => (
                    <option key={s.atmId} value={s.atmId}>
                      {s.atmId}
                    </option>
                  ))}
                </MSelect>
              </MField>
              <MField label="Request date" required>
                <MInput type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </MField>
              <MField label="Requested amount (₹)" required error={amountErr}>
                <MInput
                  type="number"
                  inputMode="decimal"
                  min={1}
                  value={amount}
                  invalid={!!amountErr}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="e.g. 200000"
                />
              </MField>
              <MField label="Purpose / reason" required>
                <MSelect value={purpose} onChange={(e) => setPurpose(e.target.value)}>
                  <option value="">Select</option>
                  {purposes.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </MSelect>
              </MField>
              <MField label="Remarks">
                <MTextarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={1000} />
              </MField>
              <MButton
                icon={Send}
                block
                loading={busy}
                disabled={!atm || !date || !purpose || !(Number(amount) > 0)}
                onClick={() => void send()}
              >
                Send ALF request
              </MButton>
            </div>
          ) : (
            <MEmpty
              icon={SearchX}
              title="No Self Funding ATMs"
              text="ALF is available only for ATMs mapped as Self Funding in the Site Master."
            />
          )}
        </MSection>
      ) : null}
      <MSection title="My requests">
        {list.loading && !list.data ? (
          <MSkeleton />
        ) : list.data?.items.length ? (
          <MList>
            {list.data.items.map((r) => (
              <MRow
                key={r.alfId}
                icon={ClipboardList}
                tone={TONE[r.status] ?? 'slate'}
                title={`${r.alfId} · ${r.atmId}`}
                subtitle={`${fmtDate(r.requestDate)} · ${inr(r.requestedAmountPaise / 100)} requested${r.approvedAmountPaise != null ? ` · ${inr(r.approvedAmountPaise / 100)} approved` : ''} · ${r.purpose}`}
                onClick={() => v.open('record', r.alfId)}
                right={<MPill tone={TONE[r.status] ?? 'slate'}>{r.status}</MPill>}
              />
            ))}
          </MList>
        ) : (
          <MEmpty icon={ClipboardList} title="No ALF requests yet" />
        )}
      </MSection>
    </>
  )
}

function CashTab() {
  const scope = useMyScope()
  const toast = useToast()
  const cashSites = useMemo(() => scope.sites.filter((s) => s.siteType === 'FFM' || s.siteType === 'SF'), [scope.sites])
  const list = useApi(() => get<Page<SubRow>>('/my/cash-submissions', { limit: 30 }), [])
  const canSubmit = useActionAccess()(CASH_KEYS, 'Create', true) // POST /my/cash-submissions: Create on CBR or Cash Loading
  const [atmId, setAtm] = useState('')
  const [date, setDate] = useState(todayIso())
  const [indent, setIndent] = useState('')
  const [withdrawal, setWithdrawal] = useState('')
  const [busy, setBusy] = useState(false)
  const atm = atmId || cashSites[0]?.atmId || ''
  const ok = atm && date && indent !== '' && withdrawal !== '' && Number(indent) >= 0 && Number(withdrawal) >= 0
  const send = async () => {
    setBusy(true)
    try {
      await post('/my/cash-submissions', { atmId: atm, date, dailyIndentPaise: toPaise(indent), cashWithdrawalPaise: toPaise(withdrawal) })
      toast.success('Submitted', `${atm} · ${fmtDate(date)} will be used for the CBR / cash loading entry.`)
      setIndent('')
      setWithdrawal('')
      list.reload()
    } catch (e) {
      toast.error('Could not submit', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {canSubmit ? (
        <MSection title="Today’s figures">
          {cashSites.length ? (
            <div className="grid gap-3">
              <MField label="ATM" required>
                <MSelect value={atm} onChange={(e) => setAtm(e.target.value)}>
                  {cashSites.map((s) => (
                    <option key={s.atmId} value={s.atmId}>
                      {s.atmId} · {s.siteType === 'SF' ? 'Self Funding' : 'Full Funding'}
                    </option>
                  ))}
                </MSelect>
              </MField>
              <MField label="Date" required>
                <MInput type="date" max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} />
              </MField>
              <MField label="Daily indent (₹)" required>
                <MInput type="number" inputMode="decimal" min={0} value={indent} onChange={(e) => setIndent(e.target.value)} />
              </MField>
              <MField label="Cash withdrawal (₹)" required>
                <MInput type="number" inputMode="decimal" min={0} value={withdrawal} onChange={(e) => setWithdrawal(e.target.value)} />
              </MField>
              <MButton icon={Send} block loading={busy} disabled={!ok} onClick={() => void send()}>
                Submit
              </MButton>
            </div>
          ) : (
            <MEmpty icon={SearchX} title="No cash ATMs" text="Indent and withdrawal apply to Full Funding and Self Funding ATMs." />
          )}
        </MSection>
      ) : null}
      <MSection title="Recent submissions">
        {list.loading && !list.data ? (
          <MSkeleton />
        ) : list.data?.items.length ? (
          <MList>
            {list.data.items.map((r) => (
              <MRow
                key={r.submissionId}
                icon={HandCoins}
                tone={r.usedBy ? 'emerald' : 'amber'}
                title={`${r.atmId} · ${fmtDate(r.date)}`}
                subtitle={`Indent ${inr(r.dailyIndentPaise / 100)} · withdrawal ${inr(r.cashWithdrawalPaise / 100)}`}
                right={<MPill tone={r.usedBy ? 'emerald' : 'amber'}>{r.usedBy ? `In ${r.usedBy}` : 'Waiting'}</MPill>}
              />
            ))}
          </MList>
        ) : (
          <MEmpty icon={HandCoins} title="Nothing submitted yet" />
        )}
      </MSection>
    </>
  )
}
