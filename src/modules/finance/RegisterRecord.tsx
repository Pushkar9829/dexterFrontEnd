import { ownEntryOk } from '@/lib/access'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { del, get, patch, post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { useReportMode } from '@/lib/useReportMode'
import {
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Textarea,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { getSession } from '@/lib/auth'
import { useStageRights } from './approvals'
import {
  STATUS,
  statusLabel,
  day,
  errText,
  getPath,
  inr,
  isDeletable,
  isMaker,
  monthLabel,
  todayIso,
  type FinRec,
  type Versions,
} from './lib'
import RecordForm, {
  DocumentTable,
  FileChip,
  blankErrors,
  buildBody,
  duplicateError,
  labelOf,
  newOverrides,
  savedOverrides,
  serverErrors,
  validateForm,
  type FormValue,
} from './RecordForm'
import { GROUP_TITLE, type Field as FieldDef, type Register } from './registers'
import { printGstInvoice } from './print'
import { loadEmployees } from './lookup'
import { IciciSrMailButton } from './IciciSrMail'
import { MoneyInput } from '@/ds/RupeeInput'

type Mode = 'view' | 'edit' | 'correct'

function show(f: FieldDef, r: FinRec): ReactNode {
  const v = f.key === '@atmId' ? r.atmId : f.key === '@siteId' ? r.siteId : getPath(r.data, f.key)
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return null
  if (f.linkTo && f.computed)
    return (
      <Link className="font-medium text-brand-700 hover:underline" to={f.linkTo(String(v))}>
        {String(v)}
      </Link>
    )
  switch (f.type) {
    case 'money':
    case 'signedMoney':
      return <span className="tabular-nums">{inr(v)}</span>
    case 'date':
      return day(v)
    case 'month':
      return monthLabel(v)
    case 'select':
      return f.optionLabel ? f.optionLabel(v as string | number) : String(v)
    case 'bool':
      return v ? 'Yes' : 'No'
    case 'file':
      return <FileChip id={String(v)} />
    case 'files':
      if (f.docTypes) return <DocumentTable ids={v as string[]} />
      return (
        <span className="flex flex-wrap gap-1.5">
          {(v as string[]).map((id) => (
            <FileChip key={id} id={id} />
          ))}
        </span>
      )
    case 'kyc':
      return (
        <span className="block space-y-0.5">
          {(v as { person: string; vendorName: string; docType: string; docRefNo: string }[]).map((k, i) => (
            <span key={i} className="block">
              {k.person} · {k.vendorName} · {k.docType} {k.docRefNo}
            </span>
          ))}
        </span>
      )
    default:
      return String(v)
  }
}

const formFrom = (cfg: Register, r?: FinRec, preset?: Record<string, any>): FormValue => ({
  data: r ? structuredClone(r.data) : { ...cfg.defaults(), ...preset },
  atmId: r?.atmId ?? '',
  siteId: r?.siteId ?? '',
  overrides: savedOverrides(r),
  overrideReason: '',
})

/** Breadcrumbs: back to Finance › list, or in report mode back to Reports › the report. */
function crumbs(cfg: Register, report: boolean) {
  const listLabel =
    cfg.key === 'settlement-mappings'
      ? 'Account mapping'
      : cfg.group && cfg.group !== 'bank' && cfg.group !== 'gst'
        ? GROUP_TITLE[cfg.group]
        : cfg.title
  return report
    ? [
        { label: 'Reports', to: '/reports' },
        { label: cfg.reportTitle ?? listLabel, to: cfg.reportList ?? `${cfg.list}?source=report` },
      ]
    : [
        { label: 'Finance', to: '/finance' },
        { label: listLabel, to: cfg.list },
      ]
}

export default function RegisterRecord({ cfg, report = false }: { cfg: Register; report?: boolean }) {
  const { id = 'new' } = useParams()
  const { isReport } = useReportMode()
  const isNew = id === 'new'
  const rep = report || isReport
  const [query] = useSearchParams()
  if (isNew && rep)
    return <ErrorState title="Not available in reports" message="Reports are view-only; new records are added from Finance." />
  return isNew ? <Editor cfg={cfg} mode="create" preset={cfg.presets?.(query)} /> : <Viewer key={id} cfg={cfg} id={id} report={rep} />
}

/** Create / edit / correct one record. */
function Editor({
  cfg,
  mode,
  rec,
  preset,
  onDone,
  onCancel,
}: {
  cfg: Register
  mode: 'create' | 'edit' | 'correct'
  rec?: FinRec
  preset?: Record<string, any>
  onDone?: (r: FinRec) => void
  onCancel?: () => void
}) {
  const navigate = useNavigate()
  const toast = useToast()
  const allow = useCanIn('Finance')
  const [value, setValue] = useState<FormValue>(() => formFrom(cfg, rec, preset))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState<'draft' | 'submit' | null>(null)
  const [uploading, setUploading] = useState(false)
  const [formKey, setFormKey] = useState(0)
  const base = `/finance/${cfg.key}`
  const canSubmit = allow('Create')
  const allowed = mode === 'create' ? allow('Create') : allow('Edit')

  const reset = () => {
    setValue(formFrom(cfg, rec, preset))
    setErrors({})
    setFormKey((k) => k + 1)
  }
  const preview = () => {
    const overrides = Object.fromEntries(Object.entries(value.overrides ?? {}).map(([k, v]) => [k, { value: v }]))
    const ok = printGstInvoice(
      {
        recordId: rec?.recordId ?? '',
        status: rec?.status ?? 'Draft',
        atmId: value.atmId || undefined,
        siteId: value.siteId || undefined,
        ext: rec?.ext,
        data: value.data,
        overrides,
      },
      { preview: true },
    )
    if (!ok) toast.error('The preview window was blocked', 'Allow pop-ups for this site, then try again.')
  }

  /** Submit opens a review of the whole entry first (UAT 07.12.2026 §4: Data entry → Review → Admin approval → Lock). */
  const [review, setReview] = useState(false)
  const askReview = () => {
    if (uploading) return toast.error('Wait for the upload to finish')
    const errs: Record<string, string> = { ...validateForm(cfg, value), ...blankErrors(cfg, value, rec) }
    if (mode === 'correct' && reason.trim().length < 5) errs.__reason = 'Give the reason for the correction (at least 5 characters)'
    setErrors(errs)
    if (Object.keys(errs).length) return toast.error('Check the highlighted fields')
    setReview(true)
  }
  const save = async (submit: boolean) => {
    setReview(false)
    if (uploading) {
      toast.error('Wait for the upload to finish')
      return
    }
    // required fields are checked on submit only: a draft may be incomplete
    const errs: Record<string, string> = { ...(submit ? validateForm(cfg, value) : {}), ...blankErrors(cfg, value, rec) }
    if (mode === 'correct' && reason.trim().length < 5) errs.__reason = 'Give the reason for the correction (at least 5 characters)'
    // a new or changed override needs its own reason (a correction's reason stands in for it)
    if (
      newOverrides(value, rec).length &&
      (value.overrideReason ?? '').trim().length < 5 &&
      !(mode === 'correct' && reason.trim().length >= 5)
    )
      errs.overrideReason = 'Give the reason for overriding the calculated values (at least 5 characters)'
    setErrors(errs)
    if (Object.keys(errs).length) {
      toast.error('Check the highlighted fields')
      return
    }
    setBusy(submit ? 'submit' : 'draft')
    const dup = await duplicateError(cfg, value, rec?.recordId)
    if (Object.keys(dup).length) {
      setErrors(dup)
      setBusy(null)
      toast.error('Already recorded', Object.values(dup)[0])
      return
    }
    const body = buildBody(cfg, value, rec)
    // edit / correct + submit are two calls: when the save went through but the submit did not, the record is a
    // saved draft now (a retry of /correct would be refused), so show it as such instead of "Not saved"
    let saved: FinRec | null = null
    try {
      let out: FinRec
      if (mode === 'create') out = await post<FinRec>(base, { ...body, submit })
      else if (mode === 'edit') {
        out = saved = await patch<FinRec>(`${base}/${encodeURIComponent(rec!.recordId)}`, body)
        // a record already waiting for approval stays in the queue after the edit (no second submit)
        if (submit && (out.status === 'Draft' || out.status === 'Rejected'))
          out = await post<FinRec>(`${base}/${encodeURIComponent(rec!.recordId)}/submit`)
      } else {
        out = saved = await post<FinRec>(`${base}/${encodeURIComponent(rec!.recordId)}/correct`, { reason: reason.trim(), changes: body })
        if (submit) out = await post<FinRec>(`${base}/${encodeURIComponent(rec!.recordId)}/submit`)
      }
      toast.success(submit ? `${out.recordId} sent for approval` : `${out.recordId} saved as draft`)
      if (mode === 'create') navigate(`${cfg.recordBase}/${encodeURIComponent(out.recordId)}`, { replace: true })
      else onDone?.(out)
    } catch (e) {
      if (saved) {
        toast.error(`${saved.recordId} saved as draft, not sent for approval`, errText(e))
        onDone?.(saved)
        return
      }
      const se = serverErrors(e)
      setErrors(se)
      toast.error('Not saved', errText(e))
    } finally {
      setBusy(null)
    }
  }

  // 19.12.2026: 'New CLF payment' / 'New GST mapping' — acronyms keep their capitals in the title and breadcrumb
  const lowerWords = (t: string) =>
    t
      .split(' ')
      .map((w) => (/^[A-Z0-9/&().-]{2,}$/.test(w) ? w : w.toLowerCase()))
      .join(' ')
  const title = mode === 'create' ? `New ${lowerWords(cfg.singular)}` : mode === 'edit' ? `Edit ${rec!.recordId}` : `Edit ${rec!.recordId}`
  return (
    <div data-crisp-page className={`flex flex-col pb-6 ${CRISP_SCOPE}`}>
      <PageHeader title={title} breadcrumbs={crumbs(cfg, false)} />
      {uploading ? (
        <Alert tone="info" className="mb-4" title="Uploading">
          Saving is paused until the file upload finishes.
        </Alert>
      ) : null}
      {Object.keys(errors).some((k) => k !== '__reason') ? (
        <Alert tone="error" className="mb-4" title="Check these fields">
          {Object.entries(errors)
            .filter(([k]) => k !== '__reason')
            .map(([k, m]) => `${fieldLabel(cfg, k, value.data)}: ${m}`)
            .join(' · ')}
        </Alert>
      ) : null}
      {!allowed ? (
        <Alert tone="warning" className="mb-4" title="View only">
          Your role cannot {mode === 'create' ? 'add' : 'change'} finance records.
        </Alert>
      ) : null}
      {mode === 'correct' ? (
        <Card className="mb-4">
          <CardHeader
            title="Correction"
            description="The approved version is kept in History; this becomes a new draft version for approval."
            tone="neutral"
          />
          <div className="p-4">
            <Field label="Reason for the correction" required error={errors.__reason} htmlFor="corr-reason">
              <Textarea
                id="corr-reason"
                rows={2}
                maxLength={500}
                value={reason}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setReason(e.target.value)}
              />
            </Field>
          </div>
        </Card>
      ) : null}
      {mode === 'edit' && rec?.status === 'Rejected' && rec.rejectReason ? (
        <Alert tone="error" className="mb-4" title="Rejected">
          {rec.rejectReason}
        </Alert>
      ) : null}
      {mode === 'edit' && rec && (rec.status === 'Submitted' || rec.status === 'Verified') ? (
        <Alert tone="info" className="mb-4" title="Waiting for approval — still editable">
          Corrections are allowed until the Admin approves it. After saving it goes back to the first check
          {rec.status === 'Verified' ? ' (Finance verifies it again)' : ''}.
        </Alert>
      ) : null}
      <RecordForm
        key={formKey}
        cfg={cfg}
        value={value}
        onChange={setValue}
        errors={errors}
        refId={rec?.recordId}
        onUploading={setUploading}
      />
      {/* 19.12.2026 (client): Cancel / save pinned to the bottom while the form scrolls — one format for every form */}
      <Card className="sticky bottom-0 z-10 mt-4 flex shrink-0 flex-wrap items-center justify-between gap-2 p-3">
        <Button icon="x" onClick={() => (onCancel ? onCancel() : navigate(cfg.list))} variant="danger-outline">
          Cancel
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            icon="refresh"
            disabled={!!busy || uploading}
            onClick={reset}
            title={mode === 'create' ? 'Clear the form' : 'Back to the saved values'}
            variant="edit-outline"
          >
            Reset
          </Button>
          {cfg.key === 'gst-invoices' ? (
            <Button variant="brand-outline" icon="eye" onClick={preview}>
              Preview invoice
            </Button>
          ) : null}
          {cfg.key === 'gst-mappings' ? <GstDossier data={value.data} /> : null}
          {cfg.key === 'ac-change-requests' || cfg.key === 'payout-accounts' || cfg.key === 'gst-mappings' ? (
            <EmailButton kind={cfg.key} data={value.data} atmId={value.atmId} />
          ) : null}
          {allowed ? (
            <Button
              icon="file"
              loading={busy === 'draft'}
              disabled={!!busy || uploading}
              onClick={() => save(false)}
              title={uploading ? 'Wait for the upload to finish' : undefined}
              variant="brand-outline"
            >
              Save draft
            </Button>
          ) : null}
          {allowed && canSubmit ? (
            <Button
              icon="send"
              loading={busy === 'submit'}
              disabled={!!busy || uploading}
              onClick={askReview}
              title={uploading ? 'Wait for the upload to finish' : undefined}
            >
              {rec && (rec.status === 'Submitted' || rec.status === 'Verified') ? 'Review and save' : 'Review and submit'}
            </Button>
          ) : null}
        </div>
      </Card>
      <Modal
        open={review}
        onClose={() => setReview(false)}
        size="lg"
        title="Review before submitting"
        description="Check every value. You can still correct it until the Admin approves it; after the approval it is locked."
        footer={
          <>
            <Button icon="edit" variant="edit-outline" onClick={() => setReview(false)}>
              Back to edit
            </Button>
            <Button icon="send" loading={busy === 'submit'} onClick={() => save(true)}>
              Confirm and submit
            </Button>
          </>
        }
      >
        <ReviewSummary cfg={cfg} value={value} />
      </Modal>
    </div>
  )
}

/** Read-only summary of what is about to be submitted, section by section. */
function ReviewSummary({ cfg, value }: { cfg: Register; value: FormValue }) {
  const fake = {
    recordId: '',
    status: 'Draft',
    version: 1,
    data: value.data,
    atmId: value.atmId,
    siteId: value.siteId,
  } as unknown as FinRec
  return (
    <div className="flex flex-col gap-3">
      {cfg.sections.map((s) => {
        const items = s.fields
          .filter((f) => !f.showIf || f.showIf(value.data))
          .map((f) => ({ label: labelOf(f, value.data), value: show(f, fake) }))
          .filter((x) => x.value !== null)
        if (!items.length) return null
        return (
          <div key={s.title}>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{s.titleFor?.(value.data) ?? s.title}</p>
            <DetailList items={items} />
          </div>
        )
      })}
    </div>
  )
}

const fieldLabel = (cfg: Register, key: string, data: Record<string, any>) => {
  if (key === '@atmId') return 'ATM ID'
  if (key === '@siteId') return 'Site ID'
  if (key === 'overrideReason') return 'Override reason'
  const f = cfg.sections.flatMap((s) => s.fields).find((x) => x.key === key)
  return f ? labelOf(f, data) : key
}

/** Sumit's "Franchise GST Registration Dossier" (Form GST REG-06 style summary of the mapping). */
function GstDossier({ data }: { data: Record<string, any> }) {
  const [open, setOpen] = useState(false)
  const row = (n: number, label: string, v: unknown, mono = false) => (
    <div>
      <p className="text-caption text-muted">
        {n}. {label}
      </p>
      <p className={`text-body font-medium text-ink ${mono ? 'font-mono' : ''}`}>{v ? String(v) : '—'}</p>
    </div>
  )
  return (
    <>
      <Button variant="brand-outline" size="sm" icon="fileText" onClick={() => setOpen(true)}>
        Dossier
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Franchise GST Registration Dossier: ${data.gstin || 'Unregistered'}`}
        size="lg"
        footer={
          <Button icon="x" variant="secondary" onClick={() => setOpen(false)}>
            Close Dossier
          </Button>
        }
      >
        <div className="rounded-lg border-2 border-ink p-5">
          <div className="border-b border-line pb-3 text-center">
            <p className="text-caption font-semibold uppercase tracking-wide text-muted">
              Government of India — Central Board of Indirect Taxes and Customs
            </p>
            <p className="mt-1 text-page font-bold text-ink">Form GST REG-06</p>
            <p className="text-xs text-brand-700">Registration Certificate under Goods and Services Tax Act</p>
          </div>
          <div className="grid grid-cols-1 gap-x-6 gap-y-3 py-4 sm:grid-cols-2">
            {row(1, 'Legal Name', data.legalBusinessName)}
            {row(2, 'Trade Name', data.tradeName)}
            {row(3, 'GSTIN', data.gstin, true)}
            {row(4, 'Permanent Account Number (PAN)', data.panNumber, true)}
            {row(5, 'State Jurisdiction', data.state ? `${data.state}${data.stateCode ? ` (Code: ${data.stateCode})` : ''}` : '')}
            {row(6, 'Constitution of Business', data.registrationType)}
            {row(7, 'Principal Place of Business Address', data.registeredAddress)}
            {row(8, 'HSN / SAC · Services', [data.hsnSac, data.serviceDescription].filter(Boolean).join(' · '))}
          </div>
          <div className="flex items-center justify-between border-t border-line pt-3 text-xs">
            <span className="text-muted">
              Effective Date: <b className="text-ink">{data.effectiveDate ? day(data.effectiveDate) : '—'}</b>
            </span>
            <Badge tone={data.verificationStatus === 'Verified' ? 'success' : 'warning'}>
              Status: {data.verificationStatus ?? 'Pending Verification'}
            </Badge>
          </div>
        </div>
      </Modal>
    </>
  )
}

/**
 * A/C change request e-mail. The current app only pretended to send it (a toast); here it opens the user's own mail
 * program with the summary filled in, so nothing is sent without them.
 */
function EmailButton({ kind, data, atmId }: { kind: string; data: Record<string, any>; atmId: string }) {
  const payout = kind === 'payout-accounts'
  const gst = kind === 'gst-mappings'
  const [open, setOpen] = useState(false)
  const [to, setTo] = useState('')
  const [cc, setCc] = useState('')
  const docs = (data.documentFileIds ?? []).length
  const subject = gst
    ? `GST mapping - ${data.franchiseeName || data.franchiseId || '(franchise)'}${data.gstin ? ` (${data.gstin})` : ''}`
    : payout
      ? `Payout account - ${atmId || '(ATM ID)'}${data.frName ? ` (${data.frName})` : ''}`
      : `Account change request - ${atmId || '(ATM ID)'}${data.franchiseeName ? ` (${data.franchiseeName})` : ''}`
  const lines = gst
    ? [
        `Franchise: ${data.franchiseeName || '—'} (${data.franchiseId || '—'})${data.siteId ? ` · Site ${data.siteId}` : ''}`,
        `Legal name: ${data.legalBusinessName || '—'}`,
        `GSTIN: ${data.gstin || '—'} · PAN ${data.panNumber || '—'} · State code ${data.stateCode || '—'}`,
        `Registration: ${data.registrationType || '—'} · ${data.filingFrequency || '—'} · GST ${data.gstRatePct ?? '—'}%`,
        data.recipient?.legalBusinessName
          ? `Invoice to: ${data.recipient.legalBusinessName}${data.recipient.gstin ? ` (${data.recipient.gstin})` : ''}`
          : '',
        data.accountNumber ? `GST credited to: ${data.bankName || '—'} ${data.accountNumber} · IFSC ${data.ifscCode || '—'}` : '',
        `Verification: ${data.verificationStatus || '—'}`,
      ].filter(Boolean)
    : payout
      ? [
          `ATM ID: ${atmId || '—'}`,
          data.frName ? `FR name: ${data.frName}` : '',
          `Beneficiary: ${data.accName || '—'} · ${data.bankName || '—'}`,
          `Account: ${data.accNo || '—'} · IFSC ${data.ifsc || '—'}${data.accountType ? ` · ${data.accountType}` : ''}`,
          `PAN: ${data.panName || '—'} · ${data.panNo || '—'}`,
          `Documents on the record: ${docs}`,
        ].filter(Boolean)
      : [
          `ATM ID: ${atmId || '—'}`,
          data.franchiseeName ? `Franchisee: ${data.franchiseeName}` : '',
          data.hasSettlementChange
            ? `Settlement bank: ${data.settlementExisting?.bankName || '—'} → ${data.settlementNew?.bankName || '—'}`
            : '',
          data.hasSettlementChange
            ? `New settlement account: ${data.settlementNew?.accountNumber || '—'} · IFSC ${data.settlementNew?.ifscCode || '—'}`
            : '',
          data.hasPayoutChange
            ? `New payout account: ${data.payoutNew?.bankName || '—'} ${data.payoutNew?.accountNumber || ''} · IFSC ${data.payoutNew?.ifscCode || '—'}`
            : '',
          `Supporting documents on the request: ${docs}`,
        ].filter(Boolean)
  const href = `mailto:${encodeURIComponent(to.trim())}?${new URLSearchParams({ ...(cc.trim() ? { cc: cc.trim() } : {}), subject, body: lines.join('\n') }).toString().replace(/\+/g, '%20')}`
  return (
    <>
      <Button variant="secondary" size="sm" icon="mail" onClick={() => setOpen(true)}>
        Email
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="lg"
        title={gst ? 'Email the GST mapping' : payout ? 'Email the payout account' : 'Email the change request'}
        description="Opens your mail program with this summary; attach the documents there. Nothing is sent from here."
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="brand-outline"
              icon="mail"
              disabled={!/^\S+@\S+\.\S+$/.test(to.trim())}
              onClick={() => ((window.location.href = href), setOpen(false))}
            >
              Open in mail
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="To" required htmlFor="em-to">
            <Input id="em-to" type="email" value={to} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTo(e.target.value)} />
          </Field>
          <Field label="CC" hint="Comma-separated" htmlFor="em-cc">
            <Input id="em-cc" value={cc} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCc(e.target.value)} />
          </Field>
          <div className="col-span-full rounded-lg border border-line bg-sunken px-3 py-2 text-xs text-ink-soft">
            <p className="mb-1 font-medium text-ink">{subject}</p>
            {lines.map((l) => (
              <p key={l}>{l}</p>
            ))}
          </div>
        </div>
      </Modal>
    </>
  )
}

/** Form GST REG-06 view of a GST mapping (the current app's certificate dossier). */
function Reg06Modal({ r, open, onClose }: { r: FinRec; open: boolean; onClose: () => void }) {
  const d = r.data
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={`GST registration: ${d.gstin ?? 'unregistered'}`}
      footer={
        <Button icon="x" variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="rounded-md border border-line p-4 text-body">
        <p className="text-center text-caption text-muted">Government of India — Central Board of Indirect Taxes and Customs</p>
        <p className="text-center text-title font-semibold text-ink">Form GST REG-06</p>
        <p className="mb-3 text-center text-xs text-muted">Registration certificate under the Goods and Services Tax Act</p>
        <DetailList
          items={[
            { label: '1. Legal name', value: d.legalBusinessName },
            { label: '2. Trade name', value: d.tradeName || '—' },
            { label: '3. GSTIN', value: d.gstin || '—' },
            { label: '4. PAN', value: d.panNumber },
            { label: '5. State jurisdiction', value: `${d.state ?? '—'}${d.stateCode ? ` (code ${d.stateCode})` : ''}` },
            { label: '6. Constitution of business', value: d.registrationType },
            { label: '7. Principal place of business', value: [d.registeredAddress, d.city, d.pincode].filter(Boolean).join(', ') || '—' },
            { label: 'Effective from', value: day(d.effectiveDate) },
            { label: 'Verification', value: d.verificationStatus },
          ]}
        />
        {d.certificateFileId ? (
          <p className="mt-3 flex items-center gap-2 text-xs text-muted">
            Uploaded certificate <FileChip id={d.certificateFileId} />
          </p>
        ) : null}
      </div>
    </Modal>
  )
}

function Viewer({ cfg, id, report }: { cfg: Register; id: string; report: boolean }) {
  const navigate = useNavigate()
  const toast = useToast()
  const allow = useCanIn('Finance')
  const [params, setParams] = useSearchParams()
  const base = `/finance/${cfg.key}`
  const one = useApi(() => get<FinRec>(`${base}/${encodeURIComponent(id)}`), [cfg.key, id])
  // /finance/gst/invoice/:id/edit → ?mode=edit opens the editor straight away (when the record and role allow it)
  const [mode, setMode] = useState<Mode>(() => (params.get('mode') === 'edit' && !report ? 'edit' : 'view'))
  const [reg06, setReg06] = useState(false)
  const hasEmp = cfg.sections.some((s) => s.fields.some((f) => f.type === 'employee'))
  const employees = useApi(() => (hasEmp ? loadEmployees() : Promise.resolve([])), [hasEmp])
  const [busy, setBusy] = useState<string | null>(null)
  const stageRights = useStageRights(cfg.key, allow)
  const [dialog, setDialog] = useState<null | 'reject' | 'delete' | 'refund' | 'dispute' | 'approve' | 'refund-reject'>(null)
  const [text, setText] = useState('')
  const [refund, setRefund] = useState<{ amount: number | null; date: string; utr: string }>({ amount: null, date: todayIso(), utr: '' })
  const tab = params.get('tab') || 'details'
  /** Back to the view; drops ?mode=edit so a refresh or Back does not reopen the editor. */
  const toView = () => {
    setMode('view')
    if (params.has('mode')) setParams((p) => (p.delete('mode'), p), { replace: true })
  }

  // ?mode=edit on a record that cannot be edited (locked, or no Edit right): show the view and drop the param
  const loaded = one.data
  // UAT 07.12.2026 §4: editable until the final (Admin) approval; only an approved record is locked
  const editBlocked = mode === 'edit' && !!loaded && !(loaded.status !== 'Approved' && allow('Edit'))
  useEffect(() => {
    if (editBlocked) toView()
  }, [editBlocked]) // eslint-disable-line react-hooks/exhaustive-deps

  if (one.error && !one.data) return <ErrorState message={one.error} onRetry={one.reload} />
  if (!one.data) return <Loading />
  const r = one.data
  const editable = r.status === 'Draft' || r.status === 'Rejected'
  const pendingEdit = r.status === 'Submitted' || r.status === 'Verified'
  if (editBlocked) return <Loading />
  if (mode !== 'view') return <Editor cfg={cfg} mode={mode} rec={r} onCancel={toView} onDone={(out) => (one.setData(out), toView())} />

  const maker = isMaker(r)
  const sr = stageRights(r)
  const me = getSession()?.userId
  const closeDialog = () => (setDialog(null), setText(''))
  const act = async (name: string, fn: () => Promise<FinRec | void>, done: string) => {
    setBusy(name)
    try {
      const out = await fn()
      toast.success(done)
      closeDialog()
      if (out) one.setData(out)
      else navigate(cfg.list)
    } catch (e) {
      toast.error('Could not complete this', errText(e))
    } finally {
      setBusy(null)
    }
  }
  const path = `${base}/${encodeURIComponent(r.recordId)}`
  const deletable = isDeletable(r)
  const isSd = cfg.key === 'security-deposits'
  const isMapping = cfg.key === 'gst-mappings'
  // GST mapping: a registered taxpayer can only be approved once the certificate is Verified (server beforeApprove)
  const notVerified = isMapping && r.data.registrationType !== 'Consumer / Unregistered' && r.data.verificationStatus !== 'Verified'
  const canReject = allow('Reject') || allow('Approve') // server: Finance Approve or Reject (engine canDecide)
  const print = () => {
    if (!printGstInvoice(r)) toast.error('The invoice window was blocked', 'Allow pop-ups for this site, then try again.')
  }
  const printBtn =
    cfg.key === 'gst-invoices' ? (
      <Button variant="brand-outline" size="sm" icon="printer" onClick={print}>
        View / print invoice
      </Button>
    ) : isMapping ? (
      <Button variant="brand-outline" size="sm" icon="fileText" onClick={() => setReg06(true)}>
        REG-06 certificate
      </Button>
    ) : null

  const actions = report ? (
    printBtn
  ) : (
    <>
      {printBtn}
      {/* WhatsApp UAT 17.12.2026: the ICICI SR e-mail of the client's sample (template ICICI_SR_MAIL) */}
      {cfg.key === 'icici-sr' ? <IciciSrMailButton recordId={r.recordId} canSend={allow('Edit')} /> : null}
      {deletable && allow('Delete') && allow('Edit') ? (
        <Button variant="danger-outline" size="sm" icon="trash" onClick={() => setDialog('delete')}>
          Delete draft
        </Button>
      ) : null}
      {(editable || pendingEdit) && allow('Edit') ? (
        <Button
          variant="edit-outline"
          size="sm"
          icon="edit"
          onClick={() => setMode('edit')}
          title={pendingEdit ? 'Correct it before the Admin approval; it goes back to the first check' : undefined}
        >
          Edit
        </Button>
      ) : null}
      {editable && allow('Create') ? (
        <Button
          size="sm"
          icon="send"
          loading={busy === 'submit'}
          onClick={() => act('submit', () => post<FinRec>(`${path}/submit`), `${r.recordId} sent for approval`)}
        >
          Submit for approval
        </Button>
      ) : null}
      {sr.can && canReject ? (
        <Button icon="x" variant="danger-outline" size="sm" onClick={() => setDialog('reject')}>
          Reject
        </Button>
      ) : null}
      {sr.can && (sr.stage === 'verify' || allow('Approve')) ? (
        <Button
          variant="success-outline"
          size="sm"
          icon="check"
          disabled={notVerified}
          title={notVerified ? 'The GST certificate is not verified yet' : undefined}
          onClick={() => setDialog('approve')}
        >
          {sr.stage === 'verify' ? 'Verify' : 'Approve'}
        </Button>
      ) : null}
      {isSd && r.data.refundRequest && allow('Approve') && (ownEntryOk() || r.data.refundRequest.by !== me) ? (
        <>
          <Button icon="x" variant="danger-outline" size="sm" onClick={() => (setText(''), setDialog('refund-reject'))}>
            Reject refund
          </Button>
          <Button
            variant="success-outline"
            size="sm"
            icon="check"
            loading={busy === 'refund-approve'}
            onClick={() => act('refund-approve', () => post<FinRec>(`${path}/refund/approve`, {}), `${r.recordId} refund approved`)}
          >
            Approve refund
          </Button>
        </>
      ) : null}
      {isSd && r.status === 'Approved' && r.data.sdStatus !== 'Disputed' && allow('Edit') ? (
        <Button variant="secondary" size="sm" icon="alertTriangle" onClick={() => setDialog('dispute')}>
          Dispute
        </Button>
      ) : null}
      {isSd && r.status === 'Approved' && r.data.sdStatus === 'Verified' && !r.data.refundRequest && allow('Edit') ? (
        <Button
          variant="secondary"
          size="sm"
          icon="wallet"
          onClick={() => (setRefund({ amount: null, date: todayIso(), utr: '' }), setText(''), setDialog('refund'))}
        >
          Refund
        </Button>
      ) : null}
      {r.status === 'Approved' && allow('Edit') ? (
        // 19.12.2026 (client): 'Edit' (was 'Correct'); an approved record still opens a correction version for approval
        <Button
          variant="edit-outline"
          size="sm"
          icon="edit"
          onClick={() => setMode('correct')}
          title="Opens a new version of the approved record; it goes for approval again"
        >
          Edit
        </Button>
      ) : null}
    </>
  )

  const ext = r.ext ?? {}
  return (
    <div data-crisp-page className={`flex flex-col pb-6 ${CRISP_SCOPE}`}>
      <PageHeader
        title={r.recordId}
        breadcrumbs={crumbs(cfg, report)}
        meta={
          <>
            <Badge tone={STATUS[r.status].tone} dot>
              {statusLabel(r.status, cfg.key)}
            </Badge>
            {r.version > 1 ? <Badge>Version {r.version}</Badge> : null}
            {Object.keys(r.overrides ?? {}).length ? (
              <Badge
                tone="warning"
                title={`Overridden: ${Object.keys(r.overrides ?? {})
                  .map((k) => fieldLabel(cfg, k, r.data))
                  .join(', ')}`}
              >
                Overridden values
              </Badge>
            ) : null}
          </>
        }
        actions={actions}
      />
      {cfg.summary ? <p className="-mt-1 mb-3 text-body text-muted">{cfg.summary(r)}</p> : null}

      <div className="mb-3 flex flex-col gap-2">
        {r.status === 'Rejected' && r.rejectReason ? (
          <Alert tone="error" title="Rejected">
            {r.rejectReason} Edit the record and submit it again.
          </Alert>
        ) : null}
        {r.status === 'Draft' && r.correctionReason ? (
          <Alert tone="info" title={`Correction of version ${r.version - 1}`}>
            {r.correctionReason}
          </Alert>
        ) : null}
        {r.status === 'Submitted' && notVerified && allow('Approve') && !report ? (
          <Alert tone="warning" title="Certificate not verified">
            Approval needs certificate verification “Verified”. Reject it with a note so the maker can verify the certificate and resubmit.
          </Alert>
        ) : null}
        {(r.status === 'Submitted' || r.status === 'Verified') && maker ? (
          <Alert tone="info" title="Waiting for another approver">
            You created, corrected or submitted this record, so someone else approves it (maker-checker).
          </Alert>
        ) : null}
        {r.status === 'Verified' && !report ? (
          <Alert tone="info" title="Verified by Finance — pending at Admin">
            {r.verifiedByName ?? 'Finance'} verified this{r.verifiedAt ? ` on ${fmtDateTime(r.verifiedAt)}` : ''}. An Admin gives the final
            approval{sr.reason === 'You verified it' ? ' (not you: you verified it)' : ''}.
          </Alert>
        ) : null}
        {isSd && r.data.refundRequest ? (
          <Alert tone="warning" title="Refund waiting for approval">
            {inr(r.data.refundRequest.amount)} · UTR {r.data.refundRequest.utr} · {r.data.refundRequest.reason} — requested by{' '}
            {r.data.refundRequest.byName}. A different approver must approve it.
          </Alert>
        ) : null}
        {ext.irnStatus || ext.siteSync || ext.settlementSync || ext.payoutSync ? (
          <Alert tone={ext.irnStatus === 'Cancelled' ? 'warning' : 'success'} title="On approval">
            {[
              ext.irnStatus
                ? `E-invoice: ${ext.irnStatus}${ext.irn ? ` · IRN ${ext.irn}` : ''}${ext.ackNo ? ` · Ack ${ext.ackNo}` : ''}`
                : '',
              ext.cancelledIrn ? `Cancelled IRN ${ext.cancelledIrn}` : '',
              ext.siteSync,
              ext.settlementSync,
              ext.payoutSync,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Alert>
        ) : null}
      </div>

      <Tabs
        chips
        param="tab"
        tabs={[
          { value: 'details', label: 'Details' },
          { value: 'history', label: 'History' },
        ]}
      />
      {tab === 'history' ? (
        <History key={`${r.version}:${r.status}:${r.updatedAt ?? ''}`} cfg={cfg} id={r.recordId} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex min-w-0 flex-col gap-4">
            {cfg.sections.map((s) => {
              const emp = r.data.empId ? employees.data?.find((e) => e.employeeId === r.data.empId) : undefined
              // designation is not stored on expense claims: shown from the employee record
              const rr = emp
                ? {
                    ...r,
                    data: {
                      ...r.data,
                      empName: r.data.empName ?? emp.name,
                      designation: r.data.designation ?? emp.designation,
                      department: r.data.department ?? emp.department,
                    },
                  }
                : r
              const items = s.fields
                .filter((f) => !f.showIf || f.showIf(r.data))
                .map((f) => {
                  const ov = f.computed ? r.overrides?.[f.key] : undefined
                  return {
                    label: labelOf(f, r.data),
                    value: ov ? (
                      <span className="block">
                        <span className="flex flex-wrap items-center gap-1.5">
                          {show(f, rr)}
                          <Badge tone="warning">Overridden</Badge>
                        </span>
                        <span className="mt-0.5 block text-caption text-muted">
                          Calculated {ov.computed == null ? '—' : inr(ov.computed)} · {ov.reason}
                          {ov.byName ? ` · ${ov.byName}` : ''}
                          {ov.at ? ` · ${fmtDateTime(ov.at)}` : ''}
                        </span>
                      </span>
                    ) : (
                      show(f, rr)
                    ),
                  }
                })
              // a section with nothing to show for this record (e.g. WLA bank fields on an ICICI mapping) is left out
              if (!items.length) return null
              return (
                <Card key={s.title}>
                  <CardHeader title={s.titleFor?.(r.data) ?? s.title} />
                  <DetailList items={items} />
                </Card>
              )
            })}
            {isSd && r.data.refund ? (
              <Card>
                <CardHeader title="Refund" />
                <DetailList
                  items={[
                    { label: 'Amount', value: inr(r.data.refund.amount) },
                    { label: 'Date', value: day(r.data.refund.date) },
                    { label: 'UTR', value: r.data.refund.utr },
                    { label: 'Reason', value: r.data.refund.reason },
                  ]}
                />
              </Card>
            ) : null}
          </div>
          <div className="flex flex-col gap-4">
            <Card>
              <CardHeader title="Record" tone="neutral" />
              <DetailList
                items={[
                  { label: 'Approval', value: <Badge tone={STATUS[r.status].tone}>{statusLabel(r.status, cfg.key)}</Badge> },
                  r.verifiedByName ? { label: 'Verified by (Finance)', value: r.verifiedByName } : null,
                  r.verifiedAt ? { label: 'Verified', value: fmtDateTime(r.verifiedAt) } : null,
                  isSd ? { label: 'Receipt no.', value: r.data.receiptNo } : null,
                  isSd ? { label: 'Deposit status', value: r.data.sdStatus } : null,
                  isSd && r.data.verifierRemarks ? { label: 'Verifier remarks', value: r.data.verifierRemarks } : null,
                  { label: 'Version', value: String(r.version) },
                  r.frId ? { label: 'Franchise ID', value: r.frId } : null,
                  { label: 'Created by', value: r.createdByName },
                  r.createdAt ? { label: 'Created', value: fmtDateTime(r.createdAt) } : null,
                  r.approvedByName ? { label: 'Approved by', value: r.approvedByName } : null,
                  r.approvedAt ? { label: 'Approved', value: fmtDateTime(r.approvedAt) } : null,
                  r.updatedAt ? { label: 'Last change', value: fmtDateTime(r.updatedAt) } : null,
                ]}
              />
            </Card>
          </div>
        </div>
      )}

      <ReasonDialog
        open={dialog === 'approve'}
        onClose={closeDialog}
        title={`${sr.stage === 'verify' ? 'Verify' : 'Approve'} ${r.recordId}`}
        description={
          sr.stage === 'verify'
            ? 'Finance verification: the record then goes to an Admin for the final approval.'
            : cfg.key === 'gst-invoices'
              ? 'Approval locks the invoice and generates the e-invoice (IRN).'
              : 'Approval locks the record; later changes go through a correction.'
        }
        confirmLabel={sr.stage === 'verify' ? 'Verify' : 'Approve'}
        label="Note"
        required={false}
        maxLength={500}
        busy={busy === 'approve'}
        onConfirm={(note) =>
          act(
            'approve',
            () => post<FinRec>(`${path}/${sr.stage === 'verify' ? 'verify' : 'approve'}`, note ? { note } : {}),
            sr.stage === 'verify' ? `${r.recordId} verified — sent to Admin` : `${r.recordId} approved`,
          )
        }
      />
      <ReasonDialog
        open={dialog === 'reject' || dialog === 'dispute' || dialog === 'refund-reject'}
        onClose={closeDialog}
        title={
          dialog === 'dispute'
            ? `Dispute ${r.recordId}`
            : dialog === 'refund-reject'
              ? `Reject the refund on ${r.recordId}`
              : `Reject ${r.recordId}`
        }
        description={
          dialog === 'dispute'
            ? 'The deposit is marked Disputed as a new version; the reason is kept.'
            : 'The maker sees this reason and can correct and resubmit.'
        }
        confirmLabel={dialog === 'dispute' ? 'Mark disputed' : 'Reject'}
        tone="danger"
        minLength={3}
        maxLength={dialog === 'dispute' ? 300 : 500}
        hint="At least 3 characters"
        busy={busy === dialog}
        onConfirm={(reason) =>
          dialog === 'dispute'
            ? act('dispute', () => post<FinRec>(`${path}/dispute`, { reason }), `${r.recordId} marked disputed`)
            : dialog === 'refund-reject'
              ? act('refund-reject', () => post<FinRec>(`${path}/refund/reject`, { reason }), `${r.recordId}: refund request rejected`)
              : act('reject', () => post<FinRec>(`${path}/reject`, { reason }), `${r.recordId} rejected`)
        }
      />
      <Modal
        size="lg"
        open={dialog === 'refund'}
        onClose={closeDialog}
        title={`Refund ${r.recordId}`}
        description={`Deposit ${inr(r.data.amount)}. The refund request goes to a second approver; once approved it is recorded as a new version and audited.`}
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={closeDialog}>
              Cancel
            </Button>
            <Button
              icon="wallet"
              loading={busy === 'refund'}
              disabled={!refund.amount || refund.amount > r.data.amount || !refund.utr.trim() || text.trim().length < 3}
              onClick={() =>
                act(
                  'refund',
                  () =>
                    post<FinRec>(`${path}/refund`, {
                      amount: refund.amount,
                      date: refund.date,
                      utr: refund.utr.trim(),
                      reason: text.trim(),
                    }),
                  `${r.recordId}: refund sent for approval`,
                )
              }
            >
              Request refund
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Amount" required hint={`Up to ${inr(r.data.amount)}`} htmlFor="rf-amt">
            <MoneyInput id="rf-amt" value={refund.amount} onChange={(p: number | null) => setRefund((x) => ({ ...x, amount: p }))} />
          </Field>
          <Field label="Refund date" required htmlFor="rf-date">
            <Input
              id="rf-date"
              type="date"
              value={refund.date}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRefund((x) => ({ ...x, date: e.target.value }))}
            />
          </Field>
          <Field label="UTR" required hint="8–22 letters or digits" htmlFor="rf-utr" className="sm:col-span-2">
            <Input
              id="rf-utr"
              value={refund.utr}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRefund((x) => ({ ...x, utr: e.target.value.toUpperCase() }))}
            />
          </Field>
          <Field label="Reason" required htmlFor="rf-why" className="sm:col-span-2">
            <Textarea
              id="rf-why"
              rows={2}
              maxLength={300}
              value={text}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value)}
            />
          </Field>
        </div>
      </Modal>
      {isMapping ? <Reg06Modal r={r} open={reg06} onClose={() => setReg06(false)} /> : null}
      <ConfirmDialog
        open={dialog === 'delete'}
        title={`Delete ${r.recordId}?`}
        description="Only drafts that were never submitted can be deleted. This cannot be undone."
        confirmLabel="Delete draft"
        busy={busy === 'delete'}
        onClose={closeDialog}
        onConfirm={() => act('delete', () => del(path).then(() => undefined), `${r.recordId} deleted`)}
      />
    </div>
  )
}

function History({ cfg, id }: { cfg: Register; id: string }) {
  const v = useApi(() => get<Versions>(`/finance/${cfg.key}/${encodeURIComponent(id)}/versions`), [cfg.key, id])
  if (v.error && !v.data) return <ErrorState message={v.error} onRetry={v.reload} />
  if (!v.data) return <Loading />
  // full-path labels ("New settlement account › Bank name") and readable values
  const defs = new Map(cfg.sections.flatMap((s) => s.fields.map((f) => [f.key, { f, section: s.title }] as const)))
  const labelFor = (k: string) => {
    const hit = defs.get(k)
    if (hit) return hit.f.key.includes('.') ? `${hit.section} › ${hit.f.label}` : hit.f.label
    return k.replace(/\./g, ' › ')
  }
  const fmt = (k: string, x: unknown): string => {
    if (x === undefined || x === null || x === '') return '—'
    const f = defs.get(k)?.f
    if ((f?.type === 'money' || f?.type === 'signedMoney') && typeof x === 'number') return inr(x)
    if (f?.type === 'date') return day(x)
    if (f?.type === 'month') return monthLabel(x)
    if (typeof x === 'boolean') return x ? 'Yes' : 'No'
    if (Array.isArray(x))
      return x.length
        ? x.map((i) => (typeof i === 'object' && i ? Object.values(i).filter(Boolean).join(' · ') : String(i))).join('; ')
        : 'none'
    if (typeof x === 'object')
      return Object.entries(x as Record<string, unknown>)
        .filter(([, v]) => v !== undefined && v !== '')
        .map(([kk, v]) => `${labelFor(`${k}.${kk}`).split(' › ').pop()}: ${String(v)}`)
        .join(', ')
    return String(x)
  }
  /** Flatten nested blocks to dotted paths so a change inside one shows as that field. */
  const flat = (o: Record<string, any> | undefined, pre = ''): Record<string, unknown> =>
    Object.entries(o ?? {}).reduce<Record<string, unknown>>((acc, [k, v]) => {
      const key = pre ? `${pre}.${k}` : k
      if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(acc, flat(v, key))
      else acc[key] = v
      return acc
    }, {})
  const chain = [
    ...v.data.versions.map((x) => ({ version: x.version, data: x.data })),
    { version: v.data.current.version, data: v.data.current.data },
  ]
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="flex flex-col overflow-hidden">
        <CardHeader title="Activity" description={`${v.data.trail.length} entries`} />
        <DataTable
          rows={[...v.data.trail].reverse()}
          rowKey={(t: { at: string; action: string }) => `${t.at}-${t.action}`}
          minWidth={480}
          empty={<EmptyState icon="history" title="No activity yet" />}
          columns={[
            { key: 'at', header: 'When', cell: (t: { at: string }) => <span className="whitespace-nowrap">{fmtDateTime(t.at)}</span> },
            {
              key: 'action',
              header: 'Action',
              cell: (t: { action: string; note?: string }) => (
                <span className="block">
                  <span className="block text-ink">{t.action}</span>
                  {t.note ? <span className="block text-caption text-muted">{t.note}</span> : null}
                </span>
              ),
            },
            { key: 'by', header: 'By', cell: (t: { byName?: string; by?: string }) => t.byName ?? t.by ?? '—' },
          ]}
        />
      </Card>
      <Card>
        <CardHeader title="Earlier versions" description={v.data.versions.length ? 'What changed in each correction' : undefined} />
        {v.data.versions.length ? (
          <div className="divide-y divide-line">
            {v.data.versions.map((old, i) => {
              const a = flat(old.data)
              const b = flat(chain[i + 1].data)
              const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
              return (
                <div key={old.version} className="px-4 py-3 text-body">
                  <p className="font-medium text-ink">
                    Version {old.version} · {old.status} · replaced {fmtDateTime(old.replacedAt)}
                  </p>
                  <p className="mb-1 text-xs text-muted">{old.reason}</p>
                  {keys.length ? (
                    <ul className="space-y-0.5 text-xs">
                      {keys.map((k) => (
                        <li key={k}>
                          <span className="text-muted">{labelFor(k)}:</span> {fmt(k, a[k])} → {fmt(k, b[k])}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted">No field changes</p>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <EmptyState
            icon="history"
            title="No earlier versions"
            description="Approved records keep their previous versions here when they are corrected, refunded or disputed."
          />
        )}
      </Card>
    </div>
  )
}
