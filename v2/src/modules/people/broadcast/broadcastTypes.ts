// Announcements (backend /broadcasts): types, option lists and labels shared by the list, record and compose screens.
import { me } from '../lib'

export type BStatus = 'Draft' | 'Pending Approval' | 'Changes Requested' | 'Rejected' | 'Approved' | 'Scheduled' | 'Published' | 'Cancelled'
export type BPriority = 'Critical' | 'Urgent' | 'Important' | 'Normal'
export type Channel = 'In-App' | 'Email' | 'WhatsApp' | 'SMS' | 'Push' | 'All Channels'
export type Audience = { allStaff: boolean; allFranchisees: boolean; roles: string[]; departments: string[]; franchiseIds: string[]; states: string[] }
export type Broadcast = {
  broadcastId: string
  title: string
  subject: string
  type: string
  audienceLabel: string
  audience: Audience
  recipientsCount: number
  priority: BPriority
  language: string
  message: string
  attachment?: { fileId?: string; name: string; sizeKb: number }
  publishType: 'Instant' | 'Scheduled'
  scheduledFor?: string
  status: BStatus
  channels: Channel[]
  ackRequired: boolean
  approvalLevel?: string
  createdBy: string
  createdByName: string
  submittedAt?: string
  reviewedBy?: string
  reviewedAt?: string
  reviewerRemarks?: string
  approvedBy?: string
  approvedAt?: string
  publishedAt?: string
  cancelledBy?: string
  cancelledAt?: string
  cancelReason?: string
  history?: { at: string; by: string; action: string; detail?: string }[]
  createdAt: string
  readCount?: number
  ackCount?: number
  readPct?: number
  ackPct?: number
}
export type BStats = { recipients: number; read: number; acknowledged: number; readPercentage: number; ackPercentage: number }
export type Recipient = { userId: string; name: string; email: string; role: string; frId?: string; deliveredAt: string; readAt?: string; ackAt?: string }

export const B_STATUSES: BStatus[] = ['Draft', 'Pending Approval', 'Changes Requested', 'Rejected', 'Approved', 'Scheduled', 'Published', 'Cancelled']
export const B_PRIORITIES: BPriority[] = ['Critical', 'Urgent', 'Important', 'Normal']
export const CHANNELS: Channel[] = ['In-App', 'Email', 'WhatsApp', 'SMS', 'Push', 'All Channels']
export const B_TYPES = ['Policy Circular', 'SOP Update', 'Compliance Alert', 'Festival Greeting', 'System Maintenance', 'Scheme Launch', 'Training Notice', 'Announcement']
export const LANGUAGES = ['English', 'Hindi', 'English + Hindi', 'Multi-Lingual']
export const APPROVAL_LEVELS = ['HOD', 'Admin', 'Super Admin']
/** Staff roles the backend accepts in audience.roles (config/constants ROLES minus Franchisee, which is "All franchisees"). */
export const STAFF_ROLES = ['Super Admin', 'Admin', 'Sub-Admin', 'Project Head', 'Project Team', 'Finance Team', 'Legal Team', 'Operations Team', 'MIS Team', 'Field Officer / Team Leader', 'Engineer']
/** Employee departments (audience.departments matches active employees' department). Same list as the current screen. */
export const B_DEPARTMENTS = ['Management', 'Administration', 'Operations', 'Finance', 'Projects', 'Legal', 'Field Operations', 'Technical']
/** Franchise states (audience.states matches franchises.state). */
export const STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir',
  'Ladakh', 'Lakshadweep', 'Puducherry',
]

export const B_STATUS_TONE: Record<BStatus, string> = { Draft: 'neutral', 'Pending Approval': 'warning', 'Changes Requested': 'violet', Rejected: 'danger', Approved: 'teal', Scheduled: 'info', Published: 'success', Cancelled: 'neutral' }
export const B_STATUS_LABEL: Record<BStatus, string> = { Draft: 'Draft', 'Pending Approval': 'Awaiting approval', 'Changes Requested': 'Changes requested', Rejected: 'Rejected', Approved: 'Approved', Scheduled: 'Scheduled', Published: 'Published', Cancelled: 'Cancelled' }
export const B_PRIORITY_TONE: Record<BPriority, string> = { Critical: 'danger', Urgent: 'warning', Important: 'info', Normal: 'neutral' }
export const EDITABLE: BStatus[] = ['Draft', 'Changes Requested', 'Rejected']
/** Approved / scheduled but not yet published: POST /:id/reschedule and /:id/cancel (author or Broadcast › Approve). */
export const RESCHEDULABLE: BStatus[] = ['Approved', 'Scheduled']

export const emptyAudience = (): Audience => ({ allStaff: false, allFranchisees: false, roles: [], departments: [], franchiseIds: [], states: [] })
/** Plain description of an audience, used as audienceLabel and in the list. */
export function describeAudience(a: Audience) {
  const parts: string[] = []
  if (a.allStaff) parts.push('All staff')
  if (a.allFranchisees) parts.push('All franchisees')
  if (a.roles.length) parts.push(a.roles.length <= 2 ? a.roles.join(', ') : `${a.roles.length} roles`)
  if (a.departments.length) parts.push(a.departments.length <= 2 ? `${a.departments.join(', ')} dept.` : `${a.departments.length} departments`)
  if (a.states.length) parts.push(a.states.length <= 2 ? `Franchisees in ${a.states.join(', ')}` : `Franchisees in ${a.states.length} states`)
  if (a.franchiseIds.length) parts.push(`${a.franchiseIds.length} franchise${a.franchiseIds.length === 1 ? '' : 's'}`)
  return parts.join(' · ')
}

/** The current user wrote this announcement. */
export const isOwnBroadcast = (b: Pick<Broadcast, 'createdBy' | 'createdByName'>) => {
  const u = me()
  return !!u && (b.createdBy === u.userId || (!b.createdBy && b.createdByName === u.name))
}
