// Counter 01 / Counter 02 slip pickers (camera or file) with preview, and the remark with voice typing.
import { useEffect, useRef, useState } from 'react'
import { Camera, Eye, FileText, Mic, MicOff, Upload, X } from 'lucide-react'
import { useToast } from '~/ds/useToast'
import { MButton, MCard, MField, MPill, MSheet, MTextarea, cx } from '../../ui'
import { slipFrom, type SlipFile } from './form'

function SlipPicker({ n, slip, onSlip }: { n: 1 | 2; slip: SlipFile | null; onSlip: (s: SlipFile | null) => void }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const camRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState(false)
  // Picker cancelled → no file → keep what we had (v1 invented a placeholder slip here).
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (f) onSlip(slipFrom(f))
    e.target.value = ''
  }
  const label = `Counter 0${n} slip`
  const isImage = !!slip?.type?.startsWith('image/')
  return (
    <MCard className="p-3.5">
      <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={pick} />
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} />
      <div className="flex items-center justify-between gap-2">
        <p className="text-[14px] font-bold text-slate-900">{label}</p>
        {slip ? <MPill tone="emerald">Attached</MPill> : <MPill tone="slate">Not attached</MPill>}
      </div>
      {slip ? (
        <div className="mt-2.5 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 px-3 py-2.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-emerald-600">
            <FileText size={19} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-slate-900">{slip.name}</span>
            <span className="text-[11px] text-slate-500">
              {slip.size} · added at {slip.uploadedAt}
            </span>
          </span>
          <button type="button" aria-label={`View ${label}`} onClick={() => setPreview(true)} className="grid h-10 w-10 place-items-center rounded-lg text-[#1e3f95] active:bg-white">
            <Eye size={18} />
          </button>
          <button type="button" aria-label={`Remove ${label}`} onClick={() => onSlip(null)} className="grid h-10 w-10 place-items-center rounded-lg text-slate-500 active:bg-white">
            <X size={18} />
          </button>
        </div>
      ) : (
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <MButton variant="soft" size="md" icon={Camera} onClick={() => camRef.current?.click()}>
            Take photo
          </MButton>
          <MButton variant="secondary" size="md" icon={Upload} onClick={() => fileRef.current?.click()}>
            Upload
          </MButton>
        </div>
      )}
      <MSheet open={preview && !!slip} title={label} subtitle={slip?.name} onClose={() => setPreview(false)}>
        {slip?.previewUrl && isImage ? (
          <img src={slip.previewUrl} alt={label} className="w-full rounded-xl border border-slate-200" />
        ) : slip?.previewUrl ? (
          <a href={slip.previewUrl} target="_blank" rel="noreferrer" className="flex h-12 items-center justify-center rounded-xl bg-[#eaf0fb] text-[14px] font-semibold text-[#19347c]">
            Open the PDF
          </a>
        ) : (
          <p className="text-[14px] text-slate-500">No preview for this file.</p>
        )}
      </MSheet>
    </MCard>
  )
}

export function Slips({ c1, c2, onC1, onC2 }: { c1: SlipFile | null; c2: SlipFile | null; onC1: (s: SlipFile | null) => void; onC2: (s: SlipFile | null) => void }) {
  return (
    <div className="space-y-2.5">
      <SlipPicker n={1} slip={c1} onSlip={onC1} />
      <SlipPicker n={2} slip={c2} onSlip={onC2} />
    </div>
  )
}

type Rec = { start: () => void; stop: () => void; continuous: boolean; interimResults: boolean; lang: string; onstart: (() => void) | null; onresult: ((e: { results?: { 0?: { 0?: { transcript?: string } } } }) => void) | null; onerror: ((e: { error?: string }) => void) | null; onend: (() => void) | null }

/** Remark (max 500) with voice typing in en-IN (v1 Google voice mic). */
export function Remark({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const toast = useToast()
  const [listening, setListening] = useState(false)
  const rec = useRef<Rec | null>(null)
  useEffect(() => () => {
    try {
      rec.current?.stop()
    } catch {
      /* ignore */
    }
  }, [])
  const toggle = () => {
    if (listening) {
      try {
        rec.current?.stop()
      } catch {
        /* ignore */
      }
      setListening(false)
      return
    }
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }
    const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition
    if (!SR) {
      toast.info('Voice typing is not available here', 'Type the remark instead.')
      return
    }
    try {
      const r = new SR()
      rec.current = r
      r.continuous = false
      r.interimResults = false
      r.lang = 'en-IN'
      r.onstart = () => setListening(true)
      r.onresult = (e) => {
        const t = e.results?.[0]?.[0]?.transcript
        if (t) onChange(value ? `${value} ${t}` : t)
      }
      r.onerror = (e) => {
        setListening(false)
        if (e.error === 'not-allowed') toast.error('Microphone access was denied', 'Allow microphone permission in your settings.')
      }
      r.onend = () => setListening(false)
      r.start()
    } catch {
      setListening(false)
    }
  }
  return (
    <MField label="Remark" hint={listening ? 'Listening… speak in Hindi or English.' : `${value.length} / 500`}>
      <div className="relative">
        <MTextarea value={value} maxLength={500} onChange={(e) => onChange(e.target.value)} placeholder="e.g. Loading completed without machine jam" className={cx('pr-14', listening && 'border-rose-400 ring-4 ring-rose-100')} />
        <button
          type="button"
          onClick={toggle}
          aria-label={listening ? 'Stop voice typing' : 'Start voice typing'}
          aria-pressed={listening}
          className={cx('absolute top-2 right-2 grid h-10 w-10 place-items-center rounded-full', listening ? 'animate-pulse bg-rose-600 text-white' : 'bg-[#eaf0fb] text-[#1e3f95]')}
        >
          {listening ? <MicOff size={18} /> : <Mic size={18} />}
        </button>
      </div>
    </MField>
  )
}
