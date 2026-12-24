// /apply/:token: the registration form for an applicant without a login. The link is made in the CRM (Franchise
// registrations › Send form to applicant) and opens one draft. Same form as the CRM, without the office-only parts.
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Check, LoaderCircle } from 'lucide-react'
import { ApiError, apiEnabled, get, setApplicantToken } from '@/lib/api'
import { emptyForm, imagesOf, type Application, type ApplicationForm } from '@/data/applications'
import { loadCategories } from '@/data/network'
import { ApplicationWizard } from '@/modules/franchise/ApplicationWizard'
import { Button } from '@/components/ui/Button'
import { Alert, AuthLayout, AuthTitle } from './auth/AuthLayout'

type Opened = { appId: string; type: Application['type']; applicantName: string; form: Partial<ApplicationForm> }
type State = { k: 'loading' } | { k: 'error'; title: string; text: string } | { k: 'form'; app: Application } | { k: 'sent'; appId: string }

const failure = (e: unknown): State => {
  const s = (title: string, text: string): State => ({ k: 'error', title, text })
  if (!(e instanceof ApiError) || e.status === 0) return s('Could not reach the server', 'Check your connection and try again.')
  if (e.code === 'FORM_SENT') return s('Form already sent', 'Your form was received. The person who sent you the link will contact you.')
  if (e.code === 'LINK_EXPIRED') return s('Link expired', 'Ask the person who sent it for a new link. What you entered is kept.')
  if (e.status === 429) return s('Too many requests', 'Please wait a few minutes and try again.')
  if (e.status >= 500) return s('Something went wrong', 'Please try again in a few minutes.')
  return s('Link not found', 'This link is not valid or was replaced by a newer one. Ask the person who sent it for a new link.')
}

export default function Apply() {
  const { token = '' } = useParams()
  const [state, setState] = useState<State>({ k: 'loading' })
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!apiEnabled || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) return setState(failure(new ApiError(404, 'NOT_FOUND', '')))
    let live = true
    setApplicantToken(token)
    setState({ k: 'loading' })
    Promise.all([get<Opened>(''), loadCategories()])
      .then(([a]) => {
        const form = { ...emptyForm(), ...a.form, images: imagesOf(a.form.images) } as ApplicationForm
        if (live)
          setState({ k: 'form', app: { id: a.appId, type: a.type, applicantName: a.applicantName, status: 'Draft', form } as Application })
      })
      .catch((e: unknown) => live && setState(failure(e)))
    return () => {
      live = false
      setApplicantToken('')
    }
  }, [token, tick])

  if (state.k === 'form')
    return (
      <ApplicationWizard app={state.app} onClose={() => undefined} onApplicantSent={() => setState({ k: 'sent', appId: state.app.id })} />
    )
  return (
    <AuthLayout panel="status">
      {state.k === 'loading' ? (
        <div className="flex flex-col items-center py-12 text-center" role="status">
          <LoaderCircle size={28} className="animate-spin text-brand-600" />
          <p className="mt-3 text-body font-medium text-muted">Opening your form…</p>
        </div>
      ) : state.k === 'error' ? (
        <div>
          <AuthTitle title="Registration form" sub="Dexter India network registration" />
          <Alert tone="error" title={state.title}>
            {state.text}
          </Alert>
          <div className="mt-6">
            <Button variant="secondary" onClick={() => setTick((n) => n + 1)}>
              Try again
            </Button>
          </div>
        </div>
      ) : (
        <div className="py-4 text-center">
          <span className="mx-auto grid h-[70px] w-[70px] place-items-center rounded-full bg-emerald-50 text-emerald-700">
            <Check size={28} strokeWidth={1.6} />
          </span>
          <h1 className="mt-5 text-stat font-black tracking-tight text-brand-800">Form sent</h1>
          <p className="mt-2 text-body text-muted">
            Your reference is {state.appId}. Your details are checked next, and you are contacted if anything is missing.
          </p>
        </div>
      )}
    </AuthLayout>
  )
}
