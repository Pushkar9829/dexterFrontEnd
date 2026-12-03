// Complaints: data shaping and the "raise" call, same rules and API as the v1 app (MobileComplaintsScreen).
import { useEffect, useRef, useState } from 'react'
import { apiEnabled } from '@/lib/api'
import { createComplaintAsync } from '@/data/complaintsApi'
import { CATEGORIES, DEFAULT_COMPONENT, DEPARTMENT_FOR, aiDefault, atmById, complaintStore, escalationChain, nextComplaintId, nowMs, sla, type Complaint } from '@/data/complaints'
import { emitWorkflow } from '@/data/workflow'
import type { MobileUser } from '@/pages/mobile/data/mobileSession'
import type { Site } from '@/data/network'
import type { Tone } from '../../ui'

/** Issue master (Complaint Master categories): "Category / Sub-category". */
export const COMPLAINT_TYPES = Object.entries(CATEGORIES).flatMap(([c, subs]) => subs.map((x) => `${c} / ${x}`))
export const REMARK_MIN = 10
export const REMARK_MAX = 500

export type CStatus = 'Open' | 'In Progress' | 'Resolved' | 'On Hold'
/** Franchise-facing status word (same mapping as v1). */
export const statusOf = (c: Complaint): CStatus => (c.status === 'Closed' ? 'Resolved' : /pending|awaiting/i.test(c.subStatus) ? 'On Hold' : /progress/i.test(c.subStatus) ? 'In Progress' : 'Open')
export const STATUS_TONE: Record<CStatus, Tone> = { Open: 'amber', 'In Progress': 'sky', 'On Hold': 'amber', Resolved: 'emerald' }
export const problemOf = (c: Complaint) => `${c.category} / ${c.subcategory}`
export const flmOf = (c: Complaint) => (/FLM: Not Done/.test(c.details) ? 'Not Done' : /FLM: Done/.test(c.details) ? 'Done' : '—')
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

export type Draft = { atmId: string; problemType: string; flm: 'Done' | 'Not Done'; remark: string; photo: File | null; video: File | null }
export const emptyDraft = (atmId: string): Draft => ({ atmId, problemType: COMPLAINT_TYPES[0], flm: 'Done', remark: '', photo: null, video: null })

/** Contact block shown on the form: FR (signed-in user) + site engineer (Site Master, then asset register). */
export function contactsFor(user: MobileUser | null, sites: Site[], atmId: string) {
  const atm = atmById(atmId)
  const site = sites.find((x) => x.atmId === atmId)
  return {
    frName: user?.name ?? '—',
    frMobile: user?.phone ?? '—',
    frEmail: user?.email ?? '—',
    location: site ? `${site.location}, ${site.state}` : atm ? `${atm.siteName}, ${atm.state}` : '—',
    engineerName: site?.engineer?.name ?? atm?.engineer ?? 'To be assigned',
    engineerMobile: site?.engineer?.mobile ?? atm?.engineerPhone ?? '—',
  }
}

/** Checks the draft; returns an error sentence or null. */
export function checkDraft(d: Draft, sites: Site[]): string | null {
  if (!atmById(d.atmId) || !sites.find((x) => x.atmId === d.atmId)) return 'Select one of your ATMs.'
  if (d.remark.trim().length < REMARK_MIN) return `Please enter a remark describing the issue (at least ${REMARK_MIN} characters).`
  return null
}

/**
 * Raise the complaint. API mode: POST /complaints (photo / video uploaded first via POST /files); routing, SLA,
 * docket and escalation are done by the server. Mock mode: same local record + workflow event as v1.
 * Resolves to the success message, or null when the API call failed (apiCall already showed the server's message).
 */
export async function raiseComplaint(d: Draft, user: MobileUser | null, sites: Site[]): Promise<{ id: string; message: string } | null> {
  const atm = atmById(d.atmId)!
  const site = sites.find((x) => x.atmId === d.atmId)!
  const [category, subcategory] = d.problemType.split(' / ')
  const details = `${d.remark.trim()} (FLM: ${d.flm})`
  if (apiEnabled) {
    try {
      const c = await createComplaintAsync({
        atmId: site.atmId,
        category,
        subcategory: subcategory || category,
        priority: 'Medium',
        title: d.problemType.slice(0, 200),
        details,
        reportingAuthority: 'Franchise representative (FR)',
        files: [d.photo, d.video].filter((f): f is File => !!f),
      })
      return { id: c.id, message: `Complaint ${c.id} registered${c.department ? ` and sent to the ${c.department}` : ''}.` }
    } catch {
      return null
    }
  }
  const dept = DEPARTMENT_FOR[category] ?? 'HD Team'
  const chain = escalationChain(dept, atm)
  const owner = site.engineer?.name ?? atm.engineer
  const at = new Date(nowMs()).toISOString()
  const id = nextComplaintId()
  const attachments = [...(d.photo ? [`${id}_site_photo.jpg`] : []), ...(d.video ? [`${id}_site_video.mp4`] : [])]
  const by = `${user?.name ?? 'Franchise'} (Franchise app)`
  const c: Complaint = {
    id, receivedAt: at, reportingAuthority: 'Franchise representative (FR)', channel: 'FR / Field Officer Mobile App', atmId: atm.atmId,
    component: DEFAULT_COMPONENT[subcategory] ?? '', category, subcategory, priority: 'Medium', title: subcategory, details, attachments,
    forwardedOn: at.slice(0, 10), department: dept, docket: 'NA', owner, status: 'Open', subStatus: 'Assigned', lastAction: 'Raised from the franchise app',
    remark: '', proposedFix: '', outcome: 'Pending', outcomeRemark: '', frSignOff: false, hdValidation: false, evidence: attachments.length > 0,
    escalationLevel: 1, escalations: [], impact: 'None', tasks: [], emails: [], visits: [], vendors: [], spares: [],
    audit: [
      { at, title: 'Complaint registered', meta: `${by} · FR / Field Officer Mobile App · FLM ${d.flm}` },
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
    vars: { Site_ID: site.siteId, ATM_ID: site.atmId, Franchise_Name: atm.franchise, Current_Status: 'Assigned', Pending_Action: `Resolve complaint – ${subcategory}` },
    nextAction: { title: `Resolve complaint ${id} · ${d.problemType}`, dueHours: 72, priority: 'Medium' },
    franchiseEmail: user?.email,
  })
  return { id, message: `Complaint ${id} registered and sent to the ${dept}. The docket number is added by the backend team.` }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Voice typing (Web Speech API, en-IN). `onText` gets each recognised phrase. */
export function useVoiceTyping(onText: (t: string) => void, onError: (msg: string) => void) {
  const [listening, setListening] = useState(false)
  const rec = useRef<any>(null)
  useEffect(
    () => () => {
      try {
        rec.current?.stop()
      } catch {
        /* ignore */
      }
    },
    [],
  )
  const toggle = () => {
    if (listening) {
      try {
        rec.current?.stop()
      } catch {
        /* ignore */
      }
      setListening(false)
      return
    }
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SR) return onError('Voice typing is not available on this device. Please type the remark.')
    try {
      const r = new SR()
      rec.current = r
      r.continuous = false
      r.interimResults = false
      r.lang = 'en-IN'
      r.onstart = () => setListening(true)
      r.onresult = (e: any) => {
        const t = e.results?.[0]?.[0]?.transcript
        if (t) onText(t)
      }
      r.onerror = (e: any) => {
        setListening(false)
        if (e.error === 'not-allowed') onError('Microphone access was denied. Allow the microphone in your phone settings.')
      }
      r.onend = () => setListening(false)
      r.start()
    } catch {
      setListening(false)
    }
  }
  return { listening, toggle }
}
