// Read-only cards of the stage view: TIS (stage 2), franchise & site information (stage 1), final status (stage 7).
// Labels follow the admin screens (TabTis, InstallationRecord).
import { CheckCircle2 } from 'lucide-react'
import { useFranchises } from '@/data/franchises'
import { useSecurityDeposits } from '@/data/financeSdStore'
import { tisWorksFor, useSites } from '@/data/network'
import { modelOf } from '@/data/projects'
import { apiEnabled } from '@/lib/api'
import { fmtDay, fmtDayTime } from '@/lib/format'
import { useToast } from '@/ds/useToast'
import { franchiseContactOf, installCompletion, overallStatus, type InstallRecord } from '@/data/siteInstallation'
import { MBanner, MCard, MFacts, MSection } from '@/mobile/ui'
import { openFile } from '../accounts/gstApi'
import { adminRemarkText } from './shared'

/** Stage 2 · TIS (view only here): entered by the Dexter project team on the site's TIS record. */
export function TisCard({ r }: { r: InstallRecord }) {
  const toast = useToast()
  const { sites } = useSites()
  const site = sites.find((s) => s.siteId === r.siteId)
  const t = site?.tis ?? r.tisRegister
  if (!t)
    return (
      <MCard className="p-3.5 text-[13px] text-slate-500">The Dexter project team has not entered the TIS details for this site yet.</MCard>
    )
  const step = site?.steps?.tis?.status
  return (
    <>
      <MCard className="p-3.5">
        <MFacts
          cols={1}
          items={[
            { label: 'TIS created by', value: t.otherName ? `${t.createdBy} — ${t.otherName}` : t.createdBy },
            { label: 'Responsible person or entity', value: t.responsible },
            { label: 'TIS creation date', value: fmtDay(t.createdOn) },
            { label: 'TIS close date', value: fmtDay(t.closedOn) },
            step ? { label: 'TIS step', value: step } : null,
            { label: 'Site model', value: t.model },
            { label: 'DB box', value: r.readiness.db_box?.status ?? 'Pending' },
            { label: 'Electrical work', value: r.readiness.electrical_work?.status ?? 'Pending' },
          ]}
        />
      </MCard>
      {t.works && Object.keys(t.works).length ? (
        <MSection title="TIS works">
          <MCard className="p-3.5">
            <MFacts
              items={tisWorksFor(t.model).map((w) => {
                const work = t.works?.[w.key]
                const photo = work?.photoFileId
                return {
                  label: w.label,
                  value: (
                    <>
                      {work?.status ?? 'Pending'}
                      {photo ? (
                        <button
                          type="button"
                          className="ml-2 font-semibold text-[#1453ca] underline"
                          onClick={() => void openFile(photo).catch((e: Error) => toast.error('Could not open the photo', e.message))}
                        >
                          Photo
                        </button>
                      ) : null}
                    </>
                  ),
                }
              })}
            />
          </MCard>
        </MSection>
      ) : null}
    </>
  )
}

export function InfoCard({ r }: { r: InstallRecord }) {
  const { sites } = useSites()
  const frs = useFranchises()
  const deposits = useSecurityDeposits()
  const site = sites.find((s) => s.siteId === r.siteId)
  const fr = frs.find((f) => f.id === r.frId)
  // v1 (Sumit) "1. Franchise & Site Information" — same labels and order; v2's extra facts follow.
  const fc = franchiseContactOf(fr, r.franchiseContact)
  const sd = deposits.find((d) => d.siteId === r.siteId || (!!site && !!site.atmId && d.atmId === site.atmId))
  // live mode: the franchise does not load the finance register; its deposit step comes with the site
  const sdStatus = sd?.status || (apiEnabled ? site?.steps?.sdMapping?.status : 'No deposit on record')
  return (
    <MCard className="p-3.5">
      <MFacts
        cols={1}
        items={[
          { label: 'Site ID', value: r.siteId },
          { label: 'ATM ID', value: r.atmId || site?.atmId || 'Pending (Tech live)' },
          { label: 'Name of Franchisee', value: fr?.name ?? r.franchiseContact?.name ?? r.frId },
          { label: 'FR Contact Number', value: fc.mobile },
          { label: 'FR Email', value: fc.email },
          { label: 'Site Location', value: site ? `${site.address}, ${site.district}, ${site.state} – ${site.pin}` : '' },
          { label: 'Model', value: site ? modelOf(site) : '' },
          { label: 'SD Status', value: sdStatus },
          r.franchiseContact
            ? {
                label: 'Master / Super Master',
                value: [r.franchiseContact.mf?.name, r.franchiseContact.smf?.name].filter(Boolean).join(' / ') || 'Direct',
              }
            : null,
          { label: 'Project Executive', value: r.executive },
          { label: 'CRM Executive', value: r.crmExecutive },
          { label: 'Started at', value: fmtDayTime(r.startedAt) },
          { label: 'Target date', value: fmtDay(r.targetDate) },
        ]}
      />
    </MCard>
  )
}

export function FinalCard({ r }: { r: InstallRecord }) {
  const e = r.engineers ?? {}
  return (
    <>
      <MCard className="p-3.5">
        <MFacts
          items={[
            {
              label: 'Overall Status',
              value: overallStatus(r) === 'Complete' ? 'Complete' : `Incomplete (${installCompletion(r).pct}%)`,
            },
            { label: 'Status Date', value: r.statusDate },
            { label: 'Submission', value: r.franchiseSubmittedAt ? `Submitted ${fmtDay(r.franchiseSubmittedAt)}` : 'Not submitted' },
            { label: 'CRM verification', value: r.submittedAt ? `Verified by ${r.submittedBy} · ${fmtDay(r.submittedAt)}` : 'Pending' },
            { label: 'Admin approval', value: r.approval },
            { label: 'Approved by', value: r.approvedBy },
            { label: 'Approval date & time', value: fmtDayTime(r.approvedAt) },
          ]}
        />
      </MCard>
      {r.approval === 'Approved' ? (
        <MBanner tone="success" title="Site approved">
          <span className="inline-flex items-center gap-1">
            <CheckCircle2 size={13} /> Final approval received.
          </span>
        </MBanner>
      ) : null}
      {r.status === 'Rejected by Admin' ? (
        <MBanner tone="error" title="Correction remarks">
          {adminRemarkText(r)}
        </MBanner>
      ) : null}
      <MSection title="Engineers Contact Details">
        <MCard className="p-3.5">
          <MFacts
            items={[
              { label: 'ATM Engineer Name', value: e.atmEngineerName },
              { label: 'ATM Engineer Number', value: e.atmEngineerNumber },
              { label: 'UPS Engineer Name', value: e.upsEngineerName },
              { label: 'UPS Engineer Number', value: e.upsEngineerNumber },
              { label: 'Network Engineer Name', value: e.networkEngineerName },
              { label: 'Network Engineer Number', value: e.networkEngineerNumber },
            ]}
          />
        </MCard>
      </MSection>
    </>
  )
}
