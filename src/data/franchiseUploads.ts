// Franchise uploads (mobile Upload Center + Legal › KYC) — backend /franchise-uploads.
// The franchise submits with a real file (POST /files first); CRM / Operations verify on the web
// (Operations › Franchise Uploads). Mock mode (no backend) keeps the old local-only lists in pages/mobile.
import { apiEnabled, get, post, uploadFile } from '@/lib/api'
import { createStore } from '@/lib/store'
import { apiCall } from './opsApi'
import { createLoader, fetchAll } from './bizApi'

export type UploadStatus = 'Pending Verification' | 'Approved' | 'Rejected'
export type FranchiseUpload = {
  uploadId: string
  kind: 'Upload' | 'KYC'
  frId: string
  franchiseName: string
  siteId: string
  atmId: string
  category: string
  title: string
  remarks: string
  docType: string
  docNumber: string
  file: { fileId: string; name: string; size: number; mimeType: string }
  uploadedBy: string
  uploadedByName: string
  uploadedAt: string
  status: UploadStatus
  reviewedByName?: string
  reviewedAt?: string
  reviewRemark?: string
  history: { at: string; by: string; text: string }[]
}

export const franchiseUploadStore = createStore<FranchiseUpload[]>('dexter.api.franchiseUploads.v1', () => [])
const put = (u: FranchiseUpload) => franchiseUploadStore.set((l) => [u, ...l.filter((x) => x.uploadId !== u.uploadId)])

/** Own uploads for a franchise user; every franchise's uploads for CRM / Operations. */
export const franchiseUploadsLoader = createLoader('franchise uploads', async () => {
  franchiseUploadStore.set(await fetchAll<FranchiseUpload>('/franchise-uploads', { sort: '-uploadedAt' }))
})
export function useFranchiseUploads() {
  const state = franchiseUploadsLoader.use()
  return { list: franchiseUploadStore.use(), ...state, reload: franchiseUploadsLoader.reload }
}

export type NewFranchiseUpload = {
  kind: 'Upload' | 'KYC'
  siteId?: string
  category: string
  title?: string
  remarks?: string
  docType?: string
  docNumber?: string
  file: File
}
/** Upload the file, then register it with the franchise upload (status Pending Verification, CRM task created). */
export async function submitFranchiseUpload(d: NewFranchiseUpload): Promise<FranchiseUpload> {
  if (!apiEnabled) throw new Error('Franchise uploads need the backend')
  const u = await apiCall(async () => {
    const { fileId } = await uploadFile(d.file, { purpose: d.kind === 'KYC' ? 'franchise-kyc' : 'franchise-upload', entity: 'FranchiseUpload' })
    return post<FranchiseUpload>('/franchise-uploads', {
      kind: d.kind, siteId: d.siteId || undefined, category: d.category, title: d.title ?? '', remarks: d.remarks ?? '', docType: d.docType ?? '', docNumber: d.docNumber ?? '', fileId,
    })
  }, 'Upload failed')
  put(u)
  return u
}

/** CRM / Operations decision. Reject needs a reason (server-enforced). */
export async function reviewFranchiseUpload(uploadId: string, decision: 'Approved' | 'Rejected', remark = ''): Promise<FranchiseUpload> {
  const u = await apiCall(() => post<FranchiseUpload>(`/franchise-uploads/${encodeURIComponent(uploadId)}/review`, { decision, remark }), 'Review failed')
  put(u)
  return u
}

export const fetchFranchiseUpload = async (uploadId: string) => {
  const u = await get<FranchiseUpload>(`/franchise-uploads/${encodeURIComponent(uploadId)}`)
  put(u)
  return u
}
