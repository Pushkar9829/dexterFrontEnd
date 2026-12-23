// Shared-store glue for the complaint record. The current app keeps several complaint features in the browser
// even in API mode (field visits, follow-up tasks, logged emails, AI review / accepted task, last action status,
// redressal / outcome dates, manual escalation, the Operations workflow link). These helpers read and write the
// SAME stores through the same data-layer functions, so both apps see the same thing.
import { ownEntryOk } from '@/lib/access'
import { useSyncExternalStore } from 'react'
import { complaintStore, putApiComplaint, type ApiComplaint as V1ApiComplaint, type Complaint } from '@/data/complaints'
import { getSession } from '@/lib/auth'
import { actorName } from '@/data/workflow'
import { download, type ApiComplaint } from '../lib'

/** Mirror a server answer into the shared complaint store (keeps the local enrichments), as the current app does. */
export const syncLocal = (c: ApiComplaint) => putApiComplaint(c as unknown as V1ApiComplaint)

/** The shared-store copy of one complaint (no full-list load). */
export function useLocalComplaint(id: string): Complaint | undefined {
  return useSyncExternalStore(
    (f) => {
      const off = complaintStore.subscribe(f)
      return () => void off()
    },
    () => complaintStore.get().find((x) => x.id === id),
  )
}

/** Signed-in person (name for the resolver check, employee id for the assignee check). */
export function me() {
  const s = getSession()
  return { name: s?.name ?? actorName(), employeeId: s?.employeeId }
}

/** Maker-checker, for every role: only the assignee records the resolution; the resolver cannot close. */
export function resolveBlock(c: ApiComplaint): string | null {
  if (!c.owner) return 'Assign the complaint before recording the resolution.'
  const u = me()
  const isAssignee = (u.employeeId && u.employeeId === c.owner) || (!!c.ownerName && c.ownerName === u.name)
  return isAssignee
    ? null
    : `Only the assigned employee (${c.ownerName ?? c.owner}) can record the resolution. You are signed in as ${u.name}.`
}
export function closeBlock(c: ApiComplaint): string | null {
  const by = c.resolution?.by
  return by && by === me().name && !ownEntryOk('ops.complaints.crm-check')
    ? 'Maker-checker: the employee who resolved the complaint cannot close it.'
    : null
}

/** Signed file download with an error toast. */
export const safeDownload = (path: string, name: string, onError: (title: string, description?: string) => void) =>
  Promise.resolve()
    .then(() => download(path, name))
    .catch((e: unknown) => onError('Could not download the file', e instanceof Error ? e.message : undefined))

export const enc = encodeURIComponent
export const timeOk = (t: string) => /^\d{2}:\d{2}$/.test(t)
