// TDS letters uploaded by Finance (download is logged) and the provisional dynamic limit.
import { useState } from 'react'
import { Download, FileText, Sliders } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { apiEnabled } from '@/lib/api'
import { accessTds, openTdsAsync } from '@/data/tdsLetters'
import { fmtDateTime } from '@/mobile/data/mobileSession'
import { MBanner, MButton, MCard, MEmpty, MHero, MList, MPill, MRow, MScreen, MSection, MStat } from '@/mobile/ui'
import { monthText, rs, type AccountsData } from './shared'

export function Tds({ d }: { d: AccountsData }) {
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const download = async (id: string, name: string) => {
    if (apiEnabled) {
      setBusy(id)
      try {
        await openTdsAsync(id, 'Download')
      } catch (e) {
        toast.error('Download failed', e instanceof Error ? e.message : undefined)
      } finally {
        setBusy(null)
      }
      return
    }
    accessTds(id, d.frId, d.user?.name ?? 'Franchise', 'Download', 'Mobile App')
    toast.success(name, 'Download logged.')
  }
  return (
    <MScreen>
      <p className="px-1 text-[13px] text-slate-500">TDS certificates uploaded by the Dexter Finance team for your franchise.</p>
      {d.tdsMine.length === 0 ? (
        <MCard>
          <MEmpty
            icon={FileText}
            title="No TDS documents yet"
            text="Finance uploads them every quarter. You will get a notification when one is ready."
          />
        </MCard>
      ) : (
        <MList>
          {d.tdsMine.map((t) => (
            <MRow
              key={t.id}
              icon={FileText}
              tone="sky"
              title={`${t.docType} · ${t.period} ${t.fy}`}
              subtitle={
                <>
                  {[t.month ? monthText(t.month) : '', t.atmId ? `ATM ${t.atmId}` : '', fmtDateTime(t.uploadedAt)]
                    .filter(Boolean)
                    .join(' · ')}
                  <br />
                  {t.remarks || t.file.name}
                </>
              }
              right={
                <MButton size="md" variant="soft" icon={Download} loading={busy === t.id} onClick={() => void download(t.id, t.file.name)}>
                  Get
                </MButton>
              }
            />
          ))}
        </MList>
      )}
    </MScreen>
  )
}

export function DynamicLimit({ d }: { d: AccountsData }) {
  const x = d.dynLimit
  if (!x.sites)
    return (
      <MScreen>
        <MCard>
          <MEmpty icon={Sliders} title="No Self Funding ATM" text="The dynamic limit applies to Self Funding ATMs only." />
        </MCard>
      </MScreen>
    )
  return (
    <MScreen>
      <MHero
        icon={Sliders}
        tone={x.over ? 'rose' : 'sky'}
        eyebrow="Available"
        title={rs(x.available)}
        subtitle={`${x.sites} Self Funding ATM${x.sites === 1 ? '' : 's'}`}
      />
      <div className="grid grid-cols-2 gap-2.5">
        <MStat label="Limit (approved CLF)" value={rs(x.limit)} tone="brand" />
        <MStat label="Utilized" value={<span className="text-amber-600">{rs(x.utilized)}</span>} tone="amber" />
      </div>
      <div className="flex items-center justify-between gap-2 px-1 text-[13px]">
        <span className="text-slate-500">Status</span>
        <MPill tone={x.over ? 'rose' : 'emerald'}>{x.over ? 'Over limit' : 'Within limit'}</MPill>
      </div>
      <MSection title="How it is worked out">
        <MBanner tone="info">
          Limit = approved CLF of your Self Funding ATMs. Only an approved CLF raises it; one still being checked does not count. Utilized =
          cash loading sent but not yet approved. Available = limit − utilized.
        </MBanner>
      </MSection>
    </MScreen>
  )
}
