// Complaints: data shaping and the "raise" call, same rules and API as the v1 app (MobileComplaintsScreen).
import { useEffect, useState } from 'react'
import { apiEnabled, get, post } from '@/lib/api'
import { createComplaintAsync } from '@/data/complaintsApi'
import {
  DEFAULT_COMPONENT,
  DEPARTMENT_FOR,
  aiDefault,
  atmById,
  complaintStore,
  complaintSubject,
  escalationChain,
  nextComplaintId,
  nowMs,
  sla,
  type Complaint,
} from '@/data/complaints'
import { emitWorkflow } from '@/data/workflow'
import type { MobileUser } from '@/mobile/data/mobileSession'
import type { Site } from '@/data/network'
import type { Tone } from '@/mobile/ui'
import { typeKey, useActiveComplaintTypes, type MetaComplaintType } from '@/modules/setup/config/complaintTypeData'

/** One problem type of the Complaint Type Master (FLM required, engineer type, department). */
export type ProblemType = MetaComplaintType

/**
 * Problem types "Category / Type": API mode → the ACTIVE rows of the server's Complaint Type Master (GET /complaints/meta;
 * edited in Setup › Complaint Type Master), demo mode → the client's sheet. `rowFor` gives the row of a picked value.
 */
export function useProblemTypes() {
  const t = useActiveComplaintTypes(apiEnabled)
  const list = (t.rows ?? []).map(typeKey)
  return { list, loading: t.loading, rowFor: (problemType: string): ProblemType | undefined => t.find(problemType) }
}
/** Same minimum as the CRM complaint form. */
export const REMARK_MIN = 15
export const REMARK_MAX = 500

export type CStatus = 'Open' | 'In Progress' | 'On Hold' | 'Awaiting closure' | 'Closed'
/** Closed and Awaiting closure as on the CRM record; an open complaint also says how far it is. */
export const statusOf = (c: Complaint): CStatus =>
  c.status === 'Closed'
    ? 'Closed'
    : /^resolved/i.test(c.subStatus)
      ? 'Awaiting closure'
      : /crm check/i.test(c.subStatus)
        ? 'Open'
        : /pending|awaiting/i.test(c.subStatus)
          ? 'On Hold'
          : /progress/i.test(c.subStatus)
            ? 'In Progress'
            : 'Open'
export const STATUS_TONE: Record<CStatus, Tone> = {
  Open: 'amber',
  'In Progress': 'sky',
  'On Hold': 'amber',
  'Awaiting closure': 'emerald',
  Closed: 'emerald',
}
export const problemOf = (c: Complaint) => `${c.category} / ${c.subcategory}`
/** The stored FLM status; older app complaints only carry it at the end of the remark. */
export const flmOf = (c: Complaint) => c.flm ?? (/FLM: Not Done/.test(c.details) ? 'Not Done' : /FLM: Done/.test(c.details) ? 'Done' : '—')
export const isPhoto = (a: string) => /\.(jpe?g|png|heic)$/i.test(a)
export const isVideo = (a: string) => /\.(mp4|mov|3gp)$/i.test(a)

/** SLA flag for an open complaint: rose when breached, amber when at risk. */
export function slaFlag(c: Complaint): { tone: Tone; label: string } | null {
  if (c.status === 'Closed') return null
  const s = sla(c, nowMs())
  if (s.breached) return { tone: 'rose', label: s.label.replace('Breached', 'Overdue by') }
  if (s.atRisk) return { tone: 'amber', label: s.label }
  return null
}

/** Open first (overdue on top), then newest. */
export function sortComplaints(xs: Complaint[]) {
  const rank = (c: Complaint) => (c.status === 'Closed' ? 2 : slaFlag(c)?.tone === 'rose' ? 0 : 1)
  return [...xs].sort((a, b) => rank(a) - rank(b) || b.id.localeCompare(a.id, undefined, { numeric: true }))
}

/** GPS fix taken when the photo / video was captured (UAT 04.12.2026: evidence must carry its location). */
export type GeoFix = { lat: number; lng: number; accuracyM?: number; at: string }
export type Draft = {
  atmId: string
  problemType: string
  /** '' until the user picks one */
  flm: '' | 'Done' | 'Not Done'
  flmFixed: boolean
  remark: string
  photo: File | null
  video: File | null
  photoGeo: GeoFix | null
  videoGeo: GeoFix | null
}
export const emptyDraft = (atmId: string): Draft => ({
  atmId,
  problemType: '',
  flm: '',
  flmFixed: false,
  remark: '',
  photo: null,
  video: null,
  photoGeo: null,
  videoGeo: null,
})

/** Current position (high accuracy, 20 s). Rejects with a readable sentence when location is off or denied. */
export function getGeoFix(): Promise<GeoFix> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('Location is not available on this device.'))
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          lat: +p.coords.latitude.toFixed(6),
          lng: +p.coords.longitude.toFixed(6),
          accuracyM: Math.round(p.coords.accuracy),
          at: new Date().toISOString(),
        }),
      (e) =>
        reject(
          new Error(
            e.code === 1
              ? 'Location permission is off. Allow location for Dexter Franchise in phone settings, then try again.'
              : 'Could not get your location. Turn on GPS and try again.',
          ),
        ),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 30_000 },
    )
  })
}
export const geoText = (g: GeoFix) => `${g.lat.toFixed(5)}, ${g.lng.toFixed(5)}${g.accuracyM ? ` (±${g.accuracyM} m)` : ''}`

/**
 * Which engineer handles a problem: the master row's engineer type (Setup › Complaint Type Master); without a row,
 * network problems → Network engineer, power / UPS / electrical → UPS engineer, rest → ATM engineer.
 */
export const engineerTypeFor = (problemType: string, row?: Pick<ProblemType, 'engineerType'>) =>
  row?.engineerType ?? (/^Network/i.test(problemType) ? 'Network' : /^(Power|UPS|Electrical)/i.test(problemType) ? 'UPS' : 'ATM')
/** FLM is asked only when the master row says FLM Required = Yes (no row known: asked, as before). */
export const flmRequiredFor = (row?: Pick<ProblemType, 'flmRequired'>) => row?.flmRequired ?? true

export type FrContact = { contactMobile?: string; contactEmail?: string }
/** The franchise's contact on the master record: what the server saves on the complaint and the CRM calls. */
export function useFrContact(): FrContact | null {
  const [c, setC] = useState<FrContact | null>(null)
  useEffect(() => {
    if (!apiEnabled) return
    let live = true
    get<FrContact>('/my/franchise')
      .then((x) => live && setC(x))
      .catch(() => {}) // keeps the signed-in user's own contact
    return () => {
      live = false
    }
  }, [])
  return c
}

/** Contact block shown on the form: FR (master record, else the signed-in user) + site engineer (Site Master, then asset register). */
export function contactsFor(
  user: MobileUser | null,
  sites: Site[],
  atmId: string,
  problemType = '',
  row?: ProblemType,
  fr?: FrContact | null,
) {
  const atm = atmById(atmId)
  const site = sites.find((x) => x.atmId === atmId)
  // UAT 04.12.2026: show the engineer for the kind of problem (ATM / Network / UPS) — from the site's engineer mapping.
  const type = engineerTypeFor(problemType, row)
  const all = [site?.engineer, ...[...(site?.engineerHistory ?? [])].reverse()].filter((e): e is NonNullable<Site['engineer']> => !!e)
  const eng = all.find((e) => (e.type ?? 'ATM').toLowerCase() === type.toLowerCase())
  return {
    engineerType: type,
    engineerMatched: !!eng,
    frName: user?.name ?? '—',
    frMobile: fr?.contactMobile || (user?.phone ?? '—'),
    frEmail: fr?.contactEmail || (user?.email ?? '—'),
    location: site ? `${site.location}, ${site.state}` : atm ? `${atm.siteName}, ${atm.state}` : '—',
    engineerName: eng?.name ?? site?.engineer?.name ?? atm?.engineer ?? 'To be assigned',
    engineerMobile: eng?.mobile ?? site?.engineer?.mobile ?? atm?.engineerPhone ?? '—',
  }
}

/** Checks the draft; returns an error sentence or null. */
export function checkDraft(d: Draft, sites: Site[], flmRequired = true): string | null {
  if (!atmById(d.atmId) || !sites.find((x) => x.atmId === d.atmId)) return 'Select one of your ATMs.'
  if (!d.problemType) return 'Pick the problem type.'
  if (flmRequired && !d.flm) return 'Select the FLM status.'
  if (d.remark.trim().length < REMARK_MIN) return `Please describe the issue (at least ${REMARK_MIN} characters).`
  if (d.photo && !d.photoGeo) return 'The photo has no GPS location. Tap “Get location” under the photo (GPS on), or retake it.'
  if (d.video && !d.videoGeo) return 'The video has no GPS location. Tap “Get location” under the video (GPS on), or record it again.'
  return null
}

/**
 * Raise the complaint. API mode: POST /complaints (photo / video uploaded first via POST /files); routing, SLA,
 * docket and escalation are done by the server. Mock mode: same local record + workflow event as v1.
 * Resolves to the success message, or null when the API call failed (apiCall already showed the server's message).
 */
export async function raiseComplaint(
  d: Draft,
  user: MobileUser | null,
  sites: Site[],
  row?: ProblemType,
): Promise<{ id: string; message: string } | null> {
  const atm = atmById(d.atmId)!
  const site = sites.find((x) => x.atmId === d.atmId)!
  const [category, subcategory] = d.problemType.split(' / ')
  // FLM Required = NO (Complaint Type Master): no FLM question, nothing sent.
  const flm = (flmRequiredFor(row) && d.flm) || undefined
  const details = d.remark.trim()
  if (apiEnabled) {
    try {
      const c = await createComplaintAsync({
        atmId: site.atmId,
        category,
        subcategory: subcategory || category,
        // UAT 15.12.2026: priority (as per issue) and the e-mail subject are set by the server; the complaint lands with
        // the CRM Executive for check / submit. FLM status is sent as its own field.
        details,
        reportingAuthority: /field officer/i.test(user?.role ?? '') ? 'Field Officer (by App)' : 'Franchise (by App)',
        files: [d.photo, d.video].filter((f): f is File => !!f),
        ...(flm ? { flm } : {}),
        geo: [
          d.photo ? (d.photoGeo ? { kind: 'photo' as const, ...d.photoGeo } : null) : undefined,
          d.video ? (d.videoGeo ? { kind: 'video' as const, ...d.videoGeo } : null) : undefined,
        ].filter((g) => g !== undefined),
      })
      return {
        id: c.id,
        message: `Your complaint has been registered: ${c.id}${c.department ? `, sent to the ${c.department}` : ''}. The ticket number follows by e-mail within 3–5 hours.`,
      }
    } catch {
      return null
    }
  }
  const dept = (row?.department ?? DEPARTMENT_FOR[category] ?? 'HD Team') as Complaint['department']
  const chain = escalationChain(dept, atm)
  const owner = site.engineer?.name ?? atm.engineer
  const at = new Date(nowMs()).toISOString()
  const id = nextComplaintId()
  const attachments = [...(d.photo ? [`${id}_site_photo.jpg`] : []), ...(d.video ? [`${id}_site_video.mp4`] : [])]
  const by = `${user?.name ?? 'Franchise'} (Franchise app)`
  const c: Complaint = {
    id,
    receivedAt: at,
    reportingAuthority: 'Franchise (by App)',
    channel: 'Mobile App',
    atmId: atm.atmId,
    component: DEFAULT_COMPONENT[subcategory] ?? '',
    category,
    subcategory,
    priority: 'Medium',
    title: complaintSubject(site.siteId, atm.atmId, subcategory || category, at),
    flm,
    details,
    attachments,
    forwardedOn: at.slice(0, 10),
    department: dept,
    docket: 'NA',
    owner,
    status: 'Open',
    subStatus: 'Assigned',
    lastAction: 'Raised from the franchise app',
    remark: '',
    proposedFix: '',
    outcome: 'Pending',
    outcomeRemark: '',
    frSignOff: false,
    hdValidation: false,
    evidence: attachments.length > 0,
    escalationLevel: 1,
    escalations: [],
    impact: 'None',
    tasks: [],
    emails: [],
    visits: [],
    vendors: [],
    spares: [],
    audit: [
      { at, title: 'Complaint registered', meta: `${by} · Mobile App · ${flm ? `FLM ${flm}` : 'FLM not required'}` },
      { at, title: 'Routing applied', meta: `System · ${dept} escalation matrix · L1 ${chain[0]?.person ?? '—'}` },
      { at, title: 'Site Master mapped', meta: `System · ${site.siteId} · ATM ${site.atmId}` },
      ...(attachments.length ? [{ at, title: 'Evidence attached', meta: attachments.join(' · ') }] : []),
    ],
    ai: { ...aiDefault({ category, subcategory, priority: 'Medium' }, 35), updated: at },
  }
  complaintStore.set((xs) => [c, ...xs])
  emitWorkflow({
    module: 'Complaint',
    event: 'Submit',
    refId: id,
    vars: {
      Site_ID: site.siteId,
      ATM_ID: site.atmId,
      Franchise_Name: atm.franchise,
      Current_Status: 'Assigned',
      Pending_Action: `Resolve complaint – ${subcategory}`,
    },
    nextAction: { title: `Resolve complaint ${id} · ${d.problemType}`, dueHours: 72, priority: 'Medium' },
    franchiseEmail: user?.email,
  })
  return { id, message: `Complaint ${id} registered and sent to the ${dept}. The docket number is added by the backend team.` }
}

/**
 * FLM fixed the problem on the call: no complaint, no ticket, no visit — only an FLM record for the ATM
 * (POST /complaints/flm), so Dexter can see how often each ATM needs FLM. Demo mode: kept on this phone.
 */
export async function logFlmFix(d: Draft, contacts: ReturnType<typeof contactsFor>): Promise<{ id: string; message: string } | null> {
  const [category, subcategory] = d.problemType.split(' / ')
  if (apiEnabled) {
    try {
      const r = await post<{ flmId: string }>('/complaints/flm', {
        atmOrSite: d.atmId,
        category,
        subcategory: subcategory || category,
        engineer: contacts.engineerName,
        engineerType: contacts.engineerType,
        remark: d.remark.trim(),
      })
      return { id: r.flmId, message: `FLM record ${r.flmId} saved for ATM ${d.atmId}. No complaint was raised.` }
    } catch (e) {
      throw e instanceof Error ? e : new Error('Could not save the FLM record.')
    }
  }
  const id = `FLM-${Date.now().toString(36).toUpperCase()}`
  try {
    const key = 'dx-flm-log'
    const list = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown[]
    localStorage.setItem(
      key,
      JSON.stringify(
        [
          {
            id,
            atmId: d.atmId,
            problemType: d.problemType,
            remark: d.remark.trim(),
            engineer: contacts.engineerName,
            at: new Date().toISOString(),
          },
          ...list,
        ].slice(0, 200),
      ),
    )
  } catch {
    /* storage full: the toast still confirms */
  }
  return { id, message: `FLM record ${id} saved for ATM ${d.atmId}. No complaint was raised.` }
}

/** Voice typing now lives in the shared mobile kit (every MTextarea has the mic). */
export { useVoiceTyping } from '@/mobile/voice'
