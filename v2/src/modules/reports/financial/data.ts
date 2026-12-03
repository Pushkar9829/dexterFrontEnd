// Rows of one financial sheet. API mode: GET /reports/sheets/:sheet (same call as the current app's sheet store), with
// loading / error / retry. Without a backend: the current app's browser store (seeded sample rows), unchanged.
import { apiEnabled, fetchAll } from '@/data/bizApi'
import type { Row } from '@/data/reportsFinancial'
import { useApi } from '~/lib/useApi'
import type { ReportDef } from './defs'

type ApiSheetRow = { rowId: string; data: Record<string, string | number | null>; version: number }
const toRow = (r: ApiSheetRow): Row => {
  const o: Row = { id: r.rowId }
  for (const [k, v] of Object.entries(r.data ?? {})) o[k] = v === null || v === undefined ? '' : String(v)
  return o
}

export type SheetRows = { rows: Row[]; loading: boolean; error: string | null; reload: () => void }

function useServerRows(def: ReportDef): SheetRows {
  const q = useApi(async () => (await fetchAll<ApiSheetRow>(`/reports/sheets/${def.slug}`)).map(toRow), [def.slug])
  return { rows: q.data ?? [], loading: q.loading && !q.data, error: q.error, reload: q.reload }
}

function useLocalRows(def: ReportDef): SheetRows {
  return { rows: def.store.use(), loading: false, error: null, reload: () => undefined }
}

/** Chosen once (apiEnabled never changes at runtime), so the hook order stays stable. */
export const useSheetRows: (def: ReportDef) => SheetRows = apiEnabled ? useServerRows : useLocalRows
