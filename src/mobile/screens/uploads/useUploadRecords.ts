// Everything this franchise has uploaded, across modules (read from the shared stores) — same sources as v1
//.
import { useMemo } from 'react'
import { useLegal } from '@/data/legal'
import { cbrMaster } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import { useSiteInstallations } from '@/data/siteInstallation'
import { useChargebacks } from '@/data/chargeBackDisputes'
import { useWlaStatements } from '@/data/wlaStatements'
import { mobileUploadStore } from '@/mobile/data/mobileFeeds'
import { apiEnabled } from '@/lib/api'
import { useFranchiseUploads } from '@/data/franchiseUploads'
import { useMyScope } from '@/mobile/data/mobileSession'
import { ACCOUNTS_ACCESS, useActionAccess, useScreenAccess } from '@/mobile/nav'

export type UploadRow = {
  id: string
  category: string
  siteId: string
  atmId: string
  fileName: string
  at: string
  status: string
  source: string
  title?: string
  remarks?: string
  sizeKb?: number
  review?: string
  reviewedBy?: string
  reviewedAt?: string
  sentBy?: string
  /** Live: the stored file, so the franchise can open what it sent. */
  fileId?: string
}

export type Bucket = 'pending' | 'approved' | 'rejected'
export const bucketOf = (status: string): Bucket =>
  /approved|accepted|matched|verified/i.test(status) ? 'approved' : /reject|mismatch|returned/i.test(status) ? 'rejected' : 'pending'

export function useUploadRecords() {
  const { frId, sites, atmIds } = useMyScope()
  const own = mobileUploadStore.use()
  const { list: serverUploads, loading, error, loaded, reload } = useFranchiseUploads() // API mode: this franchise's uploads from the server
  const legal = useLegal()
  const cbr = cbrMaster.store.use()
  const cl = clMaster.store.use()
  const inst = useSiteInstallations()
  const cbs = useChargebacks()
  const wla = useWlaStatements()
  // RBAC: rows of an Operations module the user cannot view are left out (legacy: all shown, as today)
  const allowed = useScreenAccess()
  const can = useActionAccess()
  const cashOk = allowed('cbr')
  const cbOk = allowed('chargeback')
  const wlaOk = can(ACCOUNTS_ACCESS.wla, ['View', 'View Own'], true)
  const records = useMemo<UploadRow[]>(() => {
    const rows: UploadRow[] = []
    if (apiEnabled)
      serverUploads
        .filter((u) => u.kind === 'Upload')
        .forEach((u) =>
          rows.push({
            id: u.uploadId,
            category: u.category,
            siteId: u.siteId,
            atmId: u.atmId,
            fileName: u.file.name,
            at: u.uploadedAt,
            status: u.status,
            source: 'Upload Center',
            title: u.title,
            remarks: u.remarks,
            sizeKb: Math.max(1, Math.round(u.file.size / 1024)),
            review: u.reviewRemark,
            reviewedBy: u.reviewedByName,
            reviewedAt: u.reviewedAt,
            sentBy: u.uploadedByName,
            fileId: u.file.fileId,
          }),
        )
    else
      own
        .filter((u) => u.frId === frId)
        .forEach((u) =>
          rows.push({
            id: u.id,
            category: u.category,
            siteId: u.siteId,
            atmId: u.atmId,
            fileName: u.fileName,
            at: u.at,
            status: u.status,
            source: 'Upload Center',
            title: u.title,
            remarks: u.remarks,
            sizeKb: u.sizeKb,
            sentBy: u.by,
          }),
        )
    const legalSites = new Map(legal.sites.filter((x) => x.franchiseId === frId).map((x) => [x.id, x]))
    legal.docs
      .filter((d) => legalSites.has(d.siteId))
      .forEach((d) =>
        d.uploads
          .filter((u) => u.source === 'Mobile app')
          .forEach((u) =>
            rows.push({
              id: u.id,
              category: `Legal · ${d.kind}`,
              siteId: d.siteId,
              atmId: legalSites.get(d.siteId)?.atmId || '—',
              fileName: u.file,
              at: u.uploadedAt,
              status: u.decision ?? 'Pending Verification',
              source: 'Legal',
              sizeKb: u.sizeKb,
              review: u.reason,
              reviewedBy: u.reviewer,
              sentBy: u.by,
              fileId: u.fileId,
            }),
          ),
      )
    ;[...cbr, ...cl]
      .filter((r) => cashOk && (r.frId === frId || atmIds.has(r.atmId)))
      .forEach((r) =>
        r.documents.forEach((d) =>
          rows.push({
            id: d.id,
            category: `Operations Documents · ${r.kind}`,
            siteId: r.siteId,
            atmId: r.atmId,
            fileName: d.name,
            at: d.at,
            status: r.locked ? 'Approved' : r.status,
            source: r.id,
            fileId: apiEnabled ? d.id : undefined, // the server's document id is its file id
          }),
        ),
      )
    inst.records
      .filter((r) => r.frId === frId)
      .forEach((r) =>
        r.photos
          .filter((p) => p.uploadedByRole === 'Franchise' && !p.deleted)
          .forEach((p) =>
            rows.push({
              id: p.id,
              category: `ATM Readiness · ${p.stage}`,
              siteId: p.siteId,
              atmId: sites.find((x) => x.siteId === p.siteId)?.atmId ?? '—',
              fileName: p.name,
              at: p.uploadedAt,
              status: p.review === 'Accepted' ? 'Approved' : p.review === 'Rejected' ? 'Rejected' : 'Pending Verification',
              source: 'Site Installation',
              review: p.rejectReason,
              reviewedBy: p.reviewedBy,
              reviewedAt: p.reviewedAt,
              fileId: p.fileId,
            }),
          ),
      )
    cbs
      .filter((r) => cbOk && atmIds.has(r.atmId))
      .forEach((r) =>
        (r.evidence?.files ?? []).forEach((x, i) =>
          rows.push({
            id: `${r.id}-EV${i}`,
            category: `Chargeback evidence · ${x.kind}`,
            siteId: '—',
            atmId: r.atmId,
            fileName: x.name,
            at: x.at,
            status: r.evidenceCheck ? r.evidenceCheck.result : 'Pending Verification',
            source: r.id,
            fileId: x.fileId,
          }),
        ),
      )
    wla
      .filter((w) => wlaOk && w.frId === frId && w.channel === 'Mobile App')
      .forEach((w) =>
        rows.push({
          id: w.id,
          category: 'WLA Statement',
          siteId: w.siteId,
          atmId: w.atmId,
          fileName: w.file.name,
          at: w.uploadedAt,
          status: w.status,
          source: w.id,
          review: w.reason,
          reviewedBy: w.verifiedBy,
          fileId: w.fileId,
        }),
      )
    return rows.filter((r) => r.at).sort((x, y) => y.at.localeCompare(x.at))
  }, [own, serverUploads, legal, cbr, cl, inst, cbs, wla, frId, atmIds, sites, cashOk, cbOk, wlaOk])
  return { records, loading: loading && !loaded, error, reload }
}
