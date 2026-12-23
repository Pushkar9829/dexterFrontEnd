// RP (receipt-paper) rolls (client UAT process sheet 14.12.2026: "RP Rolls — Mobile App + CRM Executive"). The franchise
// asks for paper rolls for one of its own ATMs and follows the dispatch: the request is a row (status Pending) in the
// same RP rolls register the CRM page Operations › RP Rolls shows; the dak desk fills challan / courier / docket and the
// delivery status. API: GET / POST /my/rp-rolls.
import { useMemo, useState } from 'react'
import { Plus, ScrollText, SearchX, Send, Truck } from 'lucide-react'
import { apiEnabled, get, post } from '@/lib/api'
import { errMsg } from '@/data/opsApi'
import { fmtDate, useMyScope } from '../data/mobileSession'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { useActionAccess, useView } from '../nav'
import {
  MActionBar,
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
  MSelect,
  MSkeleton,
  MTextarea,
  type Tone,
} from '../ui'
import { FranchiseBar } from './ops/parts'

type Rp = {
  rpId: string
  atmId: string
  rolls: number
  deliveryStatus: string
  deliveryStatusDate?: string
  dispatchDate?: string
  courierName?: string
  docketNo?: string
  despatchChallanNo?: string
  remarks?: string
  frAddressWithPin?: string
  source?: 'CRM' | 'Franchise App'
  requestedDate?: string
  requestNote?: string
  createdAt?: string
}
const TONE: Record<string, Tone> = {
  Pending: 'amber',
  Dispatched: 'sky',
  'In Transit': 'sky',
  'Out for Delivery': 'indigo',
  Delivered: 'emerald',
  Delayed: 'orange',
  RTO: 'rose',
}
const open = (r: Rp) => r.deliveryStatus === 'Pending' && !r.docketNo

export default function RpRolls() {
  const v = useView<'list' | 'new' | 'record'>('list')
  const list = useApi(
    () => (apiEnabled ? get<{ items: Rp[] }>('/my/rp-rolls', { limit: 100 }) : Promise.resolve({ items: [] as Rp[] })),
    [],
  )
  const rows = list.data?.items ?? null
  // RBAC: requesting rolls = RP rolls · Request (legacy: every franchise user, as today)
  const canRequest = useActionAccess()('ops.rp-rolls', 'Request', true)
  if (v.view === 'new' && canRequest)
    return (
      <RpRequest
        openAtms={new Set((rows ?? []).filter(open).map((r) => r.atmId))}
        onDone={() => {
          list.reload()
          v.close()
        }}
      />
    )
  const rec = v.view === 'record' ? rows?.find((r) => r.rpId === v.id) : undefined
  if (rec) return <RpRecord r={rec} />
  return (
    <MScreen>
      <FranchiseBar />
      <MHero
        tone="sky"
        icon={ScrollText}
        eyebrow="Receipt paper"
        title="RP rolls"
        subtitle="Ask Dexter for receipt-paper rolls for your ATM and follow the courier until delivery."
      >
        {canRequest ? (
          <MButton variant="secondary" icon={Plus} className="border-0" disabled={!apiEnabled} onClick={() => v.open('new')}>
            Request rolls
          </MButton>
        ) : null}
      </MHero>
      {!apiEnabled ? (
        <MBanner tone="info" title="Live app only">
          Requests are sent to the Dexter server. This demo build has no server connection.
        </MBanner>
      ) : (
        <MSection title="Requests & dispatches">
          {list.loading && !rows ? (
            <MSkeleton />
          ) : list.error ? (
            <MBanner tone="error">{list.error}</MBanner>
          ) : rows?.length ? (
            <MList>
              {rows.map((r) => (
                <MRow
                  key={r.rpId}
                  icon={open(r) ? ScrollText : Truck}
                  tone={TONE[r.deliveryStatus] ?? 'slate'}
                  title={r.source === 'Franchise App' ? `${r.atmId} · ${r.rolls} roll${r.rolls === 1 ? '' : 's'}` : r.atmId}
                  subtitle={
                    open(r)
                      ? `${r.rpId} · asked ${fmtDate(r.requestedDate ?? r.createdAt?.slice(0, 10) ?? '')} · waiting for dispatch`
                      : `${r.rpId} · ${r.courierName || 'Courier'} ${r.docketNo || ''} · sent ${fmtDate(r.dispatchDate ?? '')}`
                  }
                  right={<MPill tone={TONE[r.deliveryStatus] ?? 'slate'}>{r.deliveryStatus}</MPill>}
                  onClick={() => v.open('record', r.rpId)}
                />
              ))}
            </MList>
          ) : (
            <MEmpty
              icon={ScrollText}
              title="No RP roll requests yet"
              text="Tap “Request rolls” when an ATM is running low on receipt paper."
            />
          )}
        </MSection>
      )}
    </MScreen>
  )
}

function RpRecord({ r }: { r: Rp }) {
  return (
    <MScreen>
      <MCard className="p-3.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-[15px] font-bold text-slate-900">{r.rpId}</span>
          <MPill tone={TONE[r.deliveryStatus] ?? 'slate'}>{r.deliveryStatus}</MPill>
        </div>
        <MFacts
          items={[
            { label: 'ATM ID', value: r.atmId },
            // the CRM dispatch form has no roll count, so only a request from the app shows one
            r.source === 'Franchise App' ? { label: 'Number of rolls', value: r.rolls } : false,
            { label: 'FR Address with PIN Code', value: r.frAddressWithPin },
            r.requestedDate ? { label: 'Requested on', value: fmtDate(r.requestedDate) } : false,
            r.requestNote ? { label: 'Your note', value: r.requestNote } : false,
            { label: 'POD number', value: r.despatchChallanNo || '—' },
            { label: 'Logistics company', value: r.courierName || '—' },
            { label: 'Docket Number', value: r.docketNo || '—' },
            { label: 'Dispatch date', value: r.dispatchDate ? fmtDate(r.dispatchDate) : '—' },
            { label: 'Delivery status', value: r.deliveryStatus },
            { label: 'Delivery date', value: r.deliveryStatusDate ? fmtDate(r.deliveryStatusDate) : '—' },
            r.remarks ? { label: 'Remark', value: r.remarks } : false,
          ]}
        />
      </MCard>
      {open(r) ? <MBanner tone="info">Dexter will add the courier and docket number when the rolls are sent.</MBanner> : null}
    </MScreen>
  )
}

function RpRequest({ openAtms, onDone }: { openAtms: Set<string>; onDone: () => void }) {
  const toast = useToast()
  const { sites } = useMyScope()
  const atms = useMemo(() => sites.filter((s) => s.atmId), [sites])
  const [atmId, setAtm] = useState(atms[0]?.atmId ?? '')
  const [rolls, setRolls] = useState('1')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const n = Number(rolls)
  const rollsErr = rolls && !(Number.isInteger(n) && n >= 1 && n <= 50) ? 'Between 1 and 50 rolls' : undefined
  const pending = openAtms.has(atmId)
  if (!atms.length)
    return <MEmpty icon={SearchX} title="No ATMs mapped" text="RP rolls can be requested for ATMs mapped to your franchise." />
  const send = async () => {
    setBusy(true)
    try {
      const r = await post<Rp>('/my/rp-rolls', { atmId, rolls: n, note: note.trim() || undefined })
      toast.success('RP rolls requested', `${r.rpId} · Dexter will send ${r.rolls} roll${r.rolls === 1 ? '' : 's'} to ${r.atmId}.`)
      onDone()
    } catch (e) {
      toast.error('Could not send the request', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <MScreen>
      <MField label="ATM" required htmlFor="rp-atm">
        <MSelect id="rp-atm" value={atmId} onChange={(e) => setAtm(e.target.value)}>
          {atms.map((s) => (
            <option key={s.siteId} value={s.atmId}>
              {s.atmId} · {s.location}
            </option>
          ))}
        </MSelect>
      </MField>
      {pending ? <MBanner tone="warning">{atmId} already has a request waiting for dispatch.</MBanner> : null}
      <MField label="Number of rolls" required htmlFor="rp-rolls" error={rollsErr}>
        <MInput
          id="rp-rolls"
          type="number"
          inputMode="numeric"
          min={1}
          max={50}
          value={rolls}
          invalid={!!rollsErr}
          onChange={(e) => setRolls(e.target.value)}
        />
      </MField>
      <MField label="Note for Dexter" htmlFor="rp-note">
        <MTextarea
          id="rp-note"
          rows={2}
          maxLength={500}
          value={note}
          placeholder="e.g. last roll in the machine"
          onChange={(e) => setNote(e.target.value)}
        />
      </MField>
      <MActionBar>
        <MButton block icon={Send} loading={busy} disabled={!atmId || !!rollsErr || !rolls || pending} onClick={() => void send()}>
          Request RP rolls
        </MButton>
      </MActionBar>
    </MScreen>
  )
}
