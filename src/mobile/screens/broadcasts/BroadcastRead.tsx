// One circular, full text, with the acknowledge action (confirmed first) when Head Office asks for it.
import { useEffect, useState } from 'react'
import { CheckCircle2, Megaphone, Paperclip, Pin } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { fmtDateTime } from '@/mobile/data/mobileSession'
import { MActionBar, MBanner, MButton, MCard, MConfirm, MFacts, MPill, MScreen } from '@/mobile/ui'
import { openFile } from '../accounts/gstApi'
import type { CircularItem } from './types'

export function BroadcastRead({
  item,
  onRead,
  onAcknowledge,
  onDone,
}: {
  item: CircularItem
  onRead: (id: string) => void
  onAcknowledge: (id: string) => Promise<boolean>
  onDone: () => void
}) {
  const toast = useToast()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  // reading it is recorded once, when it is opened
  useEffect(() => onRead(item.id), [item.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const file = item.attachment
  const openAttachment = () => {
    if (file?.fileId)
      void openFile(file.fileId).catch(() =>
        toast.error('Could not open the file', 'Ask your CRM executive for a copy if this keeps happening.'),
      )
  }
  const acknowledge = async () => {
    setBusy(true)
    const ok = await onAcknowledge(item.id)
    setBusy(false)
    setConfirm(false)
    if (!ok) return
    toast.success('Acknowledged', item.title)
    onDone()
  }
  return (
    <MScreen>
      <MCard className="p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <MPill tone="violet" dot={false}>
            {item.categoryLabel}
          </MPill>
          {item.pinned ? (
            <MPill tone="rose" dot={false}>
              <Pin size={11} /> {item.priority}
            </MPill>
          ) : item.priority === 'Important' ? (
            <MPill tone="amber" dot={false}>
              {item.priority}
            </MPill>
          ) : null}
        </div>
        <h2 className="mt-2 text-[18px] leading-snug font-bold text-slate-900">{item.title}</h2>
        {item.subtitle ? <p className="mt-1 text-[14px] text-slate-500">{item.subtitle}</p> : null}
        <div className="mt-4 border-t border-slate-100 pt-4 text-[15px] leading-relaxed whitespace-pre-line text-slate-700">
          {item.message}
        </div>
        {file ? (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-[13px] font-semibold text-slate-700">
            <Paperclip size={16} className="shrink-0 text-slate-400" />
            <span className="min-w-0 flex-1 truncate">{file.name}</span>
            <span className="text-[12px] font-normal text-slate-500">{file.size}</span>
            {file.fileId ? (
              <button type="button" onClick={openAttachment} className="min-h-9 px-1 font-semibold text-[#1453ca] underline">
                Open
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="mt-4 border-t border-slate-100 pt-4">
          <MFacts
            items={[
              { label: 'Published', value: item.published },
              { label: 'Author', value: item.department },
            ]}
          />
        </div>
      </MCard>

      {item.acknowledged ? (
        <MBanner tone="success" title="Acknowledged">
          You confirmed reading this on {fmtDateTime(item.ackAt)}.
        </MBanner>
      ) : item.ackRequired ? (
        <MActionBar>
          <MButton block icon={CheckCircle2} onClick={() => setConfirm(true)}>
            I have read this
          </MButton>
        </MActionBar>
      ) : (
        <p className="flex items-center justify-center gap-2 text-[13px] text-slate-500">
          <Megaphone size={15} /> For your information, no reply needed.
        </p>
      )}

      <MConfirm
        open={confirm}
        busy={busy}
        title="Acknowledge this circular?"
        text={
          <>
            Head Office will see that you have read and understood <strong className="text-slate-800">“{item.title}”</strong>. This can’t be
            undone.
          </>
        }
        confirmLabel="Acknowledge"
        onClose={() => setConfirm(false)}
        onConfirm={() => void acknowledge()}
      />
    </MScreen>
  )
}
