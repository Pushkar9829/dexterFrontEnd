// client UAT 16.12.2026: "Save → View → Submit → Email → Database" — the read-only View step shown after a form is saved,
// before it is submitted into its maker-checker flow. Used by the Failed TXN dispute form and the Log complaint form.
import type { ReactNode } from 'react'
import { Alert, Badge, Button, Card, CardHeader } from '@/ds/ui'

export type ReviewItem = { label: string; value?: ReactNode }
export type ReviewSection = { title: string; icon?: string; items: ReviewItem[] }

const shown = (v: ReactNode) => (v === undefined || v === null || v === '' ? <span className="text-subtle">—</span> : v)

/** The four process steps, with the current one highlighted. */
export const REVIEW_STEPS = ['Save', 'View', 'Submit', 'Email', 'Database'] as const
export function ReviewSteps({ at }: { at: (typeof REVIEW_STEPS)[number] }) {
  const idx = REVIEW_STEPS.indexOf(at)
  return (
    <ol className="mb-3 flex flex-wrap items-center gap-1.5 text-label" aria-label="Process">
      {REVIEW_STEPS.map((s, i) => (
        <li key={s} className="flex items-center gap-1.5">
          <span
            className={`rounded-full px-2 py-0.5 font-semibold ${i < idx ? 'bg-success-50 text-success-700' : i === idx ? 'bg-brand-600 text-white' : 'bg-sunken text-muted'}`}
            aria-current={i === idx ? 'step' : undefined}
          >
            {i + 1}. {s}
          </span>
          {i < REVIEW_STEPS.length - 1 ? <span className="text-subtle">→</span> : null}
        </li>
      ))}
    </ol>
  )
}

/**
 * Read-only review of everything entered. `problems` (missing required fields) block Submit and send the user back to edit.
 * `email` describes when / to whom the email is triggered, with its current status.
 */
export function ReviewSummary({
  title,
  refId,
  sections,
  problems = [],
  email,
  busy = false,
  canSubmit = true,
  submitLabel = 'Submit',
  onBack,
  onSubmit,
}: {
  title: string
  refId?: string
  sections: ReviewSection[]
  problems?: string[]
  email?: { status: string; tone?: string; note: ReactNode }
  busy?: boolean
  canSubmit?: boolean
  submitLabel?: string
  onBack: () => void
  onSubmit: () => void
}) {
  return (
    <div>
      <ReviewSteps at="View" />
      <Alert tone="info" className="mb-3">
        <b>{title}</b>
        {refId ? (
          <>
            {' '}
            saved as draft <b className="tabular-nums">{refId}</b>.
          </>
        ) : null}{' '}
        Check the details below, then Submit — or go Back to edit.
      </Alert>
      {problems.length ? (
        <Alert tone="warning" className="mb-3">
          Complete these before submitting: {problems.join('; ')}
        </Alert>
      ) : null}
      {sections.map((s) => (
        <Card key={s.title} className="mb-4">
          <CardHeader title={s.title} icon={s.icon ?? 'file'} />
          <dl className="grid gap-x-4 gap-y-2 p-4 sm:grid-cols-2 lg:grid-cols-4">
            {s.items.map((it) => (
              <div key={it.label} className="min-w-0">
                <dt className="text-caption font-medium uppercase tracking-wide text-muted">{it.label}</dt>
                <dd className="break-words text-body text-ink">{shown(it.value)}</dd>
              </div>
            ))}
          </dl>
        </Card>
      ))}
      {email ? (
        <Card className="mb-4">
          <CardHeader
            title="Email"
            icon="mail"
            action={
              <Badge tone={email.tone ?? 'neutral'} dot>
                {email.status}
              </Badge>
            }
          />
          <p className="p-4 text-body text-ink-soft">{email.note}</p>
        </Card>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" icon="edit" disabled={busy} onClick={onBack}>
          Back to edit
        </Button>
        <Button icon="send" loading={busy} disabled={!canSubmit || busy || problems.length > 0} onClick={onSubmit}>
          {submitLabel}
        </Button>
      </div>
    </div>
  )
}
