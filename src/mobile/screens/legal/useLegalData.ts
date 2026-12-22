// Everything the Legal screen shows, scoped to the signed-in franchise. Same stores, hooks and rules as the v1
// screen; only the presentation is new.
import { useMemo } from 'react'
import { DOCUMENTS } from '@/data/applications'
import { dossierFor } from '@/data/franchises'
import { LEGAL_SEQUENCE, type LegalDocKey } from '@/data/network'
import { useLegal, useLegalLoad, legalLoader, type DocKind, type LegalDoc } from '@/data/legal'
import { usePvcRecords } from '@/data/legalPvc'
import { useChequeRecords } from '@/data/legalCheques'
import { useOtherDocRecords } from '@/data/legalOtherDocs'
import { legalIsFranchisee } from '@/data/legalApi'
import { useWorkflow } from '@/data/workflow'
import { kycUploadStore } from '@/mobile/data/mobileFeeds'
import { apiEnabled } from '@/lib/api'
import { useFranchiseUploads } from '@/data/franchiseUploads'
import { fmtDate, fmtDateTime, useMobileUser, useMyScope } from '@/mobile/data/mobileSession'

export const maskNo = (n?: string) => (n && n.length > 6 ? `${'•'.repeat(n.length - 4)}${n.slice(-4)}` : n || '—')

/** Step of the legal sequence → legal document kind (Legal › Documents). */
export const STEP_KIND: Record<LegalDocKey, DocKind> = { LOI: 'LOI', Affidavit: 'AFF', Agreement: 'AGR', KYC: 'KYC', PVC: 'PVC' }
export const STEP_LABEL: Record<LegalDocKey, string> = {
  LOI: 'LOI',
  Affidavit: 'Affidavit',
  Agreement: 'Agreement',
  KYC: 'KYC',
  PVC: 'PVC',
}
/** Which inner view each step opens. */
export const STEP_VIEW: Record<LegalDocKey, { view: 'doc' | 'kyc' | 'pvc'; id?: string }> = {
  LOI: { view: 'doc', id: 'LOI' },
  Affidavit: { view: 'doc', id: 'AFF' },
  Agreement: { view: 'doc', id: 'AGR' },
  KYC: { view: 'kyc' },
  PVC: { view: 'pvc' },
}

export type KycDoc = {
  id: string
  docType: string
  docNumber: string
  fileName: string
  fileSizeKb: number
  uploadedAt: string
  status: 'Verified' | 'Under Verification' | 'Uploaded' | 'Pending Review'
  rejected?: boolean
  verificationBadge?: string
  isMandatory?: boolean
  notes?: string
}

export type ChequeItem = {
  id: string
  siteId?: string
  atmId?: string
  courier?: string
  docket?: string
  receivedBy?: string
  custody?: string
  sn: number
  recId: string
  chequeNumber: string
  bankName: string
  accountNumber: string
  allottedTo: 'Hitachi' | 'Dexter' | 'Bank' | 'Both'
  status: 'Collected' | 'Under Clearing' | 'Verified' | 'Pending'
  purpose: string
  copyDocName?: string
  copyDocSize?: string
}
export type ChequeCopy = { id: string; name: string; sizeKb: number; chequeNumber: string; uploadedAt: string; type: string }

export type StepState = 'done' | 'waiting' | 'rejected' | 'todo' | 'not-started'
export type Step = { key: LegalDocKey; state: StepState; note: string }

const ackToStatus = (a: string): ChequeItem['status'] =>
  a === 'Acknowledged' ? 'Verified' : a === 'Received' ? 'Collected' : a === 'Rejected' ? 'Under Clearing' : 'Pending'

export function useLegalData() {
  const user = useMobileUser()
  const { frId, franchise, sites, siteIds } = useMyScope()
  const legal = useLegal()
  const load = useLegalLoad()
  const { records: pvcAll } = usePvcRecords()
  const { records: chequeAll } = useChequeRecords()
  const { records: otherDocsAll } = useOtherDocRecords()
  const kycOwn = kycUploadStore.use()
  const { list: serverUploads } = useFranchiseUploads()
  const wf = useWorkflow()

  return useMemo(() => {
    const isFranchisee = legalIsFranchisee()
    const dossier = franchise ? dossierFor(franchise) : undefined
    const legalSites = legal.sites.filter((x) => x.franchiseId === frId)
    const legalSiteIds = new Set(legalSites.map((x) => x.id))
    const legalDocs = legal.docs.filter((d) => legalSiteIds.has(d.siteId))
    const siteName = (siteId: string) => legalSites.find((x) => x.id === siteId)?.location ?? siteId
    const siteAtm = (siteId: string) => legalSites.find((x) => x.id === siteId)?.atmId ?? ''

    // ── KYC & bank (Franchise Master dossier + Site Master account mapping) ──
    const acc = sites.find((x) => x.account?.approval === 'Approved')?.account ?? sites.find((x) => x.account)?.account
    const bank = {
      bankName: acc?.bank ?? dossier?.bankName ?? '—',
      accountNumber: maskNo(acc?.accountNo ?? dossier?.accountNumber),
      ifsc: acc?.ifsc ?? dossier?.ifsc ?? '—',
      accountType: acc ? `${acc.type} settlement · ${acc.approval}` : 'Not mapped',
      beneficiary: acc?.holder ?? dossier?.nameOnCheque ?? franchise?.name ?? '—',
      branch: acc?.branch ?? dossier?.branchName ?? '—',
    }
    const address = {
      line: dossier?.corrAddress ?? '—',
      pin: dossier?.corrPin ?? '—',
      state: dossier?.corrState ?? franchise?.state ?? '—',
      city: dossier?.corrDistrict ?? franchise?.city ?? '—',
    }
    const kycStatus = franchise?.kyc ?? 'Pending'

    const serverKyc = apiEnabled ? serverUploads.filter((u) => u.kind === 'KYC') : []
    const st: KycDoc['status'] =
      franchise?.kyc === 'Verified' ? 'Verified' : franchise?.kyc === 'In review' ? 'Under Verification' : 'Pending Review'
    const fromDossier: KycDoc[] = (dossier?.documents ?? []).flatMap((d, i) =>
      d.status === 'Yes' && d.file
        ? [
            {
              id: `dossier-${i}`,
              docType: DOCUMENTS[i] ?? 'Document',
              docNumber: d.file.name.replace(/\.[a-z]+$/i, ''),
              fileName: d.file.name,
              fileSizeKb: Math.round(d.file.size / 1024),
              uploadedAt: fmtDate(franchise?.updatedAt),
              status: st,
              verificationBadge: st === 'Verified' ? 'Verified by CRM (Franchise KYC)' : 'With CRM for verification',
              isMandatory: i >= 1 && i <= 3,
              notes: 'From the franchise onboarding dossier',
            },
          ]
        : [],
    )
    const own: KycDoc[] = apiEnabled
      ? serverKyc.map((k) => ({
          id: k.uploadId,
          docType: k.docType,
          docNumber: k.docNumber || '—',
          fileName: k.file.name,
          fileSizeKb: Math.max(1, Math.round(k.file.size / 1024)),
          uploadedAt: fmtDateTime(k.uploadedAt),
          status: k.status === 'Approved' ? 'Verified' : 'Pending Review',
          rejected: k.status === 'Rejected',
          verificationBadge:
            k.status === 'Approved'
              ? `Verified by ${k.reviewedByName ?? 'CRM'}`
              : k.status === 'Rejected'
                ? `Rejected by CRM${k.reviewRemark ? ` — ${k.reviewRemark}` : ''} • upload again`
                : 'Uploaded by Franchise • Pending CRM review',
          notes: k.remarks,
          isMandatory: false,
        }))
      : kycOwn
          .filter((k) => k.frId === frId)
          .map((k) => ({
            id: k.id,
            docType: k.docType,
            docNumber: k.docNumber,
            fileName: k.fileName,
            fileSizeKb: k.sizeKb,
            uploadedAt: fmtDateTime(k.at),
            status: 'Uploaded' as const,
            verificationBadge: 'Uploaded by Franchise • Pending Review',
            notes: k.notes,
            isMandatory: false,
          }))
    const kycDocs = [...own, ...fromDossier]

    // ── PVC (Legal › PVC register) ──
    const pvcRecords = pvcAll.filter((r) => siteIds.has(r.siteId)).sort((x, y) => y.updatedAt.localeCompare(x.updatedAt))
    const pvcRec = pvcRecords[0]

    // ── Cheques (Legal › Cheques register) ──
    const chequeRecords = chequeAll.filter((r) => siteIds.has(r.siteId))
    const courierOf = (r?: { courierName?: string; frPod: string }) =>
      r ? (r as { courierName?: string }).courierName || (r.frPod ? 'Courier / Speed Post' : 'Hand delivery') : '—'
    const cheques: ChequeItem[] = chequeRecords.flatMap((r) =>
      r.chequeEntries.map((c, i) => ({
        id: `${r.id}-${c.id}`,
        sn: c.sn,
        recId: r.id,
        chequeNumber: c.chequeNumber,
        bankName: c.bankName,
        accountNumber: c.accountNumber,
        allottedTo: c.allottedTo,
        status: ackToStatus(r.acknowledgement),
        purpose: `${r.type} · ${r.atmId}${r.remark ? ` · ${r.remark}` : ''}`,
        siteId: r.siteId,
        atmId: r.atmId,
        courier: courierOf(r),
        docket: r.frPod || '',
        receivedBy: r.receivedBy || '',
        custody: r.handoverStaff || '',
        copyDocName: r.documents[i]?.name,
        copyDocSize: r.documents[i] ? `${r.documents[i].sizeKb} KB` : undefined,
      })),
    )
    const chequeCopies: ChequeCopy[] = chequeRecords.flatMap((r) =>
      r.documents.map((d, i) => ({
        id: `${r.id}-doc-${i}`,
        name: d.name,
        sizeKb: d.sizeKb,
        chequeNumber: r.chequeEntries[i]?.chequeNumber ?? r.chequeEntries[0]?.chequeNumber ?? '—',
        uploadedAt: fmtDate(r.updatedAt),
        type: d.type,
      })),
    )
    const latestChq = chequeRecords[0]
    const dispatch = {
      postalMethod: courierOf(latestChq),
      receivedBy: latestChq?.receivedBy || '—',
      custody: latestChq?.handoverStaff || '—',
      docketNo: latestChq?.frPod || '—',
      podStatus: latestChq ? latestChq.acknowledgement : 'No cheques submitted',
      podDate: latestChq?.frPodDate || '—',
    }

    // API mode + Franchisee: other documents come from /my/legal/other-docs (own franchise only)
    const otherDocsMine = otherDocsAll.filter((r) => siteIds.has(r.siteId) || isFranchisee)
    const otherDocs = otherDocsMine

    // ── Notices (UAT 04.12.2026): ONLY the official legal notices the Legal team uploads (Other documents register,
    // category "Legal Notice"). Reminders / alerts / workflow notices stay in Notifications, not here.
    const notices = otherDocs
      .filter((r) => r.category === 'Legal Notice')
      .map((r) => ({
        id: r.id,
        at: r.createdAt || '',
        title: r.docTitle || 'Legal notice',
        text: [
          r.noticeType,
          r.issueDate ? `Dated ${r.issueDate}` : '',
          r.replyDueDate ? `Reply by ${r.replyDueDate}` : '',
          r.docRefNumber,
          r.issuingAuthority,
          r.remark,
        ]
          .filter(Boolean)
          .join(' · '),
        files: r.documents,
        status: r.status,
        atmId: r.atmId,
      }))
      .sort((x, y) => String(y.at).localeCompare(String(x.at)))

    // ── Progress through the legal sequence (LOI → Affidavit → Agreement → KYC → PVC) ──
    const docsOf = (kind: DocKind) => legalDocs.filter((d) => d.kind === kind)
    const steps: Step[] = LEGAL_SEQUENCE.map((key) => {
      const ds = docsOf(STEP_KIND[key])
      const tracks = sites.map((s) => s.legal?.[key]).filter(Boolean)
      const any = (f: (d: LegalDoc) => boolean) => ds.some(f)
      let state: StepState = 'not-started'
      let note = 'Not shared yet'
      if (
        any((d) => d.status === 'Resubmission Required') ||
        tracks.some((t) => t!.verification === 'Rejected' || t!.verification === 'Re-upload Required')
      ) {
        state = 'rejected'
        note = 'Rejected — upload again'
      } else if (any((d) => d.status === 'Action Required')) {
        state = 'todo'
        note = 'Sign and upload'
      } else if (any((d) => d.status === 'Under Review')) {
        state = 'waiting'
        note = 'With the Legal team'
      } else if (ds.length && ds.every((d) => d.status === 'Approved')) {
        state = 'done'
        note = 'Approved'
      } else if (tracks.length && tracks.every((t) => t!.final === 'Complete')) {
        state = 'done'
        note = 'Complete'
      } else if (tracks.some((t) => t!.upload === 'Uploaded')) {
        state = 'waiting'
        note = 'Being verified'
      }
      // KYC and PVC also have their own registers
      const set = (s: StepState, n: string) => {
        state = s
        note = n
      }
      if (key === 'KYC' && state !== 'rejected' && state !== 'done' && state !== 'todo') {
        if (own.some((k) => k.rejected)) set('rejected', 'Rejected — upload again')
        else if (kycStatus === 'Verified' && !ds.length) set('done', 'Verified')
        else if (kycStatus === 'In review' || own.length) set('waiting', 'With CRM for verification')
        else if (state === 'not-started') set('todo', 'Add your KYC documents')
      }
      if (key === 'PVC' && state !== 'rejected' && state !== 'done' && pvcRec) {
        if (pvcRec.status === 'Active') set('done', pvcRec.expiryDate ? `Valid till ${pvcRec.expiryDate}` : 'Active')
        else if (state !== 'todo') set('waiting', `PVC ${pvcRec.status.toLowerCase()}`)
      }
      return { key, state, note }
    })

    return {
      user,
      frId,
      franchise,
      sites,
      legal,
      load,
      reload: () => legalLoader.reload(),
      isFranchisee,
      legalSites,
      legalDocs,
      siteName,
      siteAtm,
      bank,
      address,
      kycStatus,
      kycDocs,
      pvcRecords,
      pvcRec,
      chequeRecords,
      cheques,
      chequeCopies,
      dispatch,
      otherDocs,
      notices,
      steps,
    }
  }, [user, frId, franchise, sites, siteIds, legal, load, pvcAll, chequeAll, otherDocsAll, kycOwn, serverUploads, wf])
}

export type LegalData = ReturnType<typeof useLegalData>
