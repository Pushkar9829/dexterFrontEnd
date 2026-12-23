// /communication-hub/workflow-tasks/:taskId — one page per task: every step with date, time, person, status, comment and
// documents. Lines are only added, never changed. Comments and documents are added here.
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { FileDrop, FileRow } from '@/ds/FileDrop'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  CRISP_SCOPE,
  DataTable,
  DetailList,
  ErrorState,
  Field,
  LinkButton,
  Loading,
  PageHeader,
  Textarea,
} from '@/ds/ui'
import { useAccess } from '@/lib/access'
import { get, post, uploadFile } from '@/lib/api'
import { isNetworkCrm } from '@/lib/auth'
import { fmtDayTime } from '@/lib/format'
import { errMsg, PRIORITY_TONE } from '@/lib/helpers'
import { screenFor } from '@/lib/modules'
import { toast } from '@/lib/toast'
import { useApi } from '@/lib/useApi'
import { useWorkflowLoad, type ApiTask } from '@/data/workflow'
import { FileViewer } from '@/modules/common/FileViewer'
import { taskPerson } from './person'

type Line = ApiTask['history'][number]
const RULES = { accept: '.pdf,.jpg,.jpeg,.png', maxMb: 10 }

export default function TaskHistory() {
  const id = useParams().taskId ?? ''
  useWorkflowLoad(isNetworkCrm() ? [] : ['hierarchy']) // names of Dexter staff
  const task = useApi(() => get<ApiTask>(`/workflow/tasks/${encodeURIComponent(id)}`), [id])
  const mayWrite = useAccess().can('comm.tasks', 'Edit', true)
  const [file, setFile] = useState<{ fileId: string; name: string } | null>(null)
  const t = task.data
  if (task.error)
    return (
      <Card>
        <ErrorState message={task.error} onRetry={task.reload} />
      </Card>
    )
  if (!t) return <Loading />
  const columns = [
    { key: 'at', header: 'Date and time', cell: (l: Line) => <span className="whitespace-nowrap">{fmtDayTime(l.at)}</span> },
    { key: 'by', header: 'Person', cell: (l: Line) => <span className="whitespace-nowrap">{l.by}</span> },
    { key: 'st', header: 'Status', cell: (l: Line) => (l.status ? <StatusBadge value={l.status} /> : '—') },
    { key: 'tx', header: 'Step', cell: (l: Line) => <span className="block min-w-56 whitespace-normal">{l.text}</span> },
    { key: 'co', header: 'Comment', cell: (l: Line) => <span className="block min-w-44 whitespace-pre-wrap">{l.comment ?? '—'}</span> },
    {
      key: 'fi',
      header: 'Documents',
      cell: (l: Line) =>
        l.files?.length ? (
          <span className="flex flex-col items-start gap-1">
            {l.files.map((f) => (
              <Button key={f.fileId} size="sm" variant="brand-outline" icon="file" onClick={() => setFile(f)}>
                {f.name}
              </Button>
            ))}
          </span>
        ) : (
          '—'
        ),
    },
  ]
  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader
        title={t.taskId}
        breadcrumbs={[{ label: 'Workflow tasks', to: '/communication-hub/workflow-tasks' }]}
        singleLine
        meta={
          <span className="flex flex-wrap items-center gap-1.5">
            <StatusBadge value={t.status} />
            <Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge>
          </span>
        }
        actions={
          <LinkButton to={screenFor(t.module)} variant="brand-outline" size="sm" iconRight="externalLink">
            Open {t.module}
          </LinkButton>
        }
      />
      <div className="space-y-3">
        <Card>
          <CardHeader title={t.title} />
          <div className="p-4">
            <DetailList
              items={[
                { label: 'Module', value: t.module },
                { label: 'Reference', value: t.refId },
                { label: 'Site / ATM', value: [t.siteId, t.atmId].filter(Boolean).join(' / ') || '—' },
                { label: 'Organisation', value: t.orgName ?? 'Dexter' },
                { label: 'Assigned to', value: taskPerson(t) },
                { label: 'Assigned by', value: t.assignedBy },
                { label: 'Created', value: fmtDayTime(t.createdAt) },
                { label: 'Due', value: fmtDayTime(t.dueAt) },
                { label: 'Escalation level', value: `L${t.escalationLevel}` },
                { label: 'Completed', value: fmtDayTime(t.completedAt) },
              ]}
            />
          </div>
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title={`History (${t.history.length})`} />
          <DataTable columns={columns} rows={[...t.history].reverse()} rowKey={(l: Line) => `${l.at}|${l.text}`} minWidth={900} />
        </Card>
        {mayWrite ? <AddLine id={t.taskId} onSaved={task.reload} /> : null}
      </div>
      {file ? <FileViewer title={file.name} fileId={file.fileId} name={file.name} onClose={() => setFile(null)} /> : null}
    </div>
  )
}

function AddLine({ id, onSaved }: { id: string; onSaved: () => void }) {
  const [comment, setComment] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!comment.trim() && !files.length) return setProblem('Write a comment or add a document.')
    setBusy(true)
    setProblem('')
    try {
      const sent = await Promise.all(
        files.map(async (f) => ({ fileId: (await uploadFile(f, { purpose: 'task', entity: 'Task', ref: id })).fileId, name: f.name })),
      )
      await post(`/workflow/tasks/${encodeURIComponent(id)}/comments`, {
        ...(comment.trim() ? { comment: comment.trim() } : {}),
        ...(sent.length ? { files: sent } : {}),
      })
      setComment('')
      setFiles([])
      toast('Added to the history.')
      onSaved()
    } catch (e) {
      setProblem(errMsg(e, 'This was not saved.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <CardHeader title="Add a comment or document" />
      <div className="space-y-3 p-4">
        {problem ? <Alert tone="error">{problem}</Alert> : null}
        <Field label="Comment" htmlFor="task-comment">
          <Textarea
            id="task-comment"
            rows={3}
            maxLength={1000}
            value={comment}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setComment(e.target.value)}
          />
        </Field>
        <FileDrop
          {...RULES}
          multiple
          disabled={files.length >= 5}
          busy={busy && !!files.length}
          onFiles={(f) => setFiles((x) => [...x, ...f].slice(0, 5))}
        />
        {files.map((f, i) => (
          <FileRow key={`${f.name}${i}`} name={f.name} size={f.size} onRemove={() => setFiles((x) => x.filter((_, n) => n !== i))} />
        ))}
        <div className="flex justify-end">
          <Button icon="check" loading={busy} onClick={save}>
            Save
          </Button>
        </div>
      </div>
    </Card>
  )
}
