import { useRef, useState } from 'react'
import { Building2, CheckCircle2, Clock, ChevronRight, ArrowLeft, Camera, Calendar, Phone, Mail, MapPin, Check, Route } from 'lucide-react'
import { saveActivation, saveEntry, submitInstallation, uploadInstallPhoto, useFranchiseApp, type LiveSiteItem } from '../data/franchiseApi'
import { JourneyView } from '../components/LiveViews'

/** Share of items that are no longer Pending (stage header). */
const pctDone = (d: Record<string, string>) => {
  const v = Object.values(d)
  return v.length ? Math.round((v.filter((x) => !/pending/i.test(x)).length / v.length) * 100) : 0
}
/** Keeps a status from the API selectable when it is not one of the design's fixed options. */
const extra = (val: string, opts: string[]) => (val && !opts.includes(val) ? <option value={val}>{val}</option> : null)

export function MobileSitesScreen() {
  // API: GET /my/sites + /my/installations (franchiseApi.ts)
  const { sites, user, loading, error } = useFranchiseApp()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [journeySite, setJourneySite] = useState<string | null>(null)
  const [activeStep, setActiveStep] = useState<number>(1)
  const [busy, setBusy] = useState('')
  const [remark, setRemark] = useState('')
  const photoRef = useRef<HTMLInputElement>(null)
  const photoTarget = useRef<{ stage: 'readiness' | 'equipment' | 'activation'; key: string } | null>(null)
  // always the latest copy from the store, so a save shows its result at once
  const selectedSite: LiveSiteItem | null = (selectedId && sites.find((x) => x.siteId === selectedId)) || null
  const setSelectedSite = (x: LiveSiteItem | null) => {
    setSelectedId(x?.siteId ?? null)
    setRemark('')
  }
  const fr = sites[0]?.franchisee ?? { name: user?.name ?? '—', phone: user?.phone ?? '', email: user?.email ?? '' }
  const installId = selectedSite?.installId
  /** Same rule as the backend (projects/service isEditable): open unless approved + locked or waiting for Admin approval. */
  const editable =
    !!installId && !selectedSite?.raw?.locked && !['Pending Admin Approval', 'Approved'].includes(selectedSite?.raw?.status ?? '')
  const act = selectedSite?.raw?.activation ?? {}
  const isoDay = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '')

  const run = async (tag: string, fn: () => Promise<unknown>, ok?: string) => {
    if (!installId) return alert('The installation for this site has not been started by the project team yet.')
    setBusy(tag)
    try {
      await fn()
      if (ok) alert(ok)
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy('')
    }
  }
  const onEntry = (stage: 'readiness' | 'equipment', key: string, status: string) =>
    run(`${stage}:${key}`, () => saveEntry(installId!, stage, key, status))
  const onActivation = (body: Parameters<typeof saveActivation>[1]) => run('activation', () => saveActivation(installId!, body))
  const pickPhoto = (stage: 'readiness' | 'equipment' | 'activation', key: string) => {
    if (!installId) return alert('The installation for this site has not been started by the project team yet.')
    photoTarget.current = { stage, key }
    photoRef.current?.click()
  }
  const onPhoto = (f?: File | null) => {
    const t = photoTarget.current
    if (!f || !t) return
    void run(
      `photo:${t.key}`,
      () => uploadInstallPhoto(installId!, t.stage, t.key, f),
      'Photo uploaded — the CRM team will verify it.',
    ).finally(() => {
      if (photoRef.current) photoRef.current.value = ''
    })
  }

  // Submit = the franchise sends its installation record to the CRM (POST /my/installations/:id/submit)
  const handleUpdateStatus = async () => {
    if (!selectedSite?.installId) {
      alert('The installation for this site has not been started by the project team yet.')
      return
    }
    const res = await submitInstallation(selectedSite.installId, remark)
    alert(res.ok ? 'Installation submitted to the CRM team for verification.' : res.error)
    if (res.ok) setSelectedSite(null)
  }

  /** Status picker: the item's own statuses from the checklist setup, saved on change; shows the CRM's correction remark. */
  const ItemSelect = ({ stage, k, val, fallback }: { stage: 'readiness' | 'equipment'; k: string; val: string; fallback: string[] }) => {
    const meta = selectedSite?.raw?.[stage]
    const opts = meta?.options[k]?.length ? meta.options[k] : fallback
    const rv = meta?.reviews[k]
    return (
      <div className="space-y-0.5">
        <select
          value={val}
          disabled={!editable || !!rv?.linked || busy === `${stage}:${k}`}
          onChange={(e) => void onEntry(stage, k, e.target.value)}
          className={`rounded-lg border p-1 text-[11px] font-bold text-slate-800 disabled:bg-slate-100 ${rv?.review === 'Correction Requested' ? 'border-red-400 bg-red-50' : 'border-slate-300 bg-white'}`}
        >
          {extra(val, opts)}
          {opts.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        {rv?.review === 'Correction Requested' && (
          <span className="block text-[9.5px] font-semibold text-red-600">Correction: {rv.remark || 'please update'}</span>
        )}
        {rv?.review === 'Verified' && <span className="block text-[9.5px] font-semibold text-emerald-600">Verified by CRM</span>}
        {rv?.linked && <span className="block text-[9.5px] text-slate-500">From {rv.linked}</span>}
      </div>
    )
  }

  if (journeySite) return <JourneyView siteId={journeySite} onBack={() => setJourneySite(null)} />

  // View 1: My Sites List (Matching WhatsApp Image 2026-11-10 at 9.16.31 AM.jpeg)
  if (!selectedSite) {
    const completedCount = sites.filter((s) => s.overallStatus === 'Completed').length
    const inProgressCount = sites.filter((s) => s.overallStatus === 'In Progress').length

    return (
      <div className="space-y-4 pb-6 pt-3 px-3">
        {/* Banner */}
        <div className="rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] p-4 text-white shadow-md">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 text-white backdrop-blur-xs">
              <Building2 size={24} className="text-white" />
            </div>
            <div>
              <h1 className="text-lg font-black text-white">Project / Site Status</h1>
            </div>
          </div>
        </div>

        {/* Franchisee Summary Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-50/80 p-3 border border-blue-200 text-xs text-slate-700">
          <div className="flex items-center gap-2">
            <Building2 size={16} className="text-blue-600" />
            <span className="font-semibold text-slate-500">Franchisee: </span>
            <strong className="text-slate-900">{fr.name}</strong>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-600">
            <span className="flex items-center gap-1 font-mono">
              <Phone size={12} className="text-blue-600" /> {fr.phone || '—'}
            </span>
            <span className="flex items-center gap-1">
              <Mail size={12} className="text-blue-600" /> {fr.email || '—'}
            </span>
          </div>
        </div>

        {/* My Site(s) Header with Counters */}
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-black text-slate-800">My Site(s) – Project Status</h2>
          <span className="rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs">
            Total Sites : {sites.length}
          </span>
        </div>

        {error ? <p className="px-1 text-[11px] font-semibold text-red-600">{error}</p> : null}
        {!error && !sites.length ? (
          <p className="px-1 text-[11px] text-slate-500">
            {loading ? 'Loading your sites…' : 'No sites are mapped to your franchise yet.'}
          </p>
        ) : null}

        {/* Summary Stat Cards */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 text-white shadow-xs">
              <CheckCircle2 size={18} />
            </div>
            <div>
              <div className="text-lg font-black text-slate-800">{completedCount}</div>
              <div className="text-[11px] font-semibold text-slate-600">Completed Site</div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-500 text-white shadow-xs">
              <Clock size={18} />
            </div>
            <div>
              <div className="text-lg font-black text-slate-800">{inProgressCount}</div>
              <div className="text-[11px] font-semibold text-slate-600">In Progress Site</div>
            </div>
          </div>
        </div>

        {/* Site Cards List matching 9.16.31 AM.jpeg */}
        <div className="space-y-3">
          {sites.map((site, index) => {
            const isCompleted = site.overallStatus === 'Completed'
            return (
              <div
                key={site.id}
                onClick={() => setSelectedSite(site)}
                className="rounded-2xl border border-blue-200/90 bg-white p-4 shadow-xs hover:border-blue-400 hover:shadow-md transition-all cursor-pointer"
              >
                {/* Header Row */}
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-600 text-xs font-black text-white">
                      {index + 1}
                    </span>
                    <span className="text-xs font-black text-[#0B2A6B]">Site / LOI : {site.loiNo}</span>
                  </div>
                  <span
                    className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                      isCompleted ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {isCompleted ? <CheckCircle2 size={11} /> : <Clock size={11} />}
                    {site.overallStatus}
                  </span>
                </div>

                {/* Meta details */}
                <div className="mt-2.5 grid grid-cols-3 gap-1 text-[11px] text-slate-600">
                  <div className="flex items-center gap-1 truncate">
                    <MapPin size={12} className="text-blue-600 shrink-0" />
                    <span className="truncate">{site.location}</span>
                  </div>
                  <div className="flex items-center gap-1 truncate">
                    <Building2 size={12} className="text-blue-600 shrink-0" />
                    <span className="truncate">{site.model}</span>
                  </div>
                  <div className="flex items-center gap-1 truncate justify-end">
                    <Calendar size={12} className="text-blue-600 shrink-0" />
                    <span className="truncate">{isCompleted ? site.completedDate : site.expectedDate}</span>
                  </div>
                </div>

                {/* 6-step progress stepper visualization */}
                <div className="mt-4 pt-3 border-t border-slate-100">
                  <div className="relative flex items-center justify-between px-2">
                    {/* Connecting line track bounded between first and last steps */}
                    <div className="absolute left-6 right-6 top-3 h-[2.5px] overflow-hidden -z-0 bg-slate-200">
                      <div className="h-full bg-emerald-500 transition-all duration-300" style={{ width: `${site.progress}%` }} />
                    </div>

                    {[
                      { key: 'siteInfo', label: 'Site Info' },
                      { key: 'readiness', label: 'Readiness' },
                      { key: 'installation', label: 'Installation' },
                      { key: 'activation', label: 'Activation' },
                      { key: 'documents', label: 'Documents' },
                      { key: 'final', label: 'Final' },
                    ].map((step, sIdx) => {
                      const isDone = site.steps[step.key as keyof typeof site.steps]
                      const isCurrent =
                        !isDone && site.overallStatus !== 'Completed' && sIdx === Object.values(site.steps).findIndex((d) => !d)

                      return (
                        <div key={step.key} className="relative z-10 flex flex-col items-center">
                          <div
                            className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold transition-all ${
                              isDone
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : isCurrent
                                  ? 'border-2 border-blue-600 bg-white text-blue-600 ring-2 ring-blue-100'
                                  : 'bg-slate-200 text-slate-500'
                            }`}
                          >
                            {isDone ? <Check size={12} /> : sIdx + 1}
                          </div>
                          <span className="mt-1 text-[8.5px] font-bold text-slate-600 whitespace-nowrap">{step.label}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs font-bold text-blue-600 pt-1">
                  <span>View & Edit 6-Step Installation Details</span>
                  <ChevronRight size={15} />
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setJourneySite(site.siteId)
                  }}
                  className="mt-2 w-full flex items-center justify-between rounded-xl border border-blue-100 bg-blue-50/60 px-3 py-2 text-xs font-bold text-[#0B2A6B]"
                >
                  <span className="flex items-center gap-1.5">
                    <Route size={14} /> Site Journey (LOI → Handover)
                  </span>
                  <ChevronRight size={15} />
                </button>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  // View 2: Site 6-Step Multi-step Wizard (Matching 9.07.57 AM, 9.08.16 AM, 9.08.34 AM)
  return (
    <div className="space-y-4 pb-6 pt-3 px-3">
      <input
        ref={photoRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => onPhoto(e.target.files?.[0])}
      />
      {!editable && installId && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] font-semibold text-amber-800">
          {selectedSite.raw?.locked ? 'Installation approved and locked — view only.' : 'With Admin for approval — view only.'}
        </div>
      )}
      {!installId && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] font-semibold text-amber-800">
          Installation not started yet — it opens once your signed LOI is verified by Dexter Legal.
        </div>
      )}
      {/* Top Bar with Back Button */}
      <div className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] p-3 text-white">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setSelectedSite(null)}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25 active:scale-95 text-white"
          >
            <ArrowLeft size={16} />
          </button>
          <div>
            <h2 className="font-bold text-base leading-tight">ATM Site / Project</h2>
            <span className="text-[10px] text-blue-200">Site LOI: {selectedSite.loiNo}</span>
          </div>
        </div>
        <span className="rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 px-2.5 py-0.5 text-[10px] font-bold">
          {selectedSite.overallStatus}
        </span>
      </div>

      {/* 6-step Top Stepper Navigation */}
      <div className="flex items-center justify-between rounded-2xl bg-white p-2.5 border border-slate-200 shadow-xs overflow-x-auto">
        {[
          { num: 1, label: 'Franchise & Site Info' },
          { num: 2, label: 'Initial Readiness' },
          { num: 3, label: 'Equipment Installation' },
          { num: 4, label: 'Operational Activation' },
          { num: 5, label: 'Documentation & Account' },
          { num: 6, label: 'Final Status' },
        ].map((s) => (
          <button
            key={s.num}
            type="button"
            onClick={() => setActiveStep(s.num)}
            className={`flex flex-col items-center min-w-[50px] px-1 py-1 rounded-xl transition-all ${
              activeStep === s.num ? 'bg-blue-50 text-blue-800 font-bold scale-105' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <div
              className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-black ${
                activeStep === s.num ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {s.num}
            </div>
            <span className="mt-1 text-[8.5px] leading-tight text-center line-clamp-1">Step {s.num}</span>
          </button>
        ))}
      </div>

      {/* STEP 1: Franchise & Site Information */}
      {activeStep === 1 && (
        <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-sm space-y-3 animate-in fade-in">
          <h3 className="text-xs font-black text-[#0B2A6B] border-b pb-2 flex items-center gap-2">
            <span className="h-5 w-5 rounded-md bg-blue-600 text-white text-[11px] flex items-center justify-center">1</span>
            Franchise & Site Information
          </h3>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div>
              <label className="text-[10px] font-bold text-slate-500 block mb-1">Site / LOI Number *</label>
              <input
                type="text"
                readOnly
                value={selectedSite.loiNo}
                className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 font-bold text-slate-800"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 block mb-1">Name of Franchisee *</label>
              <input
                type="text"
                readOnly
                value={selectedSite.franchisee?.name ?? fr.name}
                className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 font-bold text-slate-800"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 block mb-1">FR Contact Number *</label>
              <input
                type="text"
                readOnly
                value={selectedSite.franchisee?.phone || fr.phone}
                className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 font-bold text-slate-800"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 block mb-1">FR Email *</label>
              <input
                type="text"
                readOnly
                value={selectedSite.franchisee?.email || fr.email}
                className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 font-bold text-slate-800 truncate"
              />
            </div>
            <div className="col-span-2">
              <label className="text-[10px] font-bold text-slate-500 block mb-1">Site Location *</label>
              <input
                type="text"
                readOnly
                value={selectedSite.location}
                className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 font-bold text-slate-800"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 block mb-1">Model *</label>
              <input
                type="text"
                readOnly
                value={selectedSite.model}
                className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 font-bold text-slate-800"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 block mb-1">SD Status *</label>
              <input
                type="text"
                readOnly
                value={selectedSite.sdStatus ?? 'Verified & Approved'}
                className={`w-full h-9 rounded-xl border px-3 font-bold ${!selectedSite.sdStatus || selectedSite.sdStatus === 'Verified & Approved' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}
              />
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: Initial Readiness (8 items) */}
      {activeStep === 2 && (
        <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-sm space-y-3 animate-in fade-in">
          <h3 className="text-xs font-black text-[#0B2A6B] border-b pb-2 flex items-center justify-between">
            <span className="flex items-center gap-2">
              <span className="h-5 w-5 rounded-md bg-blue-600 text-white text-[11px] flex items-center justify-center">2</span>
              2. Initial Readiness Checklist
            </span>
            <span className="text-[10px] text-emerald-600 font-bold">75% Ready</span>
          </h3>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-50 text-[#0B2A6B] text-[10.5px]">
                <tr>
                  <th className="py-2 px-1">Sl</th>
                  <th className="py-2 px-2">Particulars</th>
                  <th className="py-2 px-2">Status</th>
                  <th className="py-2 px-1 text-center">Photo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[11px]">
                {Object.entries(selectedSite.readinessDetails as Record<string, string>).map(([key, val], idx) => (
                  <tr key={key} className="hover:bg-slate-50">
                    <td className="py-2 px-1 text-slate-400 font-bold">{idx + 1}</td>
                    <td className="py-2 px-2 font-bold text-slate-700 capitalize">
                      {selectedSite.readinessLabels?.[key] ?? key.replace(/([A-Z])/g, ' $1')}
                    </td>
                    <td className="py-2 px-2">
                      <ItemSelect stage="readiness" k={key} val={val} fallback={['Complete', 'Done', 'Pending']} />
                    </td>
                    <td className="py-2 px-1 text-center">
                      <button
                        onClick={() => pickPhoto('readiness', key)}
                        disabled={!editable || busy === `photo:${key}`}
                        aria-label={`Upload photo for ${key}`}
                        className="p-1 rounded-md bg-blue-50 text-blue-600 hover:bg-blue-100 mx-auto disabled:opacity-40"
                      >
                        <Camera size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* STEP 3: Equipment Installation Status (11 items) */}
      {activeStep === 3 && (
        <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-sm space-y-3 animate-in fade-in">
          <h3 className="text-xs font-black text-[#0B2A6B] border-b pb-2 flex items-center justify-between">
            <span className="flex items-center gap-2">
              <span className="h-5 w-5 rounded-md bg-blue-600 text-white text-[11px] flex items-center justify-center">3</span>
              3. Equipment Installation Status
            </span>
            <span className="text-[10px] text-amber-600 font-bold">
              {pctDone(selectedSite.equipmentDetails as Record<string, string>)}% Completed
            </span>
          </h3>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-50 text-[#0B2A6B] text-[10.5px]">
                <tr>
                  <th className="py-2 px-1">Sl</th>
                  <th className="py-2 px-2">Particulars</th>
                  <th className="py-2 px-2">Status</th>
                  <th className="py-2 px-1 text-center">Photo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[11px]">
                {Object.entries(selectedSite.equipmentDetails as Record<string, string>).map(([key, val], idx) => (
                  <tr key={key} className="hover:bg-slate-50">
                    <td className="py-2 px-1 text-slate-400 font-bold">{idx + 1}</td>
                    <td className="py-2 px-2 font-bold text-slate-700 capitalize">
                      {selectedSite.equipmentLabels?.[key] ?? key.replace(/([A-Z])/g, ' $1')}
                    </td>
                    <td className="py-2 px-2">
                      <ItemSelect
                        stage="equipment"
                        k={key}
                        val={val}
                        fallback={['Delivered', 'Installation Done', 'Installation Pending', 'Done', 'Pending']}
                      />
                    </td>
                    <td className="py-2 px-1 text-center">
                      <button
                        onClick={() => pickPhoto('equipment', key)}
                        disabled={!editable || busy === `photo:${key}`}
                        aria-label={`Upload hardware photo for ${key}`}
                        className="p-1 rounded-md bg-blue-50 text-blue-600 hover:bg-blue-100 mx-auto disabled:opacity-40"
                      >
                        <Camera size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* STEP 4: Operational Activation */}
      {activeStep === 4 && (
        <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-sm space-y-3.5 animate-in fade-in">
          <h3 className="text-xs font-black text-[#0B2A6B] border-b pb-2 flex items-center gap-2">
            <span className="h-5 w-5 rounded-md bg-blue-600 text-white text-[11px] flex items-center justify-center">4</span>
            4. Operational Activation
          </h3>

          <div className="space-y-3">
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">ATM ID * (needed before Tech / Cash Live)</label>
              <input
                key={`atm-${selectedSite.raw?.atmId ?? ''}`}
                type="text"
                defaultValue={selectedSite.raw?.atmId || selectedSite.atmId || ''}
                disabled={!editable || !!selectedSite.atmId}
                onBlur={(e) => {
                  const v = e.target.value.trim().toUpperCase()
                  if (v && v !== (selectedSite.raw?.atmId || '')) void onActivation({ atmId: v })
                }}
                className="w-full h-9 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800 uppercase disabled:bg-slate-100"
                placeholder="Given by the bank / WLA on generation"
              />
            </div>
            {(
              [
                ['Tech Live', 'techLive', 'techLiveDate'],
                ['Cash Live', 'cashLive', 'cashLiveDate'],
              ] as const
            ).map(([label, k, dk]) => (
              <div key={k} className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">{label} *</label>
                  <select
                    key={`${k}-${act[k] ?? ''}`}
                    defaultValue={act[k] === 'Live' ? 'Done' : 'Pending'}
                    disabled={!editable || busy === 'activation'}
                    onChange={(e) =>
                      void onActivation({
                        [k]: e.target.value === 'Done' ? 'Live' : 'Pending',
                        ...(e.target.value === 'Done' && !act[dk] ? { [dk]: new Date().toISOString().slice(0, 10) } : {}),
                      })
                    }
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 disabled:bg-slate-100"
                  >
                    <option value="Done">Done</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">{label} Date *</label>
                  <input
                    key={`${dk}-${act[dk] ?? ''}`}
                    type="date"
                    defaultValue={isoDay(act[dk])}
                    disabled={!editable || busy === 'activation'}
                    onChange={(e) => e.target.value && void onActivation({ [dk]: e.target.value })}
                    className="w-full h-9 rounded-xl border border-slate-300 bg-slate-50 px-2 text-xs font-bold text-slate-800 disabled:bg-slate-100"
                  />
                </div>
              </div>
            ))}
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Projection Completion Date *</label>
              <input
                key={`proj-${act.projectionDate ?? ''}`}
                type="date"
                defaultValue={isoDay(act.projectionDate)}
                disabled={!editable || busy === 'activation'}
                onChange={(e) => e.target.value && void onActivation({ projectionDate: e.target.value })}
                className="w-full h-9 rounded-xl border border-slate-300 bg-slate-50 px-2 text-xs font-bold text-slate-800 disabled:bg-slate-100"
              />
            </div>
            <button
              type="button"
              disabled={!editable || busy === 'photo:first-txn'}
              onClick={() => pickPhoto('activation', 'first-txn')}
              className="w-full h-9 rounded-xl border border-blue-200 bg-blue-50 text-xs font-bold text-blue-700 flex items-center justify-center gap-1.5 disabled:opacity-40"
            >
              <Camera size={14} /> Upload first-transaction slip
            </button>
          </div>
        </div>
      )}

      {/* STEP 5: Documentation & Account Status */}
      {activeStep === 5 && (
        <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-sm space-y-3.5 animate-in fade-in">
          <h3 className="text-xs font-black text-[#0B2A6B] border-b pb-2 flex items-center gap-2">
            <span className="h-5 w-5 rounded-md bg-blue-600 text-white text-[11px] flex items-center justify-center">5</span>
            5. Documentation & Account Status
          </h3>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-100">
              <span className="font-bold text-slate-700">Agreement Status *</span>
              <span className="font-extrabold text-emerald-600">{selectedSite.docsStatus.agreement}</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-100">
              <span className="font-bold text-slate-700">LOI Status *</span>
              <span className="font-extrabold text-emerald-600">{selectedSite.docsStatus.loiStatus || 'Issued & Accepted'}</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-100">
              <span className="font-bold text-slate-700">Affidavit Status *</span>
              <span
                className={`font-extrabold ${selectedSite.docsStatus.affidavitStatus?.includes('Pending') ? 'text-amber-600' : 'text-emerald-600'}`}
              >
                {selectedSite.docsStatus.affidavitStatus || 'Submitted & Notarized'}
              </span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-100">
              <span className="font-bold text-slate-700">Apna App Registration *</span>
              <span className="font-extrabold text-emerald-600">{selectedSite.docsStatus.apnaApp}</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-100">
              <span className="font-bold text-slate-700">WLA Account Status *</span>
              <span className="font-extrabold text-blue-600">{selectedSite.docsStatus.wlaAccount}</span>
            </div>
            <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
              <span className="font-bold text-slate-700 block mb-1">Payout Account Status</span>
              <span className="text-[11px] text-slate-600 font-mono">{selectedSite.docsStatus.payoutAccount}</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-100">
              <span className="font-bold text-slate-700">GST Mapping Status</span>
              <span className="font-extrabold text-emerald-600">{selectedSite.docsStatus.gst}</span>
            </div>
            <button
              type="button"
              onClick={() => setJourneySite(selectedSite.siteId)}
              className="w-full flex items-center justify-between rounded-xl border border-blue-100 bg-blue-50/60 px-3 py-2 text-xs font-bold text-[#0B2A6B]"
            >
              <span className="flex items-center gap-1.5">
                <Route size={14} /> LOI, accounts, SD / CLF, Apna App & handover
              </span>
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}

      {/* STEP 6: Final Status */}
      {activeStep === 6 && (
        <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-sm space-y-3.5 animate-in fade-in">
          <h3 className="text-xs font-black text-[#0B2A6B] border-b pb-2 flex items-center gap-2">
            <span className="h-5 w-5 rounded-md bg-blue-600 text-white text-[11px] flex items-center justify-center">6</span>
            6. Final Project Closure Status
          </h3>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">Overall Status *</label>
            <div className="h-10 rounded-xl border border-slate-300 bg-slate-50 px-3 flex items-center justify-between text-xs font-bold text-slate-800">
              <span>{selectedSite.completedDate || selectedSite.overallStatus}</span>
              <Calendar size={15} className="text-blue-600" />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">Remark to the Dexter team</label>
            <textarea
              rows={3}
              value={remark}
              maxLength={500}
              disabled={!editable}
              onChange={(e) => setRemark(e.target.value)}
              className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-800 bg-slate-50/70"
            />
            <span className="text-[10px] text-slate-400 text-right block mt-0.5">{remark.length} / 500</span>
          </div>
          <button
            type="button"
            onClick={() => setJourneySite(selectedSite.siteId)}
            className="w-full flex items-center justify-between rounded-xl border border-blue-100 bg-blue-50/60 px-3 py-2 text-xs font-bold text-[#0B2A6B]"
          >
            <span className="flex items-center gap-1.5">
              <Route size={14} /> After approval: Apna App → Handover to Operations
            </span>
            <ChevronRight size={15} />
          </button>
        </div>
      )}

      {/* Bottom Multi-Step Navigation Buttons */}
      <div className="flex items-center justify-between gap-3 pt-2">
        <button
          type="button"
          disabled={activeStep === 1}
          onClick={() => setActiveStep((prev) => Math.max(1, prev - 1))}
          className="flex-1 h-11 rounded-2xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          ← Previous
        </button>

        {activeStep < 6 ? (
          <button
            type="button"
            onClick={() => setActiveStep((prev) => Math.min(6, prev + 1))}
            className="flex-1 h-11 rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] text-xs font-bold text-white shadow-md hover:shadow-lg active:scale-95"
          >
            Next →
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleUpdateStatus()}
            disabled={!editable}
            className="flex-1 h-11 rounded-2xl disabled:opacity-40 bg-emerald-600 text-xs font-bold text-white shadow-md hover:bg-emerald-700 active:scale-95 flex items-center justify-center gap-1.5"
          >
            <Check size={16} /> Submit
          </button>
        )}
      </div>
    </div>
  )
}
