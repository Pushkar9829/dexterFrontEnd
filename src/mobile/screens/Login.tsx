// Sign-in: email/mobile + password, or a one-time code. Same paths as the v1 app:
// - API mode (VITE_API_URL): mobileApiLogin / mobileApiOtpStart, then any number of code challenges
//   (mfa → device → …) answered with mobileApiVerify / mobileApiResend.
// - Local demo mode: mobileSignIn / mobileOtpStart / mobileOtpVerify against the shared demo accounts.
// On success the session store changes, useMobileUser() returns the user and the shell swaps to the app.
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Headphones,
  KeyRound,
  Lock,
  MessageSquareText,
  RotateCcw,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react'
import { DEMO_PASSWORD } from '@/pages/auth/flow'
import { apiEnabled } from '@/lib/api'
import {
  mobileApiLogin,
  mobileApiOtpStart,
  mobileApiResend,
  mobileApiVerify,
  mobileOtpStart,
  mobileOtpVerify,
  mobileSignIn,
  type ApiLoginResult,
  type OtpPurpose,
} from '../data/mobileSession'
import { MBanner, MButton, MSegment } from '../ui'
import { OtpBoxes, OTP_LEN, emptyOtp } from './login/OtpBoxes'
import { ForgotSheet, SupportSheet } from './login/HelpSheets'

/** Demo franchisee login (Security accounts › USR-009). Same credentials as the web portal. */
const DEMO_IDENTITY = 'ranjeetpal@gmail.com'
const RESEND_AFTER = 30
/** v1 (Sumit) "Remember me": keeps only the email / mobile on this phone — never the password. */
const REMEMBER_KEY = 'dexter.mobile.rememberedId'
const remembered = () => {
  try {
    return localStorage.getItem(REMEMBER_KEY) ?? ''
  } catch {
    return ''
  }
}
const keepIdentifier = (on: boolean, id: string) => {
  try {
    if (on && id.trim()) localStorage.setItem(REMEMBER_KEY, id.trim())
    else localStorage.removeItem(REMEMBER_KEY)
  } catch {
    /* storage blocked: nothing to remember */
  }
}

type Mode = 'password' | 'otp'
type Challenge = { id: string; purpose: OtpPurpose }

const FIELD =
  'flex h-14 items-center gap-3 rounded-2xl border-2 border-slate-200 bg-white px-3.5 transition focus-within:border-[#1e3f95] focus-within:ring-4 focus-within:ring-[#1e3f95]/10'

export default function Login() {
  const [mode, setMode] = useState<Mode>('password')
  const [identifier, setIdentifier] = useState(() => remembered() || (apiEnabled ? '' : DEMO_IDENTITY))
  const [rememberMe, setRememberMe] = useState(true)
  const [password, setPassword] = useState(apiEnabled ? '' : DEMO_PASSWORD)
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Code step
  const [step, setStep] = useState<'form' | 'code'>('form')
  const [digits, setDigits] = useState(emptyOtp)
  const [codeTo, setCodeTo] = useState('')
  const [demoCode, setDemoCode] = useState('')
  const [codeError, setCodeError] = useState<string | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [wait, setWait] = useState(RESEND_AFTER)
  const [challenge, setChallenge] = useState<Challenge | null>(null)

  const [sheet, setSheet] = useState<'forgot' | 'support' | null>(null)

  // Resend countdown
  useEffect(() => {
    if (step !== 'code' || wait <= 0) return
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [step, wait])

  const openCode = (to: string, code: string, ch: Challenge | null) => {
    setChallenge(ch)
    setCodeTo(to)
    setDemoCode(code)
    setDigits(emptyOtp())
    setWait(RESEND_AFTER)
    setCodeError(null)
    setStep('code')
  }
  const openChallenge = (r: Extract<ApiLoginResult, { ok: 'otp' }>) =>
    openCode(r.purpose === 'device' ? `${r.to} (new device check)` : r.to, r.code ?? '', { id: r.challengeId, purpose: r.purpose })
  const onApi = (res: ApiLoginResult, setErr: (e: string) => void) => {
    if (res.ok === true) return // session written: the shell switches to the app
    if (res.ok === 'otp') openChallenge(res)
    else setErr(res.error)
  }

  const signInWithPassword = () => {
    setError(null)
    if (!identifier.trim()) return setError('Enter your email or mobile number.')
    if (!password) return setError('Enter your password.')
    keepIdentifier(rememberMe, identifier)
    setBusy(true)
    if (apiEnabled) {
      void mobileApiLogin(identifier, password).then((res) => {
        setBusy(false)
        onApi(res, setError)
      })
      return
    }
    setTimeout(() => {
      const res = mobileSignIn(identifier, password)
      setBusy(false)
      if (!res.ok) setError(res.error)
    }, 350)
  }

  const sendCode = () => {
    setError(null)
    setCodeError(null)
    if (!identifier.trim()) return setError('Enter your email or mobile number.')
    keepIdentifier(rememberMe, identifier)
    if (apiEnabled) {
      // OTP-only sign-in (POST /auth/otp-login/start → /verify → device / session / password-change steps → tokens)
      setBusy(true)
      void mobileApiOtpStart(identifier).then((res) => {
        setBusy(false)
        onApi(res, setError)
      })
      return
    }
    const res = mobileOtpStart(identifier)
    if (!res.ok) return setError(res.error)
    openCode(res.to, res.code, null)
  }

  const verify = (code = digits.join('')) => {
    if (code.length !== OTP_LEN) return setCodeError(`Enter all ${OTP_LEN} digits of the code.`)
    setVerifying(true)
    setCodeError(null)
    if (apiEnabled && challenge) {
      void mobileApiVerify(challenge.id, challenge.purpose, code).then((res) => {
        setVerifying(false)
        onApi(res, setCodeError)
      })
      return
    }
    setTimeout(() => {
      const res = mobileOtpVerify(identifier, code)
      setVerifying(false)
      if (!res.ok) setCodeError(res.error)
    }, 300)
  }

  const resend = () => {
    setCodeError(null)
    const restart = (code?: string) => {
      setDemoCode(code ?? '')
      setWait(RESEND_AFTER)
      setDigits(emptyOtp())
    }
    if (apiEnabled && challenge) {
      void mobileApiResend(challenge.id, challenge.purpose).then((res) => (res.ok ? restart(res.code) : setCodeError(res.error)))
      return
    }
    const res = mobileOtpStart(identifier)
    if (!res.ok) return setCodeError(res.error)
    restart(res.code)
  }

  // Verify by itself once the sixth digit is in.
  const setCode = (next: string[]) => {
    setDigits(next)
    setCodeError(null)
    const code = next.join('')
    if (code.length === OTP_LEN && !verifying) verify(code)
  }

  return (
    <div className="flex min-h-full flex-col bg-gradient-to-br from-[#101a33] via-[#142b6f] to-[#1e3f95]">
      {/* Brand header */}
      <header className="relative overflow-hidden px-6 pt-10 pb-12 text-white">
        <span aria-hidden className="absolute -top-16 -right-16 h-52 w-52 rounded-full bg-[#0066ff]/25 blur-2xl" />
        <span aria-hidden className="absolute top-24 -left-12 h-36 w-36 rounded-full bg-white/5" />
        <div className="relative flex flex-col items-center text-center">
          <span className="grid place-items-center rounded-3xl bg-white p-3 shadow-[0_12px_30px_rgba(0,0,0,0.25)]">
            <img src="/dexter-logo.png" alt="Dexter India" className="h-16 w-auto object-contain" />
          </span>
          <h1 className="mt-4 text-[20px] font-bold tracking-tight">Franchise partner app</h1>
          <p className="mt-1 text-[13px] text-white/75">Manage · Monitor · Grow together</p>
        </div>
      </header>

      {/* Card */}
      <main className="relative -mt-4 flex flex-1 flex-col rounded-t-[28px] bg-white px-5 pt-6 pb-[max(20px,env(safe-area-inset-bottom))] shadow-[0_-12px_32px_rgba(11,42,107,0.2)]">
        {step === 'form' ? (
          <form
            noValidate
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (mode === 'password') signInWithPassword()
              else sendCode()
            }}
          >
            <div>
              <h2 className="text-[22px] font-bold text-slate-900">Welcome back</h2>
              <p className="mt-0.5 text-[14px] text-slate-500">Sign in to your Dexter India account.</p>
            </div>

            <MSegment
              value={mode}
              onChange={(m) => {
                setMode(m)
                setError(null)
              }}
              options={[
                { value: 'password', label: 'Password' },
                { value: 'otp', label: 'One-time code' },
              ]}
            />

            <label className={FIELD}>
              <UserRound size={20} className="shrink-0 text-[#1e3f95]" />
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-semibold text-slate-500">Email or mobile number</span>
                <input
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="name@email.com or 98765 43210"
                  className="w-full bg-transparent text-[16px] font-semibold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400"
                />
              </span>
              {identifier ? (
                <button
                  type="button"
                  aria-label="Clear"
                  onClick={() => setIdentifier('')}
                  className="grid h-9 w-9 place-items-center rounded-full text-slate-400 active:bg-slate-100"
                >
                  <X size={17} />
                </button>
              ) : null}
            </label>

            {mode === 'password' ? (
              <>
                <label className={FIELD}>
                  <Lock size={20} className="shrink-0 text-[#1e3f95]" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-semibold text-slate-500">Password</span>
                    <input
                      type={showPw ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      placeholder="Your password"
                      className="w-full bg-transparent text-[16px] font-semibold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400"
                    />
                  </span>
                  <button
                    type="button"
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPw((v) => !v)}
                    className="grid h-9 w-9 place-items-center rounded-full text-slate-500 active:bg-slate-100"
                  >
                    {showPw ? <EyeOff size={19} /> : <Eye size={19} />}
                  </button>
                </label>
                <div className="-mt-1 flex items-center justify-between">
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 px-1 text-[14px] font-semibold text-slate-700 select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="h-5 w-5 accent-[#1e3f95]"
                    />
                    Remember me
                  </label>
                  <button
                    type="button"
                    onClick={() => setSheet('forgot')}
                    className="min-h-10 px-1 text-[14px] font-semibold text-[#1e3f95]"
                  >
                    Forgot password?
                  </button>
                </div>
              </>
            ) : (
              <p className="flex items-start gap-2 rounded-xl bg-[#eaf0fb] px-3 py-2.5 text-[13px] text-[#19347c]">
                <MessageSquareText size={17} className="mt-px shrink-0" />
                We will send a 6-digit code to the mobile number or email registered with this account.
              </p>
            )}

            {error ? <MBanner tone="error">{error}</MBanner> : null}

            <MButton
              type="submit"
              block
              loading={busy}
              icon={mode === 'password' ? undefined : KeyRound}
              className="h-14 rounded-2xl text-[16px]"
            >
              {busy ? (mode === 'password' ? 'Signing in…' : 'Sending code…') : mode === 'password' ? 'Sign in' : 'Send code'}
              {!busy && mode === 'password' ? <ArrowRight size={18} /> : null}
            </MButton>

            {!apiEnabled ? (
              <button
                type="button"
                onClick={() => {
                  setIdentifier(DEMO_IDENTITY)
                  setPassword(DEMO_PASSWORD)
                  setError(null)
                }}
                className="w-full rounded-xl border border-dashed border-slate-300 px-3 py-2.5 text-left text-[12px] text-slate-500 active:bg-slate-50"
              >
                <span className="font-semibold text-slate-700">Demo account:</span> {DEMO_IDENTITY} · {DEMO_PASSWORD}
                <span className="block text-[11px]">Tap to fill. In demo mode the code is shown on screen (no SMS).</span>
              </button>
            ) : null}
          </form>
        ) : (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => setStep('form')}
              className="-ml-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-[14px] font-semibold text-slate-600 active:bg-slate-100"
            >
              <ArrowLeft size={18} /> Back
            </button>
            <div>
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#eaf0fb] text-[#1e3f95]">
                <ShieldCheck size={24} />
              </span>
              <h2 className="mt-3 text-[22px] font-bold text-slate-900">
                {challenge?.purpose === 'device' ? 'Confirm this device' : 'Enter the code'}
              </h2>
              <p className="mt-1 text-[14px] text-slate-500">
                We sent a 6-digit code to <strong className="font-semibold break-words text-slate-800">{codeTo}</strong>
              </p>
            </div>

            <OtpBoxes
              key={`${challenge?.id ?? 'local'}-${challenge?.purpose ?? ''}`}
              value={digits}
              onChange={setCode}
              invalid={!!codeError}
              disabled={verifying}
            />

            {codeError ? <MBanner tone="error">{codeError}</MBanner> : null}

            <div className="flex items-center justify-between text-[14px]">
              {wait > 0 ? (
                <span className="text-slate-500">
                  Resend in <strong className="text-slate-800 tabular-nums">0:{String(wait).padStart(2, '0')}</strong>
                </span>
              ) : (
                <span className="text-slate-500">Didn’t get it?</span>
              )}
              <button
                type="button"
                disabled={wait > 0 || verifying}
                onClick={resend}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 font-semibold text-[#1e3f95] active:bg-slate-100 disabled:text-slate-300"
              >
                <RotateCcw size={16} /> Resend code
              </button>
            </div>

            <MButton block loading={verifying} onClick={() => verify()} className="h-14 rounded-2xl text-[16px]">
              {verifying ? 'Checking…' : 'Verify and continue'}
            </MButton>

            {demoCode ? (
              <button
                type="button"
                onClick={() => setCode(demoCode.split('').slice(0, OTP_LEN))}
                className="w-full rounded-xl border border-dashed border-slate-300 px-3 py-2.5 text-[13px] text-slate-500 active:bg-slate-50"
              >
                Fill demo code <strong className="text-slate-800 tabular-nums">{demoCode}</strong> · no SMS gateway in demo
              </button>
            ) : null}
          </div>
        )}

        <div className="mt-auto pt-8 text-center">
          <button
            type="button"
            onClick={() => setSheet('support')}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-[14px] text-slate-600 active:bg-slate-100"
          >
            <Headphones size={18} className="text-[#1e3f95]" />
            Need help? <span className="font-semibold text-[#1e3f95]">Contact support</span>
          </button>
        </div>
      </main>

      {sheet === 'forgot' ? <ForgotSheet open initial={identifier} onClose={() => setSheet(null)} /> : null}
      <SupportSheet open={sheet === 'support'} onClose={() => setSheet(null)} />
    </div>
  )
}
