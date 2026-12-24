import { useState, useRef, useEffect, useMemo } from 'react'
import {
  AlertTriangle,
  QrCode,
  User,
  Phone,
  Mail,
  MapPin,
  Wrench,
  Camera,
  Video,
  Send,
  Search,
  Filter,
  CheckCircle,
  ChevronRight,
  ChevronDown,
  Check,
  X,
  Mic,
  MicOff,
  Plus,
  Ticket,
} from 'lucide-react'
import { complaintLoader } from '@/data/complaints'
import { createComplaintAsync } from '@/data/complaintsApi'
import { errMsg } from '@/data/opsApi'
import { fmtDay, fmtDayTime, isoDay } from '@/lib/format'
import { useMyComplaints } from '@/mobile/data/mobileFeeds'
import { useMobileUser, useMyScope } from '@/mobile/data/mobileSession'
import {
  REMARK_MAX,
  REMARK_MIN,
  contactsFor,
  flmOf,
  flmRequiredFor,
  getGeoFix,
  problemOf,
  statusOf,
  useFrContact,
  useProblemTypes,
  type GeoFix,
} from '@/mobile/screens/complaints/model'
import { useVoiceTyping } from '@/mobile/voice'
import { normaliseDate } from '@/modules/operations/recon/atmDirectory'

interface ComplaintRow {
  id: string
  docketNo: string
  atmId: string
  siteId: string
  problemType: string
  status: 'Open' | 'In Progress' | 'Resolved' | 'On Hold'
  raisedDay: string
  raisedOn: string
  resolvedOn?: string
  engineerName: string
  flm: string
  remark: string
}

const ROW_STATUS: Record<ReturnType<typeof statusOf>, ComplaintRow['status']> = {
  Open: 'Open',
  'In Progress': 'In Progress',
  'On Hold': 'On Hold',
  'Awaiting closure': 'Resolved',
  Closed: 'Resolved',
}

/** "ATM / 100 Denomination Cassette Issue" (server value) → the type name shown in the list. */
const typeName = (key: string) => key.split(' / ')[1] || key

/** GPS position of a photo / video, asked for when the file is chosen (null = not available yet). */
const silentGeo = () => getGeoFix().catch(() => null)

type QrDetector = { detect(source: ImageBitmap): Promise<{ rawValue: string }[]> }
type QrDetectorClass = new (options?: { formats?: string[] }) => QrDetector

export function MobileComplaintsScreen() {
  const [activeTab, setActiveTab] = useState<'new' | 'list'>('new')
  const user = useMobileUser()
  const { sites } = useMyScope()
  const frContact = useFrContact()
  const atms = sites.filter((s) => s.atmId)
  const types = useProblemTypes()
  const load = complaintLoader.use()
  const mine = useMyComplaints()
  const complaints = useMemo<ComplaintRow[]>(
    () =>
      (load.loaded ? mine : [])
        .map((c) => ({
          id: c.id,
          docketNo: c.docket && c.docket !== 'NA' ? c.docket : '—',
          atmId: c.atmId,
          siteId: sites.find((s) => s.atmId === c.atmId)?.siteId ?? '',
          problemType: problemOf(c),
          status: ROW_STATUS[statusOf(c)],
          raisedDay: isoDay(c.receivedAt),
          raisedOn: fmtDayTime(c.receivedAt),
          resolvedOn: c.redressalDate || c.closedAt ? fmtDay(c.redressalDate ?? c.closedAt) : undefined,
          engineerName: c.owner || '—',
          flm: flmOf(c),
          remark: c.details.replace(/\s*\(FLM: (Not )?Done\)\s*$/, '') || '—',
        }))
        .sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true })),
    [load.loaded, mine, sites],
  )

  // Form State matching 10.53.15 PM.jpeg
  const [selectedAtmId, setSelectedAtmId] = useState('')
  const [problemType, setProblemType] = useState('')
  const [isProblemDropdownOpen, setIsProblemDropdownOpen] = useState(false)
  const [problemSearch, setProblemSearch] = useState('')
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsProblemDropdownOpen(false)
      }
    }
    if (isProblemDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isProblemDropdownOpen])

  const filteredProblemTypes = types.list.filter((type) => type.toLowerCase().includes(problemSearch.toLowerCase().trim()))
  const [flmStatus, setFlmStatus] = useState<'Done' | 'Not Done'>('Done')
  const [remark, setRemark] = useState('')
  const { listening: isListening, toggle: toggleVoiceTyping } = useVoiceTyping(
    (t) => setRemark((prev) => (prev ? `${prev} ${t}` : t).slice(0, REMARK_MAX)),
    (msg) => alert(msg),
  )
  const [photo, setPhoto] = useState<File | null>(null)
  const [video, setVideo] = useState<File | null>(null)
  const photosChosen = !!photo
  const videosChosen = !!video
  const photoInput = useRef<HTMLInputElement>(null)
  const videoInput = useRef<HTMLInputElement>(null)
  const qrInput = useRef<HTMLInputElement>(null)
  // The server wants the GPS location with each file: asked for as soon as the file is chosen, read on submit.
  const photoGeo = useRef<Promise<GeoFix | null> | null>(null)
  const videoGeo = useRef<Promise<GeoFix | null> | null>(null)
  const [saving, setSaving] = useState(false)
  const [selectedComplaintDetail, setSelectedComplaintDetail] = useState<ComplaintRow | null>(null)

  // Filter state for My Complaints list
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'All' | 'Open' | 'In Progress' | 'Resolved'>('All')
  const [extraFilter, setExtraFilter] = useState('')

  // Auto-fetch data based on ATM ID
  const atmId = selectedAtmId || atms[0]?.atmId || ''
  const site = atms.find((s) => s.atmId === atmId)
  const typeRow = types.rowFor(problemType)
  const contacts = contactsFor(user, sites, atmId, problemType, typeRow, frContact)
  const currentAtm = {
    ...contacts,
    location: site ? contacts.location : '—',
    // only an engineer really mapped to the site
    engineerName: site?.engineer?.name ? contacts.engineerName : '—',
    engineerMobile: site?.engineer?.name ? contacts.engineerMobile || '—' : '—',
  }

  // QR sticker: a camera photo is read with the browser's own barcode reader
  const qrReader = (window as unknown as { BarcodeDetector?: QrDetectorClass }).BarcodeDetector
  const handleScan = () => {
    if (!qrReader) return alert('QR scanning is not supported on this phone or browser. Please select the ATM ID from the list.')
    qrInput.current?.click()
  }
  const readQr = async (file: File) => {
    if (!qrReader) return
    try {
      const codes = await new qrReader().detect(await createImageBitmap(file))
      if (!codes.length) return alert('No QR or barcode found in the picture. Please try again or select the ATM ID from the list.')
      const text = codes.map((c) => c.rawValue.toLowerCase()).join(' ')
      const hit = atms.find((s) => text.includes(s.atmId.toLowerCase())) ?? atms.find((s) => text.includes(s.siteId.toLowerCase()))
      if (hit) setSelectedAtmId(hit.atmId)
      else alert(`The scanned code (${codes[0].rawValue}) does not match any of your ATMs.`)
    } catch (err) {
      alert(`Could not read the code: ${errMsg(err)}`)
    }
  }

  const handleRegisterComplaint = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    if (!site) return alert('No ATM is mapped to your franchise yet. Please contact the helpdesk.')
    if (!problemType) return alert('Please select the problem type.')
    if (remark.trim().length < REMARK_MIN) {
      alert(`Please enter a remark describing the issue (at least ${REMARK_MIN} characters).`)
      return
    }
    if (!photo) return alert('Please upload a photo of the problem.')

    setSaving(true)
    try {
      // no position when the file was chosen: ask once more; without GPS the complaint is not submitted
      const pGeo = (await photoGeo.current) ?? (await getGeoFix())
      const vGeo = video ? ((await videoGeo.current) ?? (await getGeoFix())) : null
      const [category, subcategory] = problemType.split(' / ')
      const c = await createComplaintAsync({
        atmId: site.atmId,
        category,
        subcategory: subcategory || category,
        details: remark.trim(),
        reportingAuthority: 'Franchise (by App)',
        files: video ? [photo, video] : [photo],
        // Complaint Type Master: FLM is stored only for the types that need it
        ...(flmRequiredFor(typeRow) ? { flm: flmStatus } : {}),
        geo: [{ kind: 'photo', ...pGeo }, ...(vGeo ? [{ kind: 'video' as const, ...vGeo }] : [])],
      })
      setRemark('')
      setProblemType('')
      setPhoto(null)
      setVideo(null)
      photoGeo.current = null
      videoGeo.current = null
      setActiveTab('list')
      alert(`Complaint ${c.id} registered!${c.docket && c.docket !== 'NA' ? ` Docket ${c.docket} assigned.` : ''}`)
    } catch (err) {
      alert(errMsg(err))
    } finally {
      setSaving(false)
    }
  }

  // Filter button: one or two dates, a problem type or a site ID
  const handleFilter = () => {
    const next = prompt(
      'Filter by date (dd-mm-yyyy), date range (dd-mm-yyyy to dd-mm-yyyy), problem type or Site ID. Leave empty to show all.',
      extraFilter,
    )
    if (next !== null) setExtraFilter(next.trim())
  }
  const filterDays = (extraFilter.match(/\d{1,2}[-./]\d{1,2}[-./]\d{4}/g) ?? []).map(normaliseDate).sort()
  const matchesExtra = (c: ComplaintRow) =>
    filterDays.length
      ? c.raisedDay >= filterDays[0] && c.raisedDay <= filterDays[filterDays.length - 1]
      : `${c.problemType} ${c.siteId}`.toLowerCase().includes(extraFilter.toLowerCase())

  const filteredComplaints = complaints.filter((c) => {
    const matchesSearch =
      c.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.docketNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.atmId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.problemType.toLowerCase().includes(searchQuery.toLowerCase())

    const matchesStatus = statusFilter === 'All' || c.status === statusFilter
    return matchesSearch && matchesStatus && matchesExtra(c)
  })

  return (
    <div className="space-y-4 pb-6 pt-3 px-3">
      {/* Top Banner Matching 10.39.39 PM.jpeg */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] p-4 text-white shadow-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 text-white backdrop-blur-xs">
              <AlertTriangle size={24} className="text-amber-300" />
            </div>
            <div>
              <h1 className="text-lg font-black text-white">Raise Complaints</h1>
              <p className="text-[11px] text-blue-100 mt-0.5">Register a new ATM complaint and track existing complaints.</p>
            </div>
          </div>
        </div>

        {/* Two Switcher Tabs: New Complaint vs My Complaints */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('new')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2 px-3 text-xs font-bold transition-all ${
              activeTab === 'new' ? 'bg-white text-[#0B2A6B] shadow-sm' : 'bg-white/15 text-white/90 hover:bg-white/20'
            }`}
          >
            <Plus size={15} />
            <span>New Complaint</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2 px-3 text-xs font-bold transition-all ${
              activeTab === 'list' ? 'bg-white text-[#0B2A6B] shadow-sm' : 'bg-white/15 text-white/90 hover:bg-white/20'
            }`}
          >
            <Ticket size={15} />
            <span>My Complaints ({complaints.length})</span>
          </button>
        </div>
      </div>

      {/* TAB 1: FORM (Matching WhatsApp Image 2026-11-09 at 10.53.15 PM.jpeg) */}
      {activeTab === 'new' && (
        <form onSubmit={handleRegisterComplaint} className="rounded-2xl border border-blue-200 bg-white p-4 shadow-sm space-y-3.5">
          {/* ATM ID with QR Scanner Button */}
          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              ATM ID <span className="text-red-500">*</span>
            </label>
            <div className="flex gap-2">
              <select
                value={atmId}
                onChange={(e) => setSelectedAtmId(e.target.value)}
                className="flex-1 h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {atms.length === 0 && <option value="">No ATM mapped yet</option>}
                {atms.map((s) => (
                  <option key={s.siteId} value={s.atmId}>
                    {s.atmId} - {s.location}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleScan}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100"
                aria-label="Scan QR"
              >
                <QrCode size={18} />
              </button>
              <input
                ref={qrInput}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void readQr(file)
                }}
              />
            </div>
          </div>

          {/* Auto Fetch Container for FR Details */}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-blue-50/70 p-2.5 border border-blue-100 text-[11px]">
            <div>
              <span className="text-[10px] text-slate-500 flex items-center gap-1 font-semibold">
                <User size={11} className="text-blue-600" /> FR Name
              </span>
              <span className="font-bold text-slate-800">{currentAtm.frName}</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 flex items-center gap-1 font-semibold">
                <Phone size={11} className="text-blue-600" /> FR Mobile
              </span>
              <span className="font-bold text-slate-800">{currentAtm.frMobile}</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 flex items-center gap-1 font-semibold">
                <Mail size={11} className="text-blue-600" /> FR Email
              </span>
              <span className="font-bold text-slate-800 truncate block">{currentAtm.frEmail}</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 flex items-center gap-1 font-semibold">
                <MapPin size={11} className="text-blue-600" /> Site Location
              </span>
              <span className="font-bold text-slate-800 truncate block">{currentAtm.location}</span>
            </div>
          </div>

          {/* Problem Type Searchable Dropdown (all 53 master types) */}
          <div className="relative" ref={dropdownRef}>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              Problem Type <span className="text-red-500">*</span>
            </label>

            <button
              type="button"
              onClick={() => {
                setIsProblemDropdownOpen((prev) => !prev)
                if (!isProblemDropdownOpen) setProblemSearch('')
              }}
              className={`w-full h-10 rounded-xl border bg-white px-3 flex items-center justify-between text-xs font-bold text-slate-800 text-left transition-all ${
                isProblemDropdownOpen ? 'border-blue-500 ring-2 ring-blue-500/20 shadow-xs' : 'border-slate-300'
              }`}
            >
              <span className="truncate pr-2">{typeName(problemType) || 'Select Problem Type'}</span>
              <ChevronDown
                size={16}
                className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                  isProblemDropdownOpen ? 'rotate-180 text-blue-600' : ''
                }`}
              />
            </button>

            {isProblemDropdownOpen && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl border border-blue-200 bg-white shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                {/* Search Bar inside Dropdown */}
                <div className="p-2 border-b border-slate-100 bg-slate-50/90">
                  <div className="relative flex items-center">
                    <Search size={14} className="absolute left-2.5 text-blue-600 pointer-events-none" />
                    <input
                      type="text"
                      autoFocus
                      value={problemSearch}
                      onChange={(e) => setProblemSearch(e.target.value)}
                      placeholder="Search problem type..."
                      className="w-full h-8.5 rounded-lg border border-slate-300 bg-white pl-8 pr-7 text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                    />
                    {problemSearch && (
                      <button
                        type="button"
                        onClick={() => setProblemSearch('')}
                        className="absolute right-2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between px-1 pt-1.5 text-[10px] text-slate-500 font-semibold">
                    <span>Matches: {filteredProblemTypes.length}</span>
                    <span>{types.list.length} total types</span>
                  </div>
                </div>

                {/* Filtered Options List */}
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                  {filteredProblemTypes.length > 0 ? (
                    filteredProblemTypes.map((type) => {
                      const isSelected = type === problemType
                      return (
                        <button
                          key={type}
                          type="button"
                          onClick={() => {
                            setProblemType(type)
                            setIsProblemDropdownOpen(false)
                            setProblemSearch('')
                          }}
                          className={`w-full px-3 py-2.5 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                            isSelected
                              ? 'bg-blue-50/80 text-blue-700 font-bold'
                              : 'text-slate-700 hover:bg-slate-50 active:bg-blue-50/50 font-semibold'
                          }`}
                        >
                          <span className="truncate">{typeName(type)}</span>
                          {isSelected && <Check size={14} className="text-blue-600 shrink-0" />}
                        </button>
                      )
                    })
                  ) : (
                    <div className="p-4 text-center text-xs text-slate-500">
                      <p className="font-semibold text-slate-600">No matching problem type</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">Try searching with a different keyword</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Auto Fetched Engineer Row */}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 border border-slate-200 text-[11px]">
            <div>
              <span className="text-[10px] text-slate-500 flex items-center gap-1 font-semibold">
                <Wrench size={11} className="text-blue-600" /> ATM Engineer Name
              </span>
              <span className="font-bold text-slate-800">{currentAtm.engineerName}</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 flex items-center gap-1 font-semibold">
                <Phone size={11} className="text-blue-600" /> Engineer Mobile
              </span>
              <span className="font-bold text-slate-800">{currentAtm.engineerMobile}</span>
            </div>
          </div>

          {/* FLM Radio Group */}
          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              FLM (First Line Maintenance) <span className="text-red-500">*</span>
            </label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="radio"
                  name="flm"
                  checked={flmStatus === 'Done'}
                  onChange={() => setFlmStatus('Done')}
                  className="text-blue-600 focus:ring-blue-500"
                />
                <span>Done</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="radio"
                  name="flm"
                  checked={flmStatus === 'Not Done'}
                  onChange={() => setFlmStatus('Not Done')}
                  className="text-blue-600 focus:ring-blue-500"
                />
                <span>Not Done</span>
              </label>
            </div>
          </div>

          {/* Remark Textarea with Google Voice Mic Typing */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-bold text-slate-700">
                  Remark <span className="text-red-500">*</span>
                </label>
              </div>
              <span className="text-[10px] text-slate-400">{remark.length} / 500</span>
            </div>

            <div className="relative">
              <textarea
                rows={3}
                maxLength={500}
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder={
                  isListening
                    ? '🎙️ Listening... Speak now in Hindi or English...'
                    : 'Enter remark in Hindi / English describing the issue...'
                }
                className={`w-full rounded-xl border p-2.5 pr-10 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all ${
                  isListening ? 'border-rose-400 ring-2 ring-rose-200 bg-rose-50/20' : 'border-slate-300 bg-slate-50/50'
                }`}
                required
              />

              {/* Floating Google Voice Mic button inside Textarea */}
              <button
                type="button"
                onClick={toggleVoiceTyping}
                className={`absolute right-2.5 bottom-3.5 p-1.5 rounded-full transition-all shadow-xs ${
                  isListening
                    ? 'bg-rose-600 text-white ring-4 ring-rose-200 animate-pulse'
                    : 'bg-white text-blue-600 hover:bg-blue-50 border border-slate-200 hover:border-blue-300'
                }`}
                title={isListening ? 'Stop voice listening' : 'Start Google voice mic typing'}
              >
                {isListening ? <MicOff size={14} /> : <Mic size={14} />}
              </button>
            </div>

            {isListening && (
              <p className="mt-1 text-[10px] font-semibold text-rose-600 flex items-center gap-1.5 animate-pulse">
                <span className="h-2 w-2 rounded-full bg-rose-600"></span>
                Google Voice typing active. Speak clearly into your mic...
              </p>
            )}
          </div>

          {/* Photo & Video Upload Row */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-2.5 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold text-slate-800 block">Upload Photo *</span>
                <span className="text-[9px] text-slate-500 block">Without GPS Snap (No Submit)</span>
              </div>
              <button
                type="button"
                onClick={() => (photo ? setPhoto(null) : photoInput.current?.click())}
                className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                  photosChosen ? 'bg-emerald-600 text-white' : 'bg-blue-600 text-white'
                }`}
              >
                <Camera size={16} />
              </button>
              <input
                ref={photoInput}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (!file) return
                  setPhoto(file)
                  photoGeo.current = silentGeo()
                }}
              />
            </div>

            <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-2.5 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold text-slate-800 block">Upload Video</span>
                <span className="text-[9px] text-slate-500 block">Without GPS Video</span>
              </div>
              <button
                type="button"
                onClick={() => (video ? setVideo(null) : videoInput.current?.click())}
                className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                  videosChosen ? 'bg-emerald-600 text-white' : 'bg-blue-600 text-white'
                }`}
              >
                <Video size={16} />
              </button>
              <input
                ref={videoInput}
                type="file"
                accept="video/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (!file) return
                  setVideo(file)
                  videoGeo.current = silentGeo()
                }}
              />
            </div>
          </div>

          {/* Docket Number & Complaint Number Info Boxes */}
          <div className="space-y-1.5 text-[11px]">
            <div className="rounded-xl bg-slate-100 p-2.5 text-slate-600 flex items-center justify-between">
              <span className="font-bold text-slate-700">Docket Number</span>
              <span className="text-[10px] text-slate-500">Filled by Backend Team (Visible to FR)</span>
            </div>
            <div className="rounded-xl bg-slate-100 p-2.5 text-slate-600 flex items-center justify-between">
              <span className="font-bold text-slate-700">Complaint Number</span>
              <span className="text-[10px] text-slate-500">Auto-generated after submission</span>
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={saving}
            className="w-full h-12 flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1457CF] text-white font-extrabold text-sm shadow-md hover:shadow-lg active:scale-[0.98] transition-all"
          >
            <Send size={16} />
            <span>Submit Complaint</span>
          </button>
        </form>
      )}

      {/* TAB 2: MY COMPLAINTS LIST (Matching WhatsApp Image 2026-11-09 at 11.02.00 PM.jpeg) */}
      {activeTab === 'list' && (
        <div className="space-y-3">
          {/* 4 Stats Cards */}
          <div className="grid grid-cols-4 gap-1.5 text-center">
            <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-2">
              <span className="text-[9px] font-bold text-slate-500 block">Total</span>
              <span className="text-base font-black text-[#0B2A6B]">{complaints.length}</span>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-2">
              <span className="text-[9px] font-bold text-amber-700 block">Open</span>
              <span className="text-base font-black text-amber-600">{complaints.filter((c) => c.status === 'Open').length}</span>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-2">
              <span className="text-[9px] font-bold text-blue-700 block">In Progress</span>
              <span className="text-base font-black text-blue-600">{complaints.filter((c) => c.status === 'In Progress').length}</span>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-2">
              <span className="text-[9px] font-bold text-emerald-700 block">Resolved</span>
              <span className="text-base font-black text-emerald-600">{complaints.filter((c) => c.status === 'Resolved').length}</span>
            </div>
          </div>

          {/* Search & Filter Bar */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Complaint No. / ATM ID / Docket No..."
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
            <button
              onClick={handleFilter}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            >
              <Filter size={15} />
            </button>
          </div>

          {/* Status Filter Pills */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 scroll-thin">
            {(['All', 'Open', 'In Progress', 'Resolved'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                  statusFilter === st ? 'bg-[#0B2A6B] text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {/* Complaint Cards List */}
          <div className="space-y-2.5">
            {filteredComplaints.length === 0 && (
              <p className="py-3 text-center text-[11px] text-slate-400">
                {load.loading ? 'Loading...' : (load.error ?? (complaints.length ? 'No matching records.' : 'No records yet.'))}
              </p>
            )}
            {filteredComplaints.map((item) => {
              const statusColor =
                item.status === 'Open'
                  ? 'bg-rose-100 text-rose-700 border-rose-200'
                  : item.status === 'In Progress'
                    ? 'bg-blue-100 text-blue-700 border-blue-200'
                    : item.status === 'Resolved'
                      ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                      : 'bg-amber-100 text-amber-700 border-amber-200'

              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedComplaintDetail(item)}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs hover:border-blue-400 hover:shadow-md transition-all cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-black text-[#0B2A6B]">{item.id}</h4>
                      <p className="text-[10px] text-slate-500 font-mono">Docket No. : {item.docketNo}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${statusColor}`}>{item.status}</span>
                      <ChevronRight size={16} className="text-slate-400" />
                    </div>
                  </div>

                  <div className="mt-2.5 grid grid-cols-2 gap-1 text-[11px] text-slate-600 border-t border-slate-100 pt-2">
                    <div>
                      <span className="text-[10px] text-slate-400">ATM ID: </span>
                      <span className="font-bold text-slate-800">{item.atmId}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400">Problem: </span>
                      <span className="font-bold text-slate-800 truncate block">{typeName(item.problemType)}</span>
                    </div>
                  </div>

                  <div className="mt-1 text-[10px] text-slate-400 flex items-center justify-between">
                    <span>Raised: {item.raisedOn}</span>
                    {item.resolvedOn && (
                      <span className="text-emerald-600 font-semibold flex items-center gap-0.5">
                        <CheckCircle size={10} /> Resolved: {item.resolvedOn}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Complaint Detail Modal */}
      {selectedComplaintDetail && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl animate-in fade-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-extrabold text-sm text-[#0B2A6B]">{selectedComplaintDetail.id}</h3>
                <span className="text-[10px] text-slate-500 font-mono">Docket: {selectedComplaintDetail.docketNo}</span>
              </div>
              <button onClick={() => setSelectedComplaintDetail(null)} className="text-slate-400 hover:text-slate-600 font-bold">
                ✕
              </button>
            </div>

            <div className="py-3 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Status</span>
                <span className="font-bold text-blue-600">{selectedComplaintDetail.status}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Problem Type</span>
                <span className="font-bold text-slate-800">{typeName(selectedComplaintDetail.problemType)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">ATM ID</span>
                <span className="font-bold text-slate-800">{selectedComplaintDetail.atmId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">FLM Status</span>
                <span className="font-bold text-slate-800">{selectedComplaintDetail.flm}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Assigned Engineer</span>
                <span className="font-bold text-slate-800">{selectedComplaintDetail.engineerName}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <span className="text-[10px] text-slate-400 block mb-0.5">Remark</span>
                <p className="text-slate-700 italic">"{selectedComplaintDetail.remark}"</p>
              </div>
            </div>

            <button
              onClick={() => setSelectedComplaintDetail(null)}
              className="w-full h-10 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs hover:bg-slate-200"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
