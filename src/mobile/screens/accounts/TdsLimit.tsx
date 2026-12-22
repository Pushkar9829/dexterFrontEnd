// TDS letters uploaded by Finance (download is logged) and the provisional dynamic limit.
import { useState } from 'react'
import { Download, FileText, Sliders } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { apiEnabled } from '@/lib/api'
import { accessTds, openTdsAsync } from '@/data/tdsLetters'
import { fmtDateTime } from '@/mobile/data/mobileSession'
import { MBanner, MButton, MCard, MEmpty, MHero, MList, MRow, MScreen, MSection, MStat } from '@/mobile/ui'
import { rs, type AccountsData } from './shared'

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
              subtitle={`${t.file.name} · ${fmtDateTime(t.uploadedAt)}`}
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
  const headroom = Math.max(0, d.clfTotal - d.pendingCash)
  return (
    <MScreen>
      <MHero
        icon={Sliders}
        tone="sky"
        eyebrow="Dynamic limit"
        title={rs(d.clfTotal)}
        subtitle="Active limit = CLF deposited for your ATMs"
      />
      <div className="grid grid-cols-2 gap-2.5">
        <MStat label="Active limit" value={rs(d.clfTotal)} tone="brand" />
        <MStat label="Available headroom" value={<span className="text-emerald-600">{rs(headroom)}</span>} tone="emerald" />
      </div>
      <MSection title="How it is worked out">
        <MBanner tone="info">
          Your limit is the total Cash Loading Fund (CLF) you have deposited for your ATMs ({d.clfRecords.length} deposits). Every new CLF
          deposit raises it by the same amount. Headroom = limit − CBR / cash loading amounts not yet approved ({rs(d.pendingCash)}).
        </MBanner>
      </MSection>
    </MScreen>
  )
}
