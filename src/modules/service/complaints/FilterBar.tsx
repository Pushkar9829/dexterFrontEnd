import { createStore } from '@/lib/store'
import { apiEnabled } from '@/lib/api'
import { RANGE_PRESETS, type DashFilter } from './filters'

export const DEFAULT_FILTER: DashFilter = apiEnabled
  ? { from: RANGE_PRESETS[4].from, to: RANGE_PRESETS[4].to, projects: [], states: [] } // live data: last 30 days
  : { from: '2026-10-01', to: '2026-10-06', projects: [], states: [] }
/** Shared by the Management and Asset dashboards so the filter survives tab switches. */
export const filterStore = createStore<DashFilter>(
  apiEnabled ? 'dexter.api.complaints.filters.v1' : 'dexter.complaints.filters.v1',
  () => DEFAULT_FILTER,
)
