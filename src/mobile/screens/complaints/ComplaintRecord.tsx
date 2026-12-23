// One complaint: status and SLA, docket, details, remark, attachments and the history of status changes.
import { useEffect } from 'react'
import { FileText, Film, Image as ImageIcon } from 'lucide-react'
import { apiEnabled } from '@/lib/api'
import { fetchComplaint } from '@/data/complaintsApi'
import { sla, nowMs, type Complaint } from '@/data/complaints'
import { useSites } from '@/data/network'
import { useToast } from '@/ds/useToast'
import { openFile } from '../accounts/gstApi'
import { fmtDateTime } from '@/mobile/data/mobileSession'
import { MBanner, MButton, MEmpty, MFacts, MList, MPill, MRow, MScreen, toneOfStatus } from '@/mobile/ui'
import { MBlock, MTimeline } from './parts'
import { STATUS_TONE, flmOf, isPhoto, isVideo, problemOf, slaFlag, statusOf } from './model'

export function ComplaintRecord({ c, onBack }: { c: Complaint | undefined; onBack: () => void }) {
  // API mode: refresh this complaint (with its history) once; the list call may not carry the full audit trail.
  const id = c?.id
  const toast = useToast()
  const { sites } = useSites()
  useEffect(() => {
    if (apiEnabled && id) fetchComplaint(id).catch(() => undefined)
  }, [id])

  if (!c)
    return (
      <MScreen>
        <MEmpty
          title="Complaint not found"
          text="It may belong to another franchise. Go back to your list."
          action={
            <MButton variant="soft" onClick={onBack}>
              Back to my complaints
            </MButton>
          }
        />
      </MScreen>
    )

  const s = statusOf(c)
  const flag = slaFlag(c)
  const info = sla(c, nowMs())
  const remark = c.details.replace(/\s*\(FLM: (Not )?Done\)\s*$/, '')
  const history = [
    ...c.audit.map((a, i) => ({ key: `a${i}`, at: a.at, title: a.title, meta: a.meta })),
    ...c.escalations.map((e, i) => ({ key: `e${i}`, at: e.at, title: `Escalated to level ${e.level}`, meta: e.note })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

  return (
    <MScreen>
      <MBlock>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[18px] font-bold text-slate-900">{c.id}</p>
            <p className="mt-0.5 text-[13px] text-slate-500">
              Docket no. {c.docket || 'NA'} · Ticket no. {c.ticketNo || 'awaited (3–5 h)'}
            </p>
          </div>
          <MPill tone={STATUS_TONE[s]}>{s}</MPill>
        </div>
        <p className="mt-3 text-[15px] font-semibold text-slate-800">{problemOf(c)}</p>
      </MBlock>

      {flag?.tone === 'rose' ? (
        <MBanner tone="error" title="Past the resolution time">
          {flag.label}. The help desk has been alerted; call them if the ATM is still down.
        </MBanner>
      ) : c.status === 'Closed' ? (
        <MBanner tone={info.met ? 'success' : 'warning'}>{info.label}</MBanner>
      ) : (
        <MBanner tone={flag ? 'warning' : 'info'}>{info.label} (resolution target)</MBanner>
      )}

      <MBlock title="Details">
        <MFacts
          items={[
            { label: 'ATM ID', value: c.atmId },
            { label: 'Site ID', value: sites.find((x) => x.atmId === c.atmId)?.siteId },
            { label: 'Email subject', value: c.title },
            { label: 'Issue category', value: problemOf(c) },
            { label: 'Priority', value: c.priority },
            { label: 'FLM status', value: flmOf(c) },
            { label: 'Department', value: c.department },
            { label: 'Complaint receiving date', value: fmtDateTime(c.receivedAt) },
            { label: 'Sub-status', value: c.subStatus },
            c.closedAt ? { label: 'Complaint closure date', value: fmtDateTime(c.closedAt) } : null,
            { label: 'Owner', value: c.owner },
            { label: 'Last action', value: c.lastAction },
          ]}
        />
      </MBlock>

      <MBlock title="Issue remark">
        <p className="text-[14px] whitespace-pre-line text-slate-700">{remark || '—'}</p>
        {c.remark ? <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[13px] text-slate-600">Help desk: {c.remark}</p> : null}
        {c.outcomeRemark ? (
          <p className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800">
            {c.outcome}: {c.outcomeRemark}
          </p>
        ) : null}
      </MBlock>

      <section>
        <h3 className="mb-2 px-0.5 text-[13px] font-bold tracking-wide text-slate-500 uppercase">Attachments</h3>
        {c.attachments.length ? (
          <MList>
            {c.attachments.map((a, i) => (
              <MRow
                key={a}
                icon={isPhoto(a) ? ImageIcon : isVideo(a) ? Film : FileText}
                tone="sky"
                title={apiEnabled ? `File ${i + 1}` : a}
                subtitle={apiEnabled ? 'Tap to open' : isPhoto(a) ? 'Photo' : isVideo(a) ? 'Video' : 'File'}
                onClick={
                  apiEnabled ? () => void openFile(a).catch((e: Error) => toast.error('Could not open the file', e.message)) : undefined
                }
              />
            ))}
          </MList>
        ) : (
          <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-3 text-[13px] text-slate-500">
            No photo or video was attached.
          </p>
        )}
      </section>

      <MBlock title="History">
        <MTimeline
          items={history.map((h) => ({
            key: h.key,
            title: h.title,
            meta: h.meta,
            at: fmtDateTime(h.at),
            tone: toneOfStatus(h.title) === 'slate' ? 'brand' : toneOfStatus(h.title),
          }))}
        />
      </MBlock>
    </MScreen>
  )
}
