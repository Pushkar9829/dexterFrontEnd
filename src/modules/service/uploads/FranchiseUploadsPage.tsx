import { accessCanChain } from '@/lib/access'
import { useMemo, useState } from 'react'
import { get, post } from '@/lib/api'
import { useRole } from '@/lib/rbac'
import { downloadCsv } from '@/lib/export'
import { downloadAuthed } from '@/data/docsApi'
import { fetchAll } from '@/data/bizApi'
import type { FranchiseUpload } from '@/data/franchiseUploads'
import { Timeline } from '@/ds/Timeline'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  PageHeader,
  Pagination,
  Segmented,
  Select,
  Textarea,
} from '@/ds/ui'
import { DateRange } from '@/ds/kit'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDateTime, timeAgo } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'

// Review queue for photos, documents and KYC that franchises send from the mobile app.
// Same API and rules as the current screen: CRM / Operations / Admin approve or reject (reason required to reject),
// the franchise sees the decision in the app and gets a notification.

const REVIEWERS = ['Super Admin', 'Admin', 'Sub-Admin', 'Operations Team'] // backend UPLOAD_REVIEWERS
const TABS = [
  { value: 'pending', label: 'To review', status: 'Pending Verification' },
  { value: 'approved', label: 'Approved', status: 'Approved' },
  { value: 'rejected', label: 'Rejected', status: 'Rejected' },
  { value: 'all', label: 'All', status: undefined },
] as const
const FILTERS = ['tab', 'q', 'kind', 'from', 'to'] as const
const what = (u: FranchiseUpload) => (u.kind === 'KYC' ? `KYC · ${u.docType}` : u.category)
type Act = { kind: 'approve' | 'reject'; u: FranchiseUpload }

// CSV columns and values exactly as the current screen's DataGrid export (FranchiseUploads.tsx cols[].value).
const CSV_COLS: { label: string; value: (u: FranchiseUpload) => string }[] = [
  { label: 'Upload', value: (u) => u.uploadId },
  { label: 'Franchise', value: (u) => `${u.franchiseName} ${u.frId}` },
  { label: 'Site / ATM', value: (u) => `${u.siteId} ${u.atmId}` },
  { label: 'Type', value: (u) => (u.kind === 'KYC' ? `KYC ${u.docType}` : u.category) },
  { label: 'File', value: (u) => u.file.name },
  { label: 'Remarks', value: (u) => u.remarks },
  { label: 'Status', value: (u) => u.status },
]
// The API's `q` only covers uploadId, title, category, franchise name, ATM, site and doc type, and it has no date filter.
// Search therefore runs in the browser over every loaded upload, matching the current screen's columns plus the API fields.
const haystack = (u: FranchiseUpload) =>
  [...CSV_COLS.map((c) => c.value(u)), u.title, u.docType, u.docNumber, u.uploadedByName].join(' ').toLowerCase()
/** Same rule as the current DataGrid: compare the yyyy-mm-dd part of uploadedAt with from / to. */
const inRange = (iso: string | undefined, from: string, to: string) => {
  if (!from && !to) return true
  if (!iso) return false
  const d = new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) // IST calendar day, yyyy-mm-dd
  return (!from || d >= from) && (!to || d <= to)
}
const MAX_PAGES = 25 // fetchAll: 25 × 200 = 5,000 uploads

export default function FranchiseUploadsPage() {
  const toast = useToast()
  const role = useRole()
  const canReview = accessCanChain('franchise.uploads.review', 'Verify', REVIEWERS.includes(role), role)
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [open, setOpen] = useState<FranchiseUpload | null>(null)
  const [act, setAct] = useState<Act | null>(null)
  const tab = TABS.find((t) => t.value === values.tab) ?? TABS[0]

  // Search and date range need fields / filters the API lacks, so they switch the page to "browser mode":
  // every upload of the chosen type is loaded once (as the current screen does) and filtered here.
  const local = Boolean(values.q || values.from || values.to)
  const sort = tab.value === 'pending' ? 'uploadedAt' : '-uploadedAt'

  const list = useApi(
    () =>
      local
        ? Promise.resolve(null)
        : get<Page<FranchiseUpload>>('/franchise-uploads', { status: tab.status, kind: values.kind || undefined, page, limit, sort }),
    [local, tab.value, values.kind, page, limit],
  )
  const counts = useApi(
    () =>
      local
        ? Promise.resolve(null)
        : Promise.all(
            TABS.map((t) =>
              get<Page<FranchiseUpload>>('/franchise-uploads', { status: t.status, kind: values.kind || undefined, limit: 1 }).then(
                (r) => r.total,
              ),
            ),
          ),
    [local, values.kind],
  )
  const all = useApi(
    () =>
      local
        ? fetchAll<FranchiseUpload>('/franchise-uploads', { kind: values.kind || undefined, sort: '-uploadedAt' }, MAX_PAGES)
        : Promise.resolve(null),
    [local, values.kind],
  )
  const kyc = useApi(() => get<Page<FranchiseUpload>>('/franchise-uploads', { kind: 'KYC', limit: 1 }).then((r) => r.total), [])

  const matched = useMemo(() => {
    if (!all.data) return null
    const t = values.q.trim().toLowerCase()
    return all.data.filter((u) => (!t || haystack(u).includes(t)) && inRange(u.uploadedAt, values.from, values.to))
  }, [all.data, values.q, values.from, values.to])
  const localTabRows = useMemo(() => {
    if (!matched) return []
    const r = tab.status ? matched.filter((u) => u.status === tab.status) : matched
    return tab.value === 'pending' ? [...r].reverse() : r // oldest first in "To review", as the server sort
  }, [matched, tab.status, tab.value])
  const tabCounts = local
    ? matched
      ? TABS.map((t) => (t.status ? matched.filter((u) => u.status === t.status).length : matched.length))
      : null
    : counts.data

  const src = local ? all : list
  const total = local ? localTabRows.length : (list.data?.total ?? 0)
  const rows = local ? localTabRows.slice((page - 1) * limit, page * limit) : (list.data?.items ?? [])
  const hasData = local ? !!all.data : !!list.data
  const filtered = Boolean(values.q || values.kind || values.from || values.to)
  const truncated = local && (all.data?.length ?? 0) >= MAX_PAGES * 200
  // Clears the filters only; the tab stays (one URL update).
  const clearAll = () => (search.reset(), update({ q: '', kind: '', from: '', to: '' }))
  const reload = () => (local ? all.reload() : (list.reload(), counts.reload()))

  const [exporting, setExporting] = useState(false)
  const exportCsv = async () => {
    setExporting(true)
    try {
      // Whole filtered set of the current tab (not just this page), like the current screen's export.
      const out = local
        ? localTabRows
        : await fetchAll<FranchiseUpload>('/franchise-uploads', { status: tab.status, kind: values.kind || undefined, sort }, MAX_PAGES)
      if (!out.length) return toast.error('Nothing to export', 'No uploads match the current view.')
      downloadCsv(
        'franchise-uploads',
        CSV_COLS.map((c) => c.label),
        out.map((u) => CSV_COLS.map((c) => c.value(u) ?? '')),
      )
      toast.success(`Downloaded ${out.length} record${out.length === 1 ? '' : 's'}`)
    } catch (e) {
      toast.error('Could not export', e instanceof Error ? e.message : undefined)
    } finally {
      setExporting(false)
    }
  }
  const fetchFile = (u: FranchiseUpload) =>
    downloadAuthed(`/files/${encodeURIComponent(u.file.fileId)}/download`, u.file.name).catch((e: Error) =>
      toast.error('Could not download', e.message),
    )

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Franchise uploads"
        meta={
          tabCounts ? (
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <Badge tone={tabCounts[0] ? 'warning' : 'neutral'}>{tabCounts[0]} to review</Badge>
              {local && all.data ? (
                <span
                  title={`Search and dates are applied in this browser over all ${all.data.length.toLocaleString('en-IN')} loaded uploads${values.kind ? ' of this type' : ''}, because the server can't search FR ID, remarks or file name or filter by date.${truncated ? ' Only the latest 5,000 were loaded; narrow the type to see older ones.' : ''}`}
                >
                  <Badge tone={truncated ? 'warning' : 'neutral'}>
                    {truncated ? 'Latest 5,000 searched' : `Searched in browser (${all.data.length.toLocaleString('en-IN')})`}
                  </Badge>
                </span>
              ) : null}
            </span>
          ) : null
        }
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
              Refresh
            </Button>
          </>
        }
      />

      {!canReview ? (
        <Alert tone="info" className="mb-2 shrink-0 !py-1.5 text-label">
          <span className="block truncate" title="View only. CRM, Operations and Admin users verify franchise uploads.">
            View only. CRM, Operations and Admin users verify franchise uploads.
          </span>
        </Alert>
      ) : null}

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={total ?? 0}
          noun={['upload', 'uploads']}
          view={
            <Segmented
              neutral
              label="Status"
              value={tab.value}
              onChange={(v: string) => update({ tab: v === 'pending' ? '' : v })}
              options={TABS.map((t, i) => ({
                value: t.value,
                label: t.value === 'all' ? 'All' : t.label,
                count: tabCounts?.[i] ?? undefined,
              }))}
            />
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search upload, franchise, FR ID, site, ATM, type, file, remarks',
            label: 'Search uploads',
          }}
        >
          <FiltersButton
            count={[values.kind, values.from || values.to].filter(Boolean).length}
            onReset={() => update({ kind: '', from: '', to: '' })}
          >
            <FilterField label="Type">
              <Select
                value={values.kind}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ kind: e.target.value })}
                aria-label="Type"
              >
                <option value="">Any type</option>
                <option value="Upload">Photos and documents</option>
                <option value="KYC">KYC{kyc.data != null ? ` (${kyc.data})` : ''}</option>
              </Select>
            </FilterField>
            <FilterField label="Uploaded">
              <DateRange className="!flex-nowrap [&_input]:!w-auto [&_input]:min-w-0 [&_input]:flex-1" />
            </FilterField>
          </FiltersButton>
          <Button
            variant="secondary"
            size="sm"
            icon="download"
            loading={exporting}
            disabled={!hasData || total === 0}
            onClick={() => void exportCsv()}
          >
            Export CSV
          </Button>
        </ListBar>
        {src.error && !hasData ? (
          <ErrorState message={src.error} onRetry={reload} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * (local ? limit : list.data?.limit || limit)}
            loading={src.loading && !hasData}
            rows={rows}
            rowKey={(u: FranchiseUpload) => u.uploadId}
            onRowClick={(u: FranchiseUpload) => setOpen(u)}
            minWidth={1040}
            empty={
              <EmptyState
                icon={filtered ? 'search' : tab.value === 'pending' ? 'checkCircle' : 'inbox'}
                title={filtered ? 'No matching uploads' : tab.value === 'pending' ? 'Nothing waiting for review' : 'No uploads here'}
                description={
                  filtered
                    ? 'Try another search, type or date range.'
                    : 'Site photos, documents and KYC sent from the franchise app show up here.'
                }
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : null
                }
              />
            }
            columns={[
              {
                key: 'id',
                header: 'Upload',
                cell: (u: FranchiseUpload) => (
                  <span className="block">
                    <span className="block font-medium whitespace-nowrap text-ink tabular-nums">{u.uploadId}</span>
                    <span className="block text-caption whitespace-nowrap text-muted" title={fmtDateTime(u.uploadedAt)}>
                      {timeAgo(u.uploadedAt)}
                    </span>
                  </span>
                ),
              },
              {
                key: 'fr',
                header: 'Franchise',
                cell: (u: FranchiseUpload) => (
                  <span className="block">
                    <span className="block max-w-[14rem] truncate font-medium text-ink" title={u.franchiseName}>
                      {u.franchiseName}
                    </span>
                    <span
                      className="block max-w-[14rem] truncate text-caption whitespace-nowrap text-muted"
                      title={`${u.frId} · ${u.uploadedByName}`}
                    >
                      {u.frId} · {u.uploadedByName}
                    </span>
                  </span>
                ),
              },
              {
                key: 'site',
                header: 'Site / ATM',
                cell: (u: FranchiseUpload) =>
                  u.siteId ? (
                    <span className="block whitespace-nowrap tabular-nums">
                      <span className="block">{u.siteId}</span>
                      <span className="block text-caption text-muted">{u.atmId}</span>
                    </span>
                  ) : (
                    <span className="text-subtle">—</span>
                  ),
              },
              {
                key: 'what',
                header: 'Type',
                cell: (u: FranchiseUpload) => (
                  <span className="block">
                    <span className="block font-medium whitespace-nowrap text-ink">{what(u)}</span>
                    <span className="block max-w-[14rem] truncate text-caption text-muted">{u.title || u.docNumber || ''}</span>
                  </span>
                ),
              },
              {
                key: 'file',
                header: 'File',
                cell: (u: FranchiseUpload) => (
                  <button
                    type="button"
                    className="inline-flex max-w-[12rem] items-center gap-1 truncate text-body text-brand-700 hover:underline"
                    onClick={() => void fetchFile(u)}
                    title={u.file.name}
                  >
                    {u.file.name}
                  </button>
                ),
              },
              {
                key: 'st',
                header: 'Status',
                cell: (u: FranchiseUpload) => (
                  <span className="block">
                    <StatusBadge value={u.status} label={u.status === 'Pending Verification' ? 'To review' : u.status} />
                    {u.reviewedByName ? (
                      <span
                        className="mt-0.5 block max-w-[12rem] truncate text-caption text-muted"
                        title={`${u.reviewedByName}${u.reviewRemark ? ` · ${u.reviewRemark}` : ''}`}
                      >
                        {u.reviewedByName}
                        {u.reviewRemark ? ` · ${u.reviewRemark}` : ''}
                      </span>
                    ) : null}
                  </span>
                ),
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (u: FranchiseUpload) =>
                  u.status === 'Pending Verification' && canReview ? (
                    <span className="flex gap-1 whitespace-nowrap">
                      <Button size="sm" icon="x" onClick={() => setAct({ kind: 'reject', u })} variant="danger-outline">
                        Reject
                      </Button>
                      <Button size="sm" icon="check" onClick={() => setAct({ kind: 'approve', u })} variant="success-outline">
                        Approve
                      </Button>
                    </span>
                  ) : u.reviewedAt ? (
                    <span className="text-caption whitespace-nowrap text-muted">{fmtDateTime(u.reviewedAt)}</span>
                  ) : null,
              },
            ]}
          />
        )}
        {hasData && total > 0 ? (
          <Pagination
            page={page}
            limit={local ? limit : list.data?.limit || limit}
            total={total}
            onPage={(p: number) => update({ page: p })}
            onLimit={setLimit}
          />
        ) : null}
      </Card>

      <Modal
        open={!!open}
        size="lg"
        onClose={() => setOpen(null)}
        title={open ? `${open.uploadId} · ${what(open)}` : ''}
        description={open ? `${open.franchiseName} · sent ${fmtDateTime(open.uploadedAt)}` : undefined}
        footer={
          open ? (
            <>
              <Button variant="secondary" icon="download" onClick={() => void fetchFile(open)}>
                Download file
              </Button>
              {open.status === 'Pending Verification' && canReview ? (
                <>
                  <Button variant="danger-outline" icon="x" onClick={() => (setAct({ kind: 'reject', u: open }), setOpen(null))}>
                    Reject
                  </Button>
                  <Button icon="check" onClick={() => (setAct({ kind: 'approve', u: open }), setOpen(null))}>
                    Approve
                  </Button>
                </>
              ) : null}
            </>
          ) : null
        }
      >
        {open ? (
          <>
            <DetailList
              className="-mx-4"
              items={[
                {
                  label: 'Status',
                  value: <StatusBadge value={open.status} label={open.status === 'Pending Verification' ? 'To review' : open.status} />,
                },
                { label: 'Franchise', value: `${open.franchiseName} · ${open.frId}` },
                { label: 'Sent by', value: open.uploadedByName },
                { label: 'Site / ATM', value: open.siteId ? `${open.siteId} · ${open.atmId}` : undefined },
                { label: 'Type', value: what(open) },
                open.kind === 'KYC'
                  ? { label: 'Document number', value: open.docNumber || undefined }
                  : { label: 'Title', value: open.title || undefined },
                { label: 'Remarks', value: open.remarks || undefined },
                { label: 'File', value: `${open.file.name}${open.file.size ? ` · ${Math.ceil(open.file.size / 1024)} KB` : ''}` },
                open.reviewedAt
                  ? {
                      label: 'Decision',
                      value: `${open.status} by ${open.reviewedByName ?? '—'}, ${fmtDateTime(open.reviewedAt)}${open.reviewRemark ? ` · ${open.reviewRemark}` : ''}`,
                    }
                  : null,
              ]}
            />
            {open.history?.length ? <Timeline className="mt-3 border-t border-line pt-3" oldestFirst items={open.history} /> : null}
          </>
        ) : null}
      </Modal>

      {act ? (
        <ReviewDialog
          act={act}
          onClose={() => setAct(null)}
          onDone={(u) => {
            setAct(null)
            toast.success(`${u.uploadId} ${u.status.toLowerCase()}`, 'The franchise has been notified.')
            reload()
          }}
        />
      ) : null}
    </div>
  )
}

function ReviewDialog({ act, onClose, onDone }: { act: Act; onClose: () => void; onDone: (u: FranchiseUpload) => void }) {
  const [remark, setRemark] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tried, setTried] = useState(false)
  const reject = act.kind === 'reject'
  const save = async () => {
    setTried(true)
    if (reject && remark.trim().length < 3) return
    setBusy(true)
    setError(null)
    try {
      onDone(
        await post<FranchiseUpload>(`/franchise-uploads/${encodeURIComponent(act.u.uploadId)}/review`, {
          decision: reject ? 'Rejected' : 'Approved',
          remark: remark.trim(),
        }),
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Review failed')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={busy ? undefined : onClose}
      title={reject ? `Reject ${act.u.uploadId}` : `Approve ${act.u.uploadId}`}
      description={`${act.u.franchiseName} · ${what(act.u)} · ${act.u.file.name}`}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant={reject ? 'danger' : 'primary'} loading={busy} onClick={save}>
            {reject ? 'Reject' : 'Approve'}
          </Button>
        </>
      }
    >
      {error ? <Alert className="mb-3">{error}</Alert> : null}
      <Field
        label={reject ? 'Reason (shown to the franchise)' : 'Remark'}
        required={reject}
        hint={reject ? undefined : 'Optional.'}
        htmlFor="rev-remark"
        error={tried && reject && remark.trim().length < 3 ? 'Give the reason (at least 3 characters)' : undefined}
      >
        <Textarea
          id="rev-remark"
          rows={3}
          maxLength={500}
          value={remark}
          invalid={tried && reject && remark.trim().length < 3}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRemark(e.target.value)}
        />
      </Field>
    </Modal>
  )
}
