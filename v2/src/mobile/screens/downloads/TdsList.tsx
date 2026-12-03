// TDS letters of the signed-in franchise only (UAT 16): view / download, every access logged.
import { Download, Eye, Lock, ReceiptText } from 'lucide-react'
import { accessTds, openTdsAsync, useTdsLetters } from '@/data/tdsLetters'
import { wlaFrUser } from '@/data/wlaStatements'
import { apiEnabled } from '@/lib/api'
import { dt, inr, useMobileFr } from '@/pages/operations/eod2/fmt'
import { useToast } from '~/ds/useToast'
import { MButton, MCard, MEmpty } from '../../ui'

export default function TdsList() {
  const toast = useToast()
  const frId = useMobileFr()
  const docs = useTdsLetters()
  // UAT 16 — strictly the mapped franchise's active documents.
  const mine = docs.filter((d) => d.frId === frId && d.status === 'Active')
  const act = (id: string, action: 'View' | 'Download') => {
    const ok = `${action === 'View' ? 'Opened' : 'Downloaded'} ${id}`
    if (apiEnabled) {
      // API mode: the server logs the access and serves the file (franchise-scoped)
      void openTdsAsync(id, action)
        .then(() => toast.success(ok, 'Logged.'))
        .catch(() => toast.error('Could not open the document', 'Check your connection and try again.'))
      return
    }
    const e = accessTds(id, frId, wlaFrUser(frId), action, 'Mobile App')
    if (e) toast.error(e)
    else toast.success(ok, 'Logged.')
  }
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-1.5 px-0.5 text-[12px] text-slate-500">
        <Lock size={13} /> Only TDS letters mapped to your franchise are shown.
      </p>
      {!mine.length ? (
        <MCard>
          <MEmpty icon={ReceiptText} title="No TDS letters yet" text="Finance uploads them here each quarter. Nothing to do until then." />
        </MCard>
      ) : (
        mine.map((d) => (
          <MCard key={d.id} className="p-3.5">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-50 text-[10px] font-extrabold text-rose-700">PDF</span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-slate-900">
                  {d.docType} · FY {d.fy}
                </p>
                <p className="mt-0.5 text-[12px] text-slate-500">
                  {d.period} · {d.tdsAmount ? `TDS ${inr(d.tdsAmount)} · ` : ''}uploaded {dt(d.uploadedAt)}
                </p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <MButton size="md" variant="secondary" icon={Eye} onClick={() => act(d.id, 'View')}>
                View
              </MButton>
              <MButton size="md" icon={Download} onClick={() => act(d.id, 'Download')}>
                Download
              </MButton>
            </div>
          </MCard>
        ))
      )}
    </div>
  )
}
