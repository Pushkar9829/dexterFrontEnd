// Everything the Legal screen shows, scoped to the signed-in franchise. Same stores, hooks and rules as the v1
// screen; only the presentation is new.
import { useMemo } from 'react'
import { DOCUMENTS } from '@/data/applications'
import { dossierFor } from '@/data/franchises'
import { LEGAL_SEQUENCE, type LegalDocKey } from '@/data/network'
import { useLegal, useLegalLoad, legalLoader, type DocKind, type LegalDoc } from '@/data/legal'
import { usePvcRecords } from '@/data/legalPvc'
import { chequesLoader, useChequeRecords, type ChequeEntry, type ChequeRecord } from '@/data/legalCheques'
import { useOtherDocRecords, type OtherDocRecord } from '@/data/legalOtherDocs'
import { legalIsFranchisee } from '@/data/legalApi'
import { useWorkflow } from '@/data/workflow'
import { kycUploadStore } from '@/mobile/data/mobileFeeds'
import { apiEnabled } from '@/lib/api'
import { todayIso } from '@/lib/format'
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
  fileId?: string
  fileSizeKb: number
  uploadedAt: string
  /** Same words as the admin review page; 'Uploaded' = demo mode only, still on this phone. */
  status: 'Approved' | 'To review' | 'Rejected' | 'Uploaded'
  decidedAt?: string
  rejected?: boolean
  verificationBadge?: string
  isMandatory?: boolean
  notes?: string
}

/** One cheque with the collection record (site) it belongs to. */
export type ChequeItem = { id: string; entry: ChequeEntry; rec: ChequeRecord }
/** A scan is stored on the collection record, not on one cheque, so it is never tied to a cheque number here. */
export type ChequeCopy = { id: string; name: string; sizeKb: number; type: string; fileId?: string; rec: ChequeRecord }
export type Notice = OtherDocRecord & { overdue: boolean }

export type StepState = 'done' | 'waiting' | 'rejected' | 'todo' | 'not-started'
export type Step = { key: LegalDocKey; state: StepState; note: string }

/** dd/mm/yyyy (legal stores) → yyyy-mm-dd, for comparing. */
const slashToIso = (s?: string) => (s && /^\d{2}\/\d{2}\/\d{4}$/.test(s) ? s.split('/').reverse().join('-') : (s ?? ''))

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
    // the onboarding dossier is demo data: never shown as real when the app runs on the server
    const dossier = franchise && !apiEnabled ? dossierFor(franchise) : undefined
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
      accountType: acc ? `${acc.type} settlement` : 'Not mapped',
      approval: acc?.approval as string | undefined,
      beneficiary: acc?.holder ?? dossier?.nameOnCheque ?? (apiEnabled ? undefined : franchise?.name) ?? '—',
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
    const st: KycDoc['status'] = franchise?.kyc === 'Verified' ? 'Approved' : 'To review'
    const fromDossier: KycDoc[] = (dossier?.documents ?? []).flatMap((d, i) =>
      d.status === 'Yes' && d.file
        ? [
            {
              id: `dossier-${i}`,
              docType: DOCUMENTS[i] ?? 'Document',
              docNumber: '—',
              fileName: d.file.name,
              fileSizeKb: Math.round(d.file.size / 1024),
              uploadedAt: fmtDate(franchise?.updatedAt),
              status: st,
              verificationBadge: st === 'Approved' ? 'Verified by CRM (Franchise KYC)' : 'With CRM for verification',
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
          fileId: k.file.fileId,
          fileSizeKb: Math.max(1, Math.round(k.file.size / 1024)),
          uploadedAt: fmtDateTime(k.uploadedAt),
          status: k.status === 'Pending Verification' ? ('To review' as const) : k.status,
          decidedAt: k.reviewedAt ? fmtDateTime(k.reviewedAt) : undefined,
          rejected: k.status === 'Rejected',
          verificationBadge:
            k.status === 'Approved'
              ? `Approved by ${k.reviewedByName ?? 'CRM'}${k.reviewRemark ? ` — ${k.reviewRemark}` : ''}`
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
    const cheques: ChequeItem[] = chequeRecords.flatMap((rec) =>
      rec.chequeEntries.map((entry, i) => ({ id: `${rec.id}-${entry.id}-${i}`, entry, rec })),
    )
    const chequeCopies: ChequeCopy[] = chequeRecords.flatMap((rec) =>
      rec.documents.map((d, i) => ({ id: `${rec.id}-doc-${i}`, name: d.name, sizeKb: d.sizeKb, type: d.type, fileId: d.fileId, rec })),
    )
    const acks = [...new Set(chequeRecords.map((x) => x.acknowledgement))]
    const chequeAck = acks.length > 1 ? `${chequeRecords.filter((x) => x.acknowledgement === 'Pending').length} pending` : acks[0]

    // API mode + Franchisee: other documents come from /my/legal/other-docs (own franchise only)
    const otherDocsMine = otherDocsAll.filter((r) => siteIds.has(r.siteId) || isFranchisee)
    const otherDocs = otherDocsMine

    // ── Notices (UAT 04.12.2026): ONLY the official legal notices the Legal team uploads (Other documents register,
    // category "Legal Notice"). Reminders / alerts / workflow notices stay in Notifications, not here.
    const notices: Notice[] = otherDocs
      .filter((r) => r.category === 'Legal Notice')
      .map((r) => {
        const due = slashToIso(r.replyDueDate)
        // same rule as the admin notice list
        return { ...r, overdue: !!due && due < todayIso() && !['Verified', 'Archived'].includes(r.status) }
      })
      .sort((x, y) => slashToIso(y.issueDate).localeCompare(slashToIso(x.issueDate)))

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
      // cheques have their own list: without it a cheque just sent would not show
      reload: () => Promise.all([legalLoader.reload(), chequesLoader.reload()]),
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
      chequeAck,
      otherDocs,
      notices,
      steps,
    }
  }, [user, frId, franchise, sites, siteIds, legal, load, pvcAll, chequeAll, otherDocsAll, kycOwn, serverUploads, wf])
}

export type LegalData = ReturnType<typeof useLegalData>
