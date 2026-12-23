// My profile: who is signed in, their franchise (Franchise Master, read-only), account security / KYC status,
// links to help and policies, and sign out. Admin preview roles can switch the franchise being previewed.
import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, FileText, Fingerprint, Headphones, LogOut, ShieldCheck, Ticket, BadgeCheck } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useSecurity } from '@/data/security'
import { apiEnabled, get } from '@/lib/api'
import { usePvcRecords } from '@/data/legalPvc'
import { MobileFrBar } from '@/modules/operations/eod/MobileFrBar'
import { fmtDateTime, mobileSignOut, relTime, useMobileUser, useMyScope } from '../data/mobileSession'
import { useMobileNav } from '../nav'
import { fmtDay } from '@/lib/format'
import { MButton, MCard, MConfirm, MFacts, MList, MPill, MRow, MScreen, MSection } from '../ui'

/** GET /my/franchise: agreement facts of the signed-in franchise (franchise users only, not the staff preview). */
type Agreement = { agreementNo?: string; agreementValidTill?: string; reportingManager?: string }
function useAgreement(frId: string, enabled: boolean) {
  const [got, setGot] = useState<{ frId: string; data: Agreement | null } | null>(null)
  useEffect(() => {
    if (!enabled) return
    let live = true
    get<Agreement>('/my/franchise')
      .then((data) => live && setGot({ frId, data }))
      .catch(() => live && setGot({ frId, data: null }))
    return () => {
      live = false
    }
  }, [frId, enabled])
  return enabled && got?.frId === frId ? got.data : undefined
}

function StatusPill({ ok, text }: { ok: boolean; text: string }) {
  return <MPill tone={ok ? 'emerald' : 'amber'}>{text}</MPill>
}

export default function Profile() {
  const user = useMobileUser()
  const { go } = useMobileNav()
  const navigate = useNavigate()
  const { franchise, sites, siteIds, frId } = useMyScope()
  const security = useSecurity()
  const { records: pvcRecords } = usePvcRecords()
  const [confirmOut, setConfirmOut] = useState(false)
  const agreement = useAgreement(frId, apiEnabled && user?.role === 'Franchisee')
  if (!user) return null

  const account = security.accounts.find((a) => a.id === user.accountId)
  const primary = sites[0]
  const pvc = pvcRecords.filter((r) => siteIds.has(r.siteId)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  const pvcTrack = sites.map((s) => s.legal?.PVC).filter(Boolean)
  const pvcDone = pvcTrack.length > 0 && pvcTrack.every((t) => t!.final === 'Complete')
  const kycTrack = sites.map((s) => s.legal?.KYC).filter(Boolean)
  const kycDone = franchise?.kyc === 'Verified' || (kycTrack.length > 0 && kycTrack.every((t) => t!.final === 'Complete'))
  const pvcOk = pvc ? pvc.status === 'Active' : pvcDone

  const signOut = () => {
    setConfirmOut(false)
    // Same as v1 handleLogout: end the shared session; the app starts again from Home after the next sign-in.
    mobileSignOut()
    navigate('/mobile', { replace: true })
  }

  return (
    <MScreen>
      {/* Who */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0c3e98] to-[#1453ca] p-5 text-white shadow-md">
        <span aria-hidden className="absolute -top-10 -right-10 h-32 w-32 rounded-full bg-white/10" />
        <div className="relative flex items-center gap-4">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full border-2 border-white/70 bg-white/15 text-[22px] font-bold">
            {user.initials}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-[19px] leading-tight font-bold">{user.name}</h2>
            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold">
              <BadgeCheck size={12} /> {user.roleTitle}
            </span>
            <p className="mt-1.5 truncate text-[13px] text-white/85">{user.showing?.name ?? franchise?.name ?? frId}</p>
            <p className="truncate text-[12px] text-white/70">
              {frId} · {user.franchiseCode}
              {franchise ? ` · ${franchise.tier}` : ''}
            </p>
          </div>
        </div>
      </section>

      <MCard className="p-4">
        <MFacts
          items={[
            { label: 'Mobile', value: user.phone },
            { label: 'Email', value: user.email },
            { label: 'Primary site', value: primary?.siteId ?? '' },
            { label: 'Primary ATM', value: primary?.atmId ?? '' },
            { label: 'Mapped sites', value: `${sites.length} (${sites.filter((s) => s.operational).length} live)` },
            { label: 'City / state', value: franchise ? `${franchise.city}, ${franchise.state}` : '' },
          ]}
        />
        <div className="mt-3 border-t border-slate-100 pt-3">
          <MFacts
            cols={1}
            items={[
              {
                label: 'Last sign-in before this one',
                value: user.prevLoginAt ? `${relTime(user.prevLoginAt)} · ${fmtDateTime(user.prevLoginAt)}` : 'This is your first sign-in',
              },
            ]}
          />
        </div>
      </MCard>

      {agreement ? (
        <MSection title="Agreement">
          <MCard className="p-4">
            <MFacts
              items={[
                { label: 'Agreement no.', value: agreement.agreementNo },
                { label: 'Valid till', value: agreement.agreementValidTill ? fmtDay(agreement.agreementValidTill) : '' },
                { label: 'Reporting manager', value: agreement.reportingManager },
              ]}
            />
          </MCard>
        </MSection>
      ) : agreement === null ? (
        <MSection title="Agreement">
          <MCard className="p-4 text-[13px] text-slate-500">Could not load your agreement details. Open this page again to retry.</MCard>
        </MSection>
      ) : null}

      <MSection title="Security & KYC">
        <MList>
          <MRow
            icon={BadgeCheck}
            tone={kycDone ? 'emerald' : 'amber'}
            title="Franchise KYC"
            right={<StatusPill ok={kycDone} text={franchise?.kyc ?? (kycDone ? 'Verified' : 'Pending')} />}
          />
          {/* live mode: the app is not told whether two-step sign-in is on, so it does not claim either way */}
          {!apiEnabled ? (
            <MRow
              icon={Fingerprint}
              tone={account?.mfaEnrolled ? 'emerald' : 'amber'}
              title="Two-step sign-in"
              subtitle={account?.mfaEnrolled ? account.mfaMethod : undefined}
              right={<StatusPill ok={!!account?.mfaEnrolled} text={account?.mfaEnrolled ? 'On' : 'Not set up'} />}
            />
          ) : null}
          <MRow
            icon={pvcOk ? CheckCircle2 : AlertTriangle}
            tone={pvcOk ? 'emerald' : 'amber'}
            title="Police verification (PVC)"
            subtitle={pvc?.expiryDate ? `Expiry date ${fmtDay(pvc.expiryDate)}` : undefined}
            right={<StatusPill ok={pvcOk} text={pvc ? pvc.status : pvcDone ? 'Complete' : 'Pending'} />}
          />
        </MList>
      </MSection>

      {/* Admin / Super Admin preview only: switch the franchise being previewed */}
      {user.isPreview ? (
        <MSection title="Preview as franchise (admin only)">
          <MobileFrBar />
        </MSection>
      ) : null}

      <MSection title="Help & policies">
        <MList>
          <MRow icon={Headphones} tone="sky" title="Help desk" subtitle="Engineers and support numbers" onClick={() => go('contact')} />
          <MRow icon={Ticket} tone="rose" title="My tickets" subtitle="Complaints you have raised" onClick={() => go('complaints')} />
          <MRow icon={FileText} tone="slate" title="Terms of use" onClick={() => go('terms')} />
          <MRow icon={ShieldCheck} tone="slate" title="Privacy policy" onClick={() => go('privacy')} />
        </MList>
      </MSection>

      <MButton variant="danger-soft" block icon={LogOut} onClick={() => setConfirmOut(true)}>
        Sign out
      </MButton>

      <MConfirm
        open={confirmOut}
        title="Sign out of the app?"
        text="You will need your password or a one-time code to sign in again."
        confirmLabel="Sign out"
        tone="danger"
        onConfirm={signOut}
        onClose={() => setConfirmOut(false)}
      />
    </MScreen>
  )
}
