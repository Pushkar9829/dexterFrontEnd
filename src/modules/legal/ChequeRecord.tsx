import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { del, get } from '@/lib/api'
import {
  CRISP_SCOPE,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  LinkButton,
  Loading,
  PageHeader,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { CHEQUE_BASE } from './ChequeList'
import { registerPath, rq } from './data'
import {
  DeleteDialog,
  EventsCard,
  FileButton,
  StatusPill,
  ViewOnlyNote,
  day,
  enc,
  sizeLabel,
  useLegalAccess,
  when,
  type ChequeRec,
  type FileRef,
} from './shared'

type Entry = ChequeRec['chequeEntries'][number]

/** One cheque collection record (GET /legal/cheques/:id). */
export default function ChequeRecord() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const a = useLegalAccess()
  const res = useApi(() => get<ChequeRec>(`${registerPath(a.franchisee, 'cheques')}/${enc(id)}`), [id, a.franchisee])
  const [deleting, setDeleting] = useState(false)
  // useApi keeps the previous record while the next id loads: only show the record the URL asks for.
  const r = res.data && res.data.chequeId === id ? res.data : null
  if (res.error && !r) return <ErrorState title="Could not load this cheque record" message={res.error} onRetry={res.reload} />
  if (!r) return <Loading />
  const back = a.report ? `${CHEQUE_BASE}?source=report` : CHEQUE_BASE
  return (
    <div data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        breadcrumbs={[{ label: 'Cheques (FM checks)', to: back }]}
        title={`Cheque collection · ${r.siteId}`}
        meta={<StatusPill status={r.acknowledgement} />}
        actions={
          <>
            {a.remove ? (
              <Button size="sm" variant="danger-outline" icon="trash" onClick={() => setDeleting(true)}>
                Delete
              </Button>
            ) : null}
            {a.edit ? (
              <LinkButton to={`${CHEQUE_BASE}/${enc(r.chequeId)}/edit`} size="sm" variant="edit-outline" icon="edit">
                Edit
              </LinkButton>
            ) : null}
          </>
        }
      />
      <ViewOnlyNote />
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 xl:grid-cols-2">
          <Card>
            <CardHeader title="Site and franchise" icon="atm" description={r.chequeId} />
            <DetailList
              items={[
                {
                  label: 'Site ID',
                  value: (
                    <Link to={rq(`/legal/sites/${enc(r.siteId)}`, a.report)} className="text-brand-700 hover:underline">
                      {r.siteId}
                    </Link>
                  ),
                },
                { label: 'ATM ID', value: r.atmId },
                { label: 'FR name', value: r.franchiseeName },
                { label: 'Mobile number', value: r.mobileNumber },
                { label: 'Model', value: r.model },
                { label: 'Collection type', value: <Badge tone="indigo">{r.type}</Badge> },
                { label: 'Created', value: when(r.createdAt) },
                { label: 'Last updated', value: when(r.updatedAt) },
              ]}
            />
          </Card>
          <Card>
            <CardHeader title="Dispatch and acknowledgement" icon="truck" />
            <DetailList
              items={[
                { label: 'FR bank name', value: r.frBankName },
                {
                  label: 'Collection POD',
                  value: r.frPod ? `${r.frPod} · ${day(r.frPodDate)}${r.courierName ? ` · ${r.courierName}` : ''}` : null,
                },
                { label: 'Hitachi cheque', value: r.hitachiChequeNumber },
                { label: 'Dexter cheque', value: r.dexterChequeNumber },
                {
                  label: 'Dispatch POD',
                  value: r.podToBank ? `${r.podToBank} · ${day(r.bankPodDate)}${r.dispatchCourier ? ` · ${r.dispatchCourier}` : ''}` : null,
                },
                { label: 'Dispatched to', value: r.dispatchedTo },
                { label: 'Dispatched by', value: r.dispatchedBy },
                { label: 'Received by', value: r.receivedBy },
                { label: 'Handover staff', value: r.handoverStaff },
                { label: 'Acknowledgement', value: <StatusPill status={r.acknowledgement} /> },
                { label: 'Remark', value: r.remark },
              ]}
            />
          </Card>
        </div>
        <Card className="overflow-hidden">
          <CardHeader
            title="Cheque entries"
            icon="banknote"
            description={`${r.chequeEntries.length} cheque${r.chequeEntries.length === 1 ? '' : 's'}`}
          />
          <DataTable
            rows={r.chequeEntries}
            rowKey={(e: Entry) => String(e.sn)}
            minWidth={640}
            columns={[
              { key: 'sn', header: 'S.N.', cell: (e: Entry) => <span className="tabular-nums">{e.sn}</span> },
              { key: 'b', header: 'Bank name', cell: (e: Entry) => e.bankName },
              { key: 'ac', header: 'Account number', cell: (e: Entry) => <span className="tabular-nums">{e.accountNumber}</span> },
              { key: 'cq', header: 'Cheque number', cell: (e: Entry) => <span className="tabular-nums">{e.chequeNumber}</span> },
              { key: 'al', header: 'Allotted to', cell: (e: Entry) => <Badge>{e.allottedTo}</Badge> },
            ]}
          />
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title="Documents" icon="file" description={r.documentType} />
          <DataTable
            rows={r.documents}
            rowKey={(d: FileRef) => `${d.fileId ?? ''}${d.name}`}
            minWidth={520}
            empty={<EmptyState icon="file" title="No documents attached" />}
            columns={[
              {
                key: 'n',
                header: 'File',
                cell: (d: FileRef) => (
                  <span className="block max-w-[24rem] truncate text-ink" title={d.name}>
                    {d.name}
                  </span>
                ),
              },
              {
                key: 's',
                header: 'Size',
                align: 'right',
                cell: (d: FileRef) => <span className="tabular-nums">{sizeLabel(d.sizeKb)}</span>,
              },
              { key: 'a', header: 'Actions', cell: (d: FileRef) => (a.download ? <FileButton file={d} /> : null) },
            ]}
          />
        </Card>
        {a.franchisee ? null : <EventsCard events={r.events ?? []} exportName={`${r.chequeId}-history`} showVersions={false} />}
      </div>
      <DeleteDialog
        open={deleting}
        what={`the cheque record for ${r.siteId}`}
        onClose={() => setDeleting(false)}
        onDelete={async (reason) => {
          await del(`/legal/cheques/${enc(r.chequeId)}`, { reason })
          toast.success('Cheque record deleted')
          navigate(back)
        }}
      />
    </div>
  )
}
