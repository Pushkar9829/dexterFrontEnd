// Shared parts of the ATM-operations screens (Operations, CBR, EOD, Indent, Cash balance), built from the v2 kit.
import { useMemo, type ReactNode } from 'react'
import { Building2, ShieldCheck } from 'lucide-react'
import { useSites } from '@/data/network'
import { frNameOf } from '@/data/eodStore'
import { ACK_TEXT, ACK_VERSION } from '@/data/workflow'
import { franchiseIdsWithSites, mobileFrStore, useMobileFr } from '@/modules/operations/eod/fmt'
import { useMobileUser, useMyScope } from '@/mobile/data/mobileSession'
import { MSelect, cx } from '@/mobile/ui'

export type Lang = 'Hindi' | 'English'

/** ₹ with sign: +₹500 / −₹500 / ₹0 (same as eod2 `signedInr`). */
export const signed = (n: number) => (n === 0 ? '₹0' : `${n > 0 ? '+' : '−'}₹${Math.abs(Math.round(n)).toLocaleString('en-IN')}`)

/**
 * Franchise context strip (v1 MobileFranchiseBar + eod2 MobileFrBar). Franchisees see their own fixed franchise;
 * Admin / Super Admin previewing the app get the demo franchise switch (writes `mobileFrStore`, as v1).
 */
export function FranchiseBar() {
  const user = useMobileUser()
  const { frId, franchise, sites } = useMyScope()
  const all = useSites().sites
  const ids = useMemo(() => franchiseIdsWithSites(all).slice(0, 40), [all])
  const cur = useMobileFr()
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgb(15_23_42/0.05)]">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#eaf0fb] text-[#1e3f95]">
        <Building2 size={18} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold text-slate-500">{user?.isPreview ? 'Franchise (preview switch)' : 'Signed-in franchise'}</p>
        {user?.isPreview ? (
          <MSelect
            aria-label="Franchise"
            value={cur}
            onChange={(e) => mobileFrStore.set(e.target.value)}
            className="mt-1 h-11 text-[14px] font-semibold"
          >
            {!ids.includes(cur) && cur ? (
              <option value={cur}>
                {frNameOf(cur)} · {cur}
              </option>
            ) : null}
            {ids.map((id) => (
              <option key={id} value={id}>
                {frNameOf(id)} · {id}
              </option>
            ))}
          </MSelect>
        ) : (
          <p className="truncate text-[14px] font-semibold text-slate-900">
            {franchise?.name ?? frId} · {frId} · {sites.length} site{sites.length === 1 ? '' : 's'}
          </p>
        )}
      </div>
    </div>
  )
}

/** Bilingual, versioned acknowledgement (same text + version as v1). */
export function AckBox({
  lang,
  onLang,
  checked,
  onChecked,
  error,
}: {
  lang: Lang
  onLang: (l: Lang) => void
  checked: boolean
  onChecked: (v: boolean) => void
  error?: string
}) {
  return (
    <div className={cx('rounded-2xl border p-3.5', error ? 'border-rose-300 bg-rose-50/60' : 'border-amber-200 bg-amber-50/60')}>
      <div className="flex items-center gap-2">
        <ShieldCheck size={17} className="text-amber-600" />
        <span className="text-[14px] font-semibold text-slate-900">Acknowledgement / स्वीकृति</span>
        <span className="ml-auto text-[11px] text-slate-500">{ACK_VERSION}</span>
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-slate-700">{ACK_TEXT.English}</p>
      <p className="mt-1 text-[13px] leading-relaxed text-slate-700">{ACK_TEXT.Hindi}</p>
      <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-white/70 p-1" role="radiogroup" aria-label="Acknowledgement language">
        {(['English', 'Hindi'] as const).map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={lang === l}
            onClick={() => onLang(l)}
            className={cx('h-9 rounded-lg text-[13px] font-semibold', lang === l ? 'bg-[#1e3f95] text-white' : 'text-slate-600')}
          >
            {l === 'Hindi' ? 'हिन्दी' : 'English'}
          </button>
        ))}
      </div>
      <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 text-[14px] font-semibold text-slate-800">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChecked(e.target.checked)}
          className="h-5 w-5 rounded accent-[#1e3f95]"
        />
        I agree / मैं सहमत हूँ
      </label>
      {error ? <p className="text-[12px] text-rose-600">{error}</p> : null}
    </div>
  )
}

/** One line of a money summary: label left, amount right, optional tone. */
export function SumRow({
  label,
  value,
  tone,
  strong,
}: {
  label: ReactNode
  value: ReactNode
  tone?: 'emerald' | 'rose' | 'amber'
  strong?: boolean
}) {
  const t =
    tone === 'emerald' ? 'text-emerald-700' : tone === 'rose' ? 'text-rose-700' : tone === 'amber' ? 'text-amber-700' : 'text-slate-900'
  return (
    <div className={cx('flex items-center justify-between gap-3 py-2 text-[14px]', strong && 'border-t border-slate-200 pt-2.5')}>
      <span className={cx('text-slate-600', strong && 'font-semibold text-slate-800')}>{label}</span>
      <span className={cx('font-bold tabular-nums', t)}>{value}</span>
    </div>
  )
}

/** Numbered step indicator for guided forms. */
export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-center gap-1.5" aria-label={`Step ${current + 1} of ${steps.length}: ${steps[current]}`}>
      {steps.map((s, i) => (
        <li key={s} className="flex min-w-0 flex-1 flex-col gap-1">
          <span className={cx('h-1.5 rounded-full', i < current ? 'bg-emerald-500' : i === current ? 'bg-[#1e3f95]' : 'bg-slate-200')} />
          <span className={cx('truncate text-[10px] font-semibold', i === current ? 'text-[#1e3f95]' : 'text-slate-400')}>{s}</span>
        </li>
      ))}
    </ol>
  )
}
