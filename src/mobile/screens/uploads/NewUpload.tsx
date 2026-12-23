// New upload in three steps: 1 what is it, 2 which site + title, 3 the file. Same rules and calls as v1.
import { useState } from 'react'
import { useMasterOptions } from '@/lib/masters'
import { Building, Camera, Check, FileText, LayoutGrid, UploadCloud, Wrench } from 'lucide-react'
import { emitWorkflow } from '@/data/workflow'
import { mobileUploadStore } from '@/mobile/data/mobileFeeds'
import { apiEnabled } from '@/lib/api'
import { submitFranchiseUpload } from '@/data/franchiseUploads'
import { useMobileUser, useMyScope } from '@/mobile/data/mobileSession'
import { useToast } from '@/ds/useToast'
import {
  MActionBar,
  MBanner,
  MButton,
  MCard,
  MConfirm,
  MFacts,
  MField,
  MFilePick,
  MInput,
  MScreen,
  MSelect,
  TONE,
  cx,
  type Tone,
  MTextarea,
} from '@/mobile/ui'

export const CATEGORIES: { id: string; hint: string; icon: typeof Camera; tone: Tone }[] = [
  { id: 'Monthly Site Photographs', hint: 'Front, inside and back of the ATM room', icon: Camera, tone: 'sky' },
  { id: 'Additional Documents', hint: 'Anything the CRM asked you for', icon: FileText, tone: 'violet' },
  { id: 'Operations Documents', hint: 'Cash, EOD and machine papers', icon: Wrench, tone: 'teal' },
  { id: 'ATM Readiness', hint: 'Site ready for installation', icon: Building, tone: 'orange' },
  { id: 'Other Uploads', hint: 'Something else', icon: LayoutGrid, tone: 'slate' },
]
const MAX_MB = 10
const ICONS: Record<string, typeof Camera> = { Camera, FileText, Wrench, Building, LayoutGrid }
/** Category cards = the admin-editable 'mobileUploadCategories' master (hint / icon / tone from each option's meta);
 *  CATEGORIES is the offline fallback and supplies the look of the seeded values. */
export function useCategories() {
  const { options } = useMasterOptions('mobileUploadCategories', { fallback: CATEGORIES.map((c) => ({ value: c.id, label: c.id })) })
  return options.map((o) => {
    const base = CATEGORIES.find((c) => c.id === o.value)
    const m = (o.meta ?? {}) as { hint?: string; icon?: string; tone?: Tone }
    return {
      id: o.value,
      label: o.label,
      hint: m.hint ?? base?.hint ?? '',
      icon: (m.icon && ICONS[m.icon]) || base?.icon || LayoutGrid,
      tone: (m.tone && m.tone in TONE ? m.tone : base?.tone) ?? 'slate',
    }
  })
}

function Steps({ step }: { step: number }) {
  const names = ['What', 'Where', 'File']
  return (
    <ol className="flex items-center gap-2">
      {names.map((n, i) => (
        <li key={n} className="flex flex-1 items-center gap-2">
          <span
            className={cx(
              'grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-bold',
              i < step ? 'bg-emerald-500 text-white' : i === step ? 'bg-[#1453ca] text-white' : 'bg-slate-200 text-slate-500',
            )}
          >
            {i < step ? <Check size={14} strokeWidth={3} /> : i + 1}
          </span>
          <span className={cx('text-[12px] font-semibold', i === step ? 'text-slate-900' : 'text-slate-500')}>{n}</span>
          {i < names.length - 1 ? <span className={cx('h-0.5 flex-1 rounded', i < step ? 'bg-emerald-400' : 'bg-slate-200')} /> : null}
        </li>
      ))}
    </ol>
  )
}

export default function NewUpload({ onDone }: { onDone: () => void }) {
  const toast = useToast()
  const user = useMobileUser()
  const { frId, sites } = useMyScope()
  const monthTag = new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
  const [step, setStep] = useState(0)
  const categories = useCategories()
  const [picked, setCategory] = useState('')
  const category = picked || (categories[0]?.id ?? '')
  const typeLabel = categories.find((c) => c.id === category)?.label ?? category
  const [siteId, setSiteId] = useState(() => sites[0]?.siteId ?? '')
  const site = sites.find((x) => x.siteId === siteId) ?? sites[0]
  const [title, setTitle] = useState('')
  const [remarks, setRemarks] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [err, setErr] = useState('')
  const [ask, setAsk] = useState(false)
  const [sending, setSending] = useState(false)

  const pickCategory = (c: { id: string; label: string }) => {
    setCategory(c.id)
    setTitle(`${c.label} – ${monthTag}`)
    setStep(1)
  }
  const toFile = () => {
    if (!site) return setErr('Select one of your sites.')
    if (!title.trim()) return setErr('Enter a title for this upload.')
    setErr('')
    setStep(2)
  }
  const pick = (f: File) => {
    if (!/^(image\/(jpeg|png)|application\/pdf)$/.test(f.type) && !/\.(jpe?g|png|pdf)$/i.test(f.name))
      return setErr('Choose a JPG or PNG photo, or a PDF.')
    if (f.size > MAX_MB * 1024 * 1024) return setErr(`This file is larger than ${MAX_MB} MB. Choose a smaller file or take a new photo.`)
    setErr('')
    setFile(f)
  }
  const review = () => {
    if (!site || !user) return setErr('Select one of your sites.')
    if (!file) return setErr('Select a photo or document to upload.')
    if (file.size > MAX_MB * 1024 * 1024) return setErr(`Maximum file size is ${MAX_MB} MB.`)
    setErr('')
    setAsk(true)
  }
  const finish = () => {
    setAsk(false)
    toast.success('Uploaded', `${typeLabel} for ${site?.atmId || site?.siteId} is waiting for CRM verification.`)
    onDone()
  }
  const send = () => {
    if (!site || !user || !file) return
    if (apiEnabled) {
      // Server: the file is uploaded, a CRM verification task is created and the record appears in My uploads.
      if (sending) return
      setSending(true)
      void submitFranchiseUpload({ kind: 'Upload', siteId: site.siteId, category, title: title.trim(), remarks: remarks.trim(), file })
        .then(finish)
        .catch(() => setAsk(false)) // apiCall already showed the server's message
        .finally(() => setSending(false))
      return
    }
    const id = `UPL-${Date.now().toString(36).toUpperCase()}`
    mobileUploadStore.set((l) => [
      {
        id,
        frId,
        category,
        siteId: site.siteId,
        atmId: site.atmId,
        title: title.trim(),
        remarks: remarks.trim(),
        fileName: file.name,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
        at: new Date().toISOString(),
        by: user.name,
        status: 'Pending Verification',
      },
      ...l,
    ])
    // CRM gets a verification task + notification through the common workflow engine
    emitWorkflow({
      module: 'Operations',
      event: 'Submit',
      refId: id,
      vars: {
        Record_ID: id,
        Site_ID: site.siteId,
        ATM_ID: site.atmId,
        Franchise_Name: user.franchise?.name ?? frId,
        Current_Status: 'Pending Verification',
        Pending_Action: `Verify franchise upload – ${category}`,
      },
      nextAction: { title: `Verify franchise upload ${id} · ${category} · ${site.atmId}`, dueHours: 48, priority: 'Low' },
      franchiseEmail: user.email,
    })
    finish()
  }

  return (
    <MScreen>
      <Steps step={step} />

      {step === 0 ? (
        <section className="space-y-2.5">
          <h2 className="text-[17px] font-bold text-slate-900">
            Type <span className="text-rose-600">*</span>
          </h2>
          {categories.map((c) => (
            <MCard
              key={c.id}
              onClick={() => pickCategory(c)}
              className={cx(
                'flex min-h-[64px] items-center gap-3 px-3.5 py-3',
                c.id === category && 'border-[#1453ca] ring-2 ring-[#1453ca]/15',
              )}
            >
              <span className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-xl', TONE[c.tone].soft)}>
                <c.icon size={21} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-slate-900">{c.label}</span>
                <span className="block text-[12px] text-slate-500">{c.hint}</span>
              </span>
              {c.id === category ? <Check size={18} className="text-[#1453ca]" /> : null}
            </MCard>
          ))}
        </section>
      ) : null}

      {step === 1 ? (
        <section className="space-y-4">
          <h2 className="text-[17px] font-bold text-slate-900">Which site is it for?</h2>
          {!sites.length ? (
            <MBanner tone="warning">No site is mapped to your franchise yet. Ask your CRM to map your site first.</MBanner>
          ) : null}
          <MCard className="space-y-4 p-4">
            <MField label="Site ID" required htmlFor="up-site" hint={site?.atmId ? `ATM ${site.atmId}` : undefined}>
              <MSelect id="up-site" value={site?.siteId ?? ''} onChange={(e) => setSiteId(e.target.value)}>
                {!sites.length ? <option value="">No site mapped</option> : null}
                {sites.map((x) => (
                  <option key={x.siteId} value={x.siteId}>
                    {x.siteId} · {x.atmId}
                  </option>
                ))}
              </MSelect>
            </MField>
            <MField label="Title" required htmlFor="up-title">
              <MInput
                id="up-title"
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                invalid={!title.trim() && !!err}
              />
            </MField>
            <MField label="Remarks" htmlFor="up-remarks" hint="Optional, e.g. front view, back panel">
              <MTextarea id="up-remarks" rows={2} maxLength={1000} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            </MField>
          </MCard>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="space-y-4">
          <h2 className="text-[17px] font-bold text-slate-900">Add the photo or document</h2>
          <MFilePick
            file={file}
            onPick={pick}
            onClear={() => setFile(null)}
            accept="image/jpeg,image/png,application/pdf"
            hint={`JPG, PNG or PDF, up to ${MAX_MB} MB`}
            label="Take a photo or choose a file"
          />
          <p className="text-[12px] text-slate-500">Use clear photos in good light so the CRM can verify them the first time.</p>
          <MCard className="p-4">
            <MFacts
              items={[
                { label: 'Site / ATM', value: site ? [site.siteId, site.atmId].filter(Boolean).join(' · ') : '—' },
                { label: 'Type', value: typeLabel },
                { label: 'Title', value: title.trim() },
                remarks.trim() ? { label: 'Remarks', value: remarks.trim() } : null,
              ]}
            />
          </MCard>
        </section>
      ) : null}

      {err ? <MBanner tone="error">{err}</MBanner> : null}

      {step > 0 ? (
        <MActionBar>
          <MButton variant="secondary" onClick={() => (setErr(''), setStep(step - 1))}>
            Back
          </MButton>
          {step === 1 ? (
            <MButton block onClick={toFile} disabled={!sites.length}>
              Next: add file
            </MButton>
          ) : (
            <MButton block icon={UploadCloud} onClick={review} disabled={!file}>
              Upload now
            </MButton>
          )}
        </MActionBar>
      ) : null}

      <MConfirm
        open={ask}
        busy={sending}
        title="Upload this file?"
        text={`“${file?.name}” (${typeLabel}, ${site?.atmId || site?.siteId}) goes to your CRM for verification.`}
        confirmLabel="Upload"
        onConfirm={send}
        onClose={() => setAsk(false)}
      />
    </MScreen>
  )
}
