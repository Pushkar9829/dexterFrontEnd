// Circulars / notice board: published broadcasts addressed to franchisees (Communication › Broadcasts).
// Ones waiting for your acknowledgement come first; open one to read it in full and acknowledge it.
import { useMemo, useState } from 'react'
import { CheckCircle2, Clock, Megaphone, Pin } from 'lucide-react'
import { useFranchiseBroadcasts } from '../data/mobileFeeds'
import { fmtDateTime } from '../data/mobileSession'
import { useView } from '../nav'
import { MEmpty, MList, MPill, MScreen, MSegment, MStat, TONE, cx } from '../ui'
import { BroadcastRead } from './broadcasts/BroadcastRead'
import type { CircularItem } from './broadcasts/types'

const fileSize = (kb: number) => (kb < 1024 ? `${Math.ceil(kb)} KB` : `${(kb / 1024).toFixed(1)} MB`)

function Row({ b, onOpen }: { b: CircularItem; onOpen: () => void }) {
  const waiting = b.ackRequired && !b.acknowledged
  return (
    <button type="button" onClick={onOpen} className="flex min-h-[68px] w-full items-start gap-3 px-3.5 py-3 text-left active:bg-slate-50">
      <span className={cx('mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl', b.pinned ? TONE.rose.soft : TONE.violet.soft)}>
        {b.pinned ? <Pin size={18} /> : <Megaphone size={18} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 block text-[14px] leading-snug font-semibold text-slate-900">{b.title}</span>
        {b.subtitle ? <span className="mt-0.5 block truncate text-[13px] text-slate-500">{b.subtitle}</span> : null}
        <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-slate-400">
          <span className="font-semibold text-violet-700">{b.categoryLabel}</span>
          <span>{b.published}</span>
          <span className="truncate">· {b.department}</span>
        </span>
      </span>
      <span className="shrink-0 pt-0.5">
        {waiting ? (
          <MPill tone="amber">Needs OK</MPill>
        ) : b.acknowledged ? (
          <MPill tone="emerald">Done</MPill>
        ) : (
          <MPill tone="slate" dot={false}>
            Info
          </MPill>
        )}
      </span>
    </button>
  )
}

export default function Broadcasts() {
  const { list, acks, meta, acknowledge, markRead } = useFranchiseBroadcasts()
  const { view, id, open, close } = useView<'list' | 'read'>('list')
  const [cat, setCat] = useState('All')

  const items = useMemo<CircularItem[]>(
    () =>
      list.map((b) => {
        const m = meta[b.id]
        return {
          id: b.id,
          title: b.title,
          subtitle: b.subject,
          message: b.message,
          attachment: b.attachment && { ...b.attachment, ...(m?.sizeKb ? { size: fileSize(m.sizeKb) } : {}), fileId: m?.fileId },
          categoryLabel: b.type,
          priority: b.priority,
          published: m?.publishedAt ? fmtDateTime(m.publishedAt) : b.date,
          department: b.createdBy,
          pinned: b.priority === 'Critical' || b.priority === 'Urgent',
          ackRequired: b.ackRequired,
          acknowledged: !!acks[b.id],
          ackAt: acks[b.id],
        }
      }),
    [list, acks, meta],
  )

  const current = view === 'read' ? items.find((b) => b.id === id) : undefined
  if (current) return <BroadcastRead item={current} onRead={markRead} onAcknowledge={acknowledge} onDone={close} />

  // one filter per type that is on the board, named as Head Office named it
  const types = ['All', ...new Set(items.map((b) => b.categoryLabel))]
  const waiting = items.filter((b) => b.ackRequired && !b.acknowledged).length
  const done = items.filter((b) => b.acknowledged).length
  const shown = items
    .filter((b) => cat === 'All' || b.categoryLabel === cat)
    .map((b, i) => ({ b, i }))
    // Waiting for your OK first, then pinned (Critical / Urgent), then the board order.
    .sort(
      (x, y) =>
        Number(y.b.ackRequired && !y.b.acknowledged) - Number(x.b.ackRequired && !x.b.acknowledged) ||
        Number(y.b.pinned) - Number(x.b.pinned) ||
        x.i - y.i,
    )
    .map((x) => x.b)

  return (
    <MScreen>
      <div className="grid grid-cols-3 gap-2">
        <MStat label="Circulars" value={items.length} icon={Megaphone} tone="violet" />
        <MStat label="Need your OK" value={waiting} icon={Clock} tone="amber" />
        <MStat label="Acknowledged" value={done} icon={CheckCircle2} tone="emerald" />
      </div>

      <MSegment
        value={cat}
        onChange={setCat}
        options={types.map((c) => ({
          value: c,
          label: c,
          count: c === 'All' ? undefined : items.filter((b) => b.categoryLabel === c).length,
        }))}
      />

      {shown.length ? (
        <MList>
          {shown.map((b) => (
            <Row key={b.id} b={b} onOpen={() => open('read', b.id)} />
          ))}
        </MList>
      ) : (
        <MEmpty
          icon={Megaphone}
          title={cat === 'All' ? 'No circulars yet' : `No “${cat}” right now`}
          text="New circulars from Head Office will appear here."
        />
      )}
    </MScreen>
  )
}
