import { empLabel } from '@/modules/setup/workflow/helpers'

/** Who a task is on: the name sent with a network task, else the Dexter employee. */
export const taskPerson = (t: { assignedTo: string; assignedToName?: string; orgName?: string }) =>
  t.assignedToName ? `${t.assignedToName}${t.orgName ? ` (${t.orgName})` : ''}` : empLabel(t.assignedTo)
