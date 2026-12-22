// Settlement / payout bank account: mapped account, any change request under verification, the cheque/passbook on
// file, and the "request a new account" action (Finance › A/C change requests).
import { useState } from 'react'
import { Building2, Coins, FileCheck, Landmark, PlusCircle } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { MActionBar, MBanner, MButton, MCard, MFacts, MHero, MPill, MRow, MList, MScreen, MSection, MSheet, cx } from '@/mobile/ui'
import { maskNo, type AccountsData, type AccountsNav } from './shared'

export default function BankAccount({ d, type, nav }: { d: AccountsData; type: 'settlement' | 'payout'; nav: AccountsNav }) {
  const toast = useToast()
  const [doc, setDoc] = useState(false)
  const isS = type === 'settlement'
  const s = d.settlementSite
  const p = d.payoutSite
  const docFile = d.dossier?.documents?.[3]?.file?.name
  const info = isS
    ? {
        title: 'Settlement account',
        holder: s?.account?.holder ?? d.holderName,
        bank: s?.account?.bank ?? 'Not mapped',
        accountNo: maskNo(s?.account?.accountNo),
        ifsc: s?.account?.ifsc ?? '—',
        branch: s?.account ? `${s.account.branch} · ${s.account.type} · ${s.atmId}` : '—',
        docName: docFile ?? 'Cancelled_cheque.pdf',
        docLabel: 'Cancelled cheque',
        previewTitle: `${s?.account?.bank ?? 'Bank'} - Cancelled cheque`,
        status: s?.account ? `${s.account.approval} · settlement ${s.account.settlement}` : 'Pending',
        ok: s?.account?.approval === 'Approved',
      }
    : {
        title: 'Payout account',
        holder: d.holderName,
        bank: p?.payout?.bank || 'Not mapped',
        accountNo: maskNo(p?.payout?.accountNo),
        ifsc: p?.payout?.ifsc || '—',
        branch: p ? `Mapped to ${p.atmId}` : '—',
        docName: docFile ?? 'Passbook.pdf',
        docLabel: 'Cancelled cheque / passbook',
        previewTitle: `${p?.payout?.bank || 'Bank'} - Passbook / cheque`,
        status: p?.payout?.status ?? 'Pending',
        ok: p?.payout?.status === 'Mapped',
      }
  const pending = d.pendingRequests[type]
  const history = d.requestHistory(type)

  return (
    <MScreen>
      <MHero
        icon={isS ? Landmark : Coins}
        tone={info.ok ? 'brand' : 'amber'}
        eyebrow={info.title}
        title={info.bank}
        subtitle={info.status}
      />

      {pending ? (
        <MBanner tone="warning" title="Change request under verification">
          You asked for <b>{pending.bankName}</b> ({pending.accountNo}) on {pending.date}. Dexter Finance will approve it.
        </MBanner>
      ) : null}

      <MCard className="space-y-4 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[14px] font-bold text-slate-900">Primary {isS ? 'settlement' : 'payout'} bank</h3>
          <MPill tone={info.ok ? 'emerald' : 'amber'}>{info.ok ? 'Verified & mapped' : 'Approval pending'}</MPill>
        </div>
        <MFacts
          items={[
            { label: 'Account holder', value: info.holder },
            { label: 'Bank', value: info.bank },
            { label: 'Account no.', value: <span className="font-mono">{info.accountNo}</span> },
            { label: 'IFSC', value: <span className="font-mono">{info.ifsc}</span> },
          ]}
        />
        <MFacts cols={1} items={[{ label: 'Branch', value: info.branch }]} />
      </MCard>

      <MSection title="Document on file">
        <MList>
          <MRow
            icon={FileCheck}
            tone="sky"
            title={info.docLabel}
            subtitle={docFile ?? 'On file with Dexter'}
            onClick={() => setDoc(true)}
            right={<span className="text-[13px] font-semibold text-[#1e3f95]">View</span>}
            chevron={false}
          />
        </MList>
      </MSection>

      {history.length ? (
        <MSection title={`My account requests · ${history.length}`}>
          <MList>
            {history.map((r) => (
              <div key={r.id} className="px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-[14px] font-bold text-slate-900">{r.bankName}</span>
                  <MPill tone={r.status === 'Approved' ? 'emerald' : r.status === 'Rejected' ? 'rose' : 'amber'}>
                    {r.status === 'Pending' ? 'Pending' : r.status === 'Under Review' ? 'In verification' : r.status}
                  </MPill>
                </div>
                <p className="mt-0.5 text-[12px] text-slate-500">
                  {r.id} · <span className="font-mono">{r.accountNo}</span> · IFSC <span className="font-mono">{r.ifsc}</span> · {r.date}
                </p>
                <ReqSteps status={r.status} mapped={info.ok && r.status === 'Approved'} />
              </div>
            ))}
          </MList>
        </MSection>
      ) : null}

      <p className="px-1 text-[13px] text-slate-500">
        Need a different {isS ? 'settlement' : 'payout'} bank? Changes are checked by Dexter Finance first. Your old verified account stays
        in the history.
      </p>
      <MActionBar>
        <MButton block icon={PlusCircle} onClick={() => nav.open('bank-request', type)}>
          Request a new account
        </MButton>
      </MActionBar>

      <MSheet
        open={doc}
        title={info.previewTitle}
        subtitle={info.docName}
        onClose={() => setDoc(false)}
        footer={
          <>
            <MButton variant="secondary" block onClick={() => toast.info(`Downloading ${info.docName}…`)}>
              Download
            </MButton>
            <MButton block onClick={() => setDoc(false)}>
              Close
            </MButton>
          </>
        }
      >
        <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-[#eaf0fb] p-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <span className="flex items-center gap-1.5 text-[13px] font-bold text-slate-900 uppercase">
              <Building2 size={16} className="text-[#1e3f95]" />
              {(isS ? s?.account?.bank : p?.payout?.bank) || '—'}
            </span>
            <MPill tone="emerald">Verified</MPill>
          </div>
          <div className="pt-3">
            <MFacts
              items={[
                { label: 'Account holder', value: s?.account?.holder ?? d.holderName },
                {
                  label: 'Account no.',
                  value: <span className="font-mono">{maskNo(isS ? s?.account?.accountNo : p?.payout?.accountNo)}</span>,
                },
                { label: 'IFSC', value: <span className="font-mono">{(isS ? s?.account?.ifsc : p?.payout?.ifsc) || '—'}</span> },
                { label: 'Branch', value: (isS ? s?.account?.branch : '') || d.dossier?.branchName || '—' },
              ]}
            />
          </div>
          <p className="mt-3 border-t border-dashed border-slate-300 pt-2 text-[11px] text-slate-500">
            {isS ? `${s?.account?.type ?? ''} · mapped ${s?.account?.mappedOn ?? '—'}` : `Payout · ${p?.payout?.status ?? '—'}`} · Dexter
            CRM approved
          </p>
        </div>
      </MSheet>
    </MScreen>
  )
}

/** Pending → In verification (Dexter Finance) → Approved (Admin) → Mapped as the live account. */
function ReqSteps({ status, mapped }: { status: string; mapped: boolean }) {
  if (status === 'Rejected')
    return <p className="mt-1.5 text-[12px] font-semibold text-rose-600">Rejected by Dexter — see the e-mail for the reason.</p>
  const at = mapped ? 4 : status === 'Approved' ? 3 : status === 'Under Review' ? 2 : 1
  const steps = ['Pending', 'In verification', 'Approved', 'Mapped']
  return (
    <ol className="mt-2 grid grid-cols-4 gap-1">
      {steps.map((t, i) => (
        <li key={t} className="min-w-0">
          <span className={cx('block h-1.5 rounded-full', i < at ? 'bg-emerald-500' : 'bg-slate-200')} />
          <span className={cx('mt-1 block truncate text-[10.5px]', i < at ? 'font-semibold text-emerald-700' : 'text-slate-400')}>{t}</span>
        </li>
      ))}
    </ol>
  )
}
