// Small helpers shared by the Cash & ATM operations screens (CBR, cash loading, EOD).
import { useEffect, useState, type ReactNode } from 'react'
import { ACK_TEXT, ACK_VERSION } from '@/data/workflow'
import { resolveSite } from '@/lib/sites'
import { dossierFor, franchiseStore } from '@/data/franchises'
import { fetchAll } from '@/data/bizApi'
import { apiEnabled } from '@/data/opsApi'
import { StatusBadge } from '@/ds/StatusBadge'
import { Badge, Card, EmptyState, PageHeader } from '@/ds/ui'
import { useLocation } from 'react-router-dom'
import { matchLink } from '@/shell/nav'
import { useNavGroups } from '@/shell/navContext'
import { fmtDay, fmtDayTime, fromRupees } from '@/lib/format'
import { Table } from '@/ds/Table'

export { onSelect } from '@/lib/helpers'

/** Whole rupees with Indian grouping (the cash stores keep rupees, not paise). */
export const inr = (rupees: number | null | undefined) => fromRupees(rupees, 'none')
export const signedInr = (n: number) => (n === 0 ? '₹0' : `${n > 0 ? '+' : ''}${inr(n)}`)
/** yyyy-mm-dd → "24 Nov 2026" (dates without a time, no timezone shift). */
export const day = (iso?: string) => fmtDay(iso)
export const when = (iso?: string) => fmtDayTime(iso)
export { fmtSize, todayIso } from '@/lib/format'
export const contains = (q: string, ...xs: (string | number | undefined | null)[]) =>
  !q.trim() ||
  xs.some((x) =>
    String(x ?? '')
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  )

/** One status vocabulary for the cash and EOD workflows. */
const TONE: Record<string, string> = { Verified: 'info' }
const LABEL: Record<string, string> = {
  'Pending Verification': 'Pending verification',
  'Pending Approval': 'Pending approval',
  'Returned for Correction': 'Returned for correction',
  'Exception Review': 'Exception review',
  'Docket Generated': 'Docket generated',
  'OTC Generated': 'OTC generated',
  'Vault Opened': 'Vault opened',
  'Cash Acknowledged': 'Cash acknowledged',
}
export const statusLabel = (s: string) => LABEL[s] ?? s
export function StatusPill({ status, locked }: { status: string; locked?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <StatusBadge value={status} map={TONE} label={statusLabel(status)} />
      {locked ? <Badge tone="neutral">Locked</Badge> : null}
    </span>
  )
}

/** Small read-only table for history lists inside a record (documents, modifications, tasks). */
export function MiniTable({ heads, rows, empty }: { heads: string[]; rows: ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="px-4 py-3 text-body text-muted">{empty}</p>
  return (
    <div className="scrollbar-thin overflow-x-auto">
      <Table>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className="align-top">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  )
}

/** Bilingual acknowledgement (Hindi + English) with language choice and an "I agree" tick. */
export function AckBlock({
  lang,
  onLang,
  checked,
  onChecked,
  error,
}: {
  lang: 'Hindi' | 'English'
  onLang: (l: 'Hindi' | 'English') => void
  checked: boolean
  onChecked: (v: boolean) => void
  error?: string
}) {
  return (
    <div className={`space-y-2 rounded-lg border p-3 text-body ${error ? 'border-danger-600/40 bg-danger-50' : 'border-line bg-sunken'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-ink">Acknowledgement</span>
        <Badge>{ACK_VERSION}</Badge>
        <span className="ml-auto flex items-center gap-3 text-xs">
          Confirmed in
          {(['English', 'Hindi'] as const).map((l) => (
            <label key={l} className="flex items-center gap-1">
              <input type="radio" name="ack-lang" checked={lang === l} onChange={() => onLang(l)} />
              {l === 'Hindi' ? 'हिन्दी' : 'English'}
            </label>
          ))}
        </span>
      </div>
      <p className="text-ink-soft">{ACK_TEXT.English}</p>
      <p className="text-ink-soft">{ACK_TEXT.Hindi}</p>
      <label className="flex items-start gap-2 font-medium text-ink">
        <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChecked(e.target.checked)} />
        <span>I agree / मैं सहमत हूँ. The text, version and time are stored with the record.</span>
      </label>
      {error ? <p className="text-caption text-danger-700">{error}</p> : null}
    </div>
  )
}

export function NoAccess({ what }: { what: string }) {
  const { pathname } = useLocation()
  const title = matchLink(useNavGroups(), pathname)?.link.label ?? what[0].toUpperCase() + what.slice(1)
  return (
    <>
      <PageHeader title={title} />
      <Card className="p-6">
        <EmptyState
          icon="lock"
          title="No access"
          description={`Your role does not include ${what}. The sidebar lists everything you can open.`}
        />
      </Card>
    </>
  )
}

/* ── client 13.12.2026: Sumit's per-ATM list columns (Location, Contact No., State, A/C Status) from the Site Master ── */
const ACCOUNT_LABEL: Record<string, string> = { WLA: 'Current Account', AXIS: 'Axis Indent', ICICI: 'ICICI SR' }
/** Franchise contact mobiles (frId → mobile), loaded once per session: API franchise records, else the demo dossiers. */
let contacts: Promise<Map<string, string>> | null = null
const loadContacts = () =>
  (contacts ??= (
    apiEnabled
      ? fetchAll<{ frId: string; contactMobile?: string }>('/franchises').then(
          (xs) => new Map(xs.filter((x) => x.contactMobile).map((x) => [x.frId, x.contactMobile!])),
        )
      : Promise.resolve(new Map(franchiseStore.get().map((f) => [f.id, dossierFor(f).contactNumber ?? ''])))
  ).catch(() => new Map<string, string>()))
/** Loads the contact map; the component re-renders once it is there. */
export function useFranchiseContacts() {
  const [map, setMap] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    let live = true
    void loadContacts().then((m) => live && setMap(m))
    return () => {
      live = false
    }
  }, [])
  return map
}
/** Location, state, franchise contact and settlement account type of an ATM / site. */
export function siteInfo(id?: string, contactMap?: Map<string, string>) {
  const s = resolveSite(id)
  const t = s?.account?.type
  return {
    location: s?.location || '',
    state: s?.state || '',
    contact: (s && contactMap?.get(s.frId)) || '',
    acStatus: t ? (ACCOUNT_LABEL[t] ?? t) : '',
  }
}
