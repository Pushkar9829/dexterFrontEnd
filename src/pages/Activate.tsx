// /activate/:token: public landing page of a franchise network-registration activation link (Method A). The link is
// PORTAL_URL/activate/<token>, sent by the CRM by SMS / email. Rendered outside the signed-in shell with the sign-in
// screen's layout. Contract (backend src/modules/netreg, mounted before `authenticate`, rate-limited, token only):
//   GET  /netreg/activation/:token         → { regId, tier, companyName, used, expired, valid }   (404 unknown / revoked)
//   POST /netreg/activation/:token/redeem  → { regId, tier, companyName, requiredDocs, redeemed } (410 used / expired, 409 locked)
// Redeeming only marks the single-use link as opened; it sets no password, so this page asks for none.
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowRight, Building2, Check, LoaderCircle, ShieldCheck } from 'lucide-react'
import { ApiError, api, apiEnabled } from '@/lib/api'
import { Button } from '@/components/ui/Button'
import { Alert, AuthLayout, AuthTitle } from './auth/AuthLayout'

// Kept here: this public page must not load the franchise data store.
const TIER_LABEL: Record<string, string> = { 'Super Master': 'Super Master Franchise', Master: 'Master Franchise', Franchise: 'Franchise' }

type Peek = { regId: string; tier: string; companyName: string; used: boolean; expired: boolean; valid: boolean }
type Redeemed = { regId: string; tier: string; companyName: string; requiredDocs: string[]; redeemed: boolean }
type State = { k: 'loading' } | { k: 'error'; title: string; text: string } | { k: 'ready'; peek: Peek } | { k: 'done'; result: Redeemed }

const TOKEN_RX = /^[A-Za-z0-9_-]{20,64}$/
const enc = encodeURIComponent

/** Plain-language message for a failed call (the server's message when it gave one). */
function failure(e: unknown): { title: string; text: string } {
  if (e instanceof ApiError) {
    if (e.status === 404 || e.code === 'VALIDATION_ERROR')
      return {
        title: 'Activation link not found',
        text: 'This link is not valid or was replaced by a newer one. Ask your Dexter India contact to send a new link.',
      }
    if (e.code === 'ACTIVATION_USED')
      return {
        title: 'Link already used',
        text: 'This activation link was already opened. Each link works once. Ask your Dexter India contact if you need a new one.',
      }
    if (e.code === 'ACTIVATION_EXPIRED')
      return { title: 'Link expired', text: 'Activation links stay valid for 72 hours. Ask your Dexter India contact to send a new link.' }
    if (e.code === 'REGISTRATION_LOCKED')
      return {
        title: 'Registration already under review',
        text: 'This registration is no longer open for activation. Your Dexter India contact will update you.',
      }
    if (e.status === 429) return { title: 'Too many attempts', text: e.message || 'Please wait a few minutes and try again.' }
    if (e.status === 0) return { title: 'Could not reach the server', text: 'Check your connection and try again.' }
    return { title: 'Activation failed', text: e.message || 'Please try again.' }
  }
  return { title: 'Could not reach the server', text: 'Check your connection and try again.' }
}

/** Why a peeked link cannot be redeemed, or null when it can. */
function blocked(p: Peek): { title: string; text: string } | null {
  if (p.used) return failure(new ApiError(410, 'ACTIVATION_USED', ''))
  if (p.expired) return failure(new ApiError(410, 'ACTIVATION_EXPIRED', ''))
  if (!p.valid) return failure(new ApiError(409, 'REGISTRATION_LOCKED', ''))
  return null
}

export default function Activate() {
  const { token = '' } = useParams()
  const [state, setState] = useState<State>({ k: 'loading' })
  const [busy, setBusy] = useState(false)
  const [redeemErr, setRedeemErr] = useState<{ title: string; text: string } | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!apiEnabled)
      return setState({
        k: 'error',
        title: 'Activation needs the server',
        text: 'This demo runs without the Dexter India server, so activation links cannot be checked here.',
      })
    if (!TOKEN_RX.test(token)) return setState({ k: 'error', ...failure(new ApiError(404, 'NOT_FOUND', '')) })
    let live = true
    setState({ k: 'loading' })
    api<Peek>(`/netreg/activation/${enc(token)}`, { auth: false })
      .then((peek) => live && setState({ k: 'ready', peek }))
      .catch((e: unknown) => live && setState({ k: 'error', ...failure(e) }))
    return () => {
      live = false
    }
  }, [token, tick])

  // waits for the server: the success screen only when the link was really redeemed
  const redeem = async () => {
    if (busy || state.k !== 'ready') return
    setBusy(true)
    setRedeemErr(null)
    try {
      const result = await api<Redeemed>(`/netreg/activation/${enc(token)}/redeem`, { method: 'POST', body: {}, auth: false })
      setState({ k: 'done', result })
    } catch (e) {
      setRedeemErr(failure(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout panel="status">
      {state.k === 'loading' ? (
        <div className="flex flex-col items-center py-12 text-center" role="status" aria-live="polite">
          <LoaderCircle size={28} className="animate-spin text-[#0066FF]" />
          <p className="mt-3 text-body font-medium text-slate-500">Checking your activation link…</p>
        </div>
      ) : state.k === 'error' ? (
        <div>
          <AuthTitle title="Franchise activation" sub="Dexter India network registration" />
          <Alert tone="error" title={state.title}>
            {state.text}
          </Alert>
          <div className="mt-6 flex flex-wrap gap-2">
            {apiEnabled && TOKEN_RX.test(token) ? (
              <Button variant="secondary" onClick={() => setTick((n) => n + 1)}>
                Try again
              </Button>
            ) : null}
            <Link to="/login" className="inline-flex items-center gap-1 px-2 py-2 text-body font-semibold text-[#0066FF] hover:underline">
              Go to sign in <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      ) : state.k === 'ready' ? (
        <ReadyView peek={state.peek} busy={busy} error={redeemErr} onRedeem={() => void redeem()} />
      ) : (
        <div className="py-4 text-center">
          <span className="mx-auto grid h-[70px] w-[70px] place-items-center rounded-full bg-emerald-50 text-emerald-700">
            <Check size={28} strokeWidth={1.6} />
          </span>
          <h1 className="mt-5 text-stat font-black tracking-tight text-[#0B2A6B]">Activation complete</h1>
          <p className="mt-2 text-body text-slate-500">
            {state.result.companyName || 'Your registration'} ({TIER_LABEL[state.result.tier] ?? state.result.tier}) is activated. Reference{' '}
            {state.result.regId}.
          </p>
          {state.result.requiredDocs.length ? (
            <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left">
              <div className="text-body font-bold text-[#0B2A6B]">Next: KYC documents</div>
              <p className="mt-1 text-label text-slate-500">
                Share these documents with your Dexter India contact so they can verify them and send the registration for approval.
              </p>
              <ul className="mt-2 space-y-1">
                {state.result.requiredDocs.map((d) => (
                  <li key={d} className="flex items-center gap-2 text-body font-medium text-slate-700">
                    <ShieldCheck size={14} className="shrink-0 text-[#0066FF]" /> {d}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="mt-6 text-caption text-slate-400">This link has now been used and will not work again.</p>
        </div>
      )}
    </AuthLayout>
  )
}

function ReadyView({
  peek,
  busy,
  error,
  onRedeem,
}: {
  peek: Peek
  busy: boolean
  error: { title: string; text: string } | null
  onRedeem: () => void
}) {
  const stop = blocked(peek)
  return (
    <div>
      <AuthTitle title="Activate your franchise registration" sub="Confirm the registration below to activate it. The link works once." />
      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#0066FF]/10 text-[#0066FF]">
          <Building2 size={20} />
        </span>
        <div className="min-w-0">
          <div className="truncate text-title font-bold text-[#0B2A6B]">{peek.companyName || 'Franchise registration'}</div>
          <div className="text-label text-slate-500">
            {TIER_LABEL[peek.tier] ?? peek.tier} · Reference {peek.regId}
          </div>
        </div>
      </div>
      <div className="mt-4 space-y-3">
        {stop ? (
          <Alert tone="error" title={stop.title}>
            {stop.text}
          </Alert>
        ) : null}
        {error ? (
          <Alert tone="error" title={error.title}>
            {error.text}
          </Alert>
        ) : null}
      </div>
      {stop ? null : (
        <Button size="lg" block className="mt-6" disabled={busy} onClick={onRedeem}>
          {busy ? <LoaderCircle size={16} className="animate-spin" /> : null}
          {busy ? 'Activating…' : 'Activate registration'}
        </Button>
      )}
      <p className="mt-4 text-center text-label text-slate-400">
        Not expecting this? Ignore the link. It expires on its own.{' '}
        <Link to="/login" className="font-semibold text-[#0066FF] hover:underline">
          Staff sign in
        </Link>
      </p>
    </div>
  )
}
