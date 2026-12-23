// ALF Forecast (`/operations/alf-forecast`) — client UAT 16.12.2026: "Jo abhi SF Forecast hai uska name change hokar
// ALF Forecast hoga" + "ye dono ek hi merge hona hai": the SF cash forecast and ALF register tiles are one module.
// Sections (`?section=`):
//   (default) ALF Forecast — the UAT form (Save → View → Submit → Email) and data table (+ older SF forecasts, read-only)
//   approval  — approval, history and report of the ALF forecasts (the former ALF forecast page, unchanged)
//   sf        — SF daily forecast (the former SF cash forecast page: franchise-app entries, approve / reject)
//   register  — ALF register: disbursal, cash loading mapping, recovery and outstanding (record at `&record=ID`)
// Old links redirect here: /operations/sf-cash-forecast → section sf, /operations/alf → section register.
import { isReportView } from '@/lib/reportView'
import { lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { opsCan } from '../intel/opsData'
import { Loading } from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import AlfForecastSheet, { type SheetRow } from './AlfForecastSheet'

const AlfRegister = lazy(() => import('./AlfRegister'))
const AlfApproval = lazy(() => import('../business/AlfForecast'))
const BmCashForecast = lazy(() => import('../business/BmCashForecast'))

type Section = 'form' | 'approval' | 'sf' | 'register'
const SECTIONS: { value: Section; label: string }[] = [
  { value: 'form', label: 'ALF Forecast' },
  { value: 'approval', label: 'Approval & report' },
  { value: 'sf', label: 'SF daily forecast' },
  { value: 'register', label: 'Register (disbursal & recovery)' },
]

export default function AlfForecastHub() {
  const [params, setParams] = useSearchParams()
  const role = useRole()
  // the register reads /alf (operations module ALF); the other sections /forecast (module Forecasting, page gate)
  const sections = SECTIONS.filter((s) => s.value !== 'register' || opsCan('ALF', 'View', undefined, role))
  const raw = params.get('section')
  const section: Section = sections.some((s) => s.value === raw) ? (raw as Section) : 'form'
  // switching section starts that section clean (each one keeps its own filters in the URL)
  const open = (s: Section, extra: Record<string, string> = {}) =>
    setParams(new URLSearchParams({ ...(s === 'form' ? {} : { section: s }), ...extra }))
  // MIS & Reports shows the register only
  const nav = isReportView() ? null : (
    <Tabs inline chips className="mb-3 self-start" value={section} onChange={(v: Section) => v !== section && open(v)} tabs={sections} />
  )
  // an older SF forecast row opens the SF daily forecast on its date / ATM
  const openSf = (r: SheetRow) => open('sf', { date: r.fundingDate, atm: r.atmId })
  if (section === 'form') return <AlfForecastSheet nav={nav} onOpenSf={openSf} />
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {nav}
      <Suspense fallback={<Loading />}>
        {section === 'approval' ? (
          <AlfApproval defaultTab="approval" />
        ) : section === 'sf' ? (
          <BmCashForecast defaultKind="SF" />
        ) : (
          <AlfRegister />
        )}
      </Suspense>
    </div>
  )
}
