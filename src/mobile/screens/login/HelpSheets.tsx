// Sheets reachable before sign-in: password recovery and the support desk (same content as the v1 login).
import { useState } from 'react'
import { Check, Headphones, Mail, MessageSquare, Phone } from 'lucide-react'
import { MButton, MField, MInput, MPill, MSegment, MSheet, TONE, cx, type Tone } from '@/mobile/ui'

export function ForgotSheet({ open, initial, onClose }: { open: boolean; initial: string; onClose: () => void }) {
  const [target, setTarget] = useState(initial)
  const [channel, setChannel] = useState<'sms' | 'email'>('sms')
  const [sent, setSent] = useState(false)
  const close = () => {
    onClose()
    setSent(false)
  }
  return (
    <MSheet
      open={open}
      title={sent ? 'Check your messages' : 'Forgot your password?'}
      subtitle={sent ? undefined : 'We will send a one-time reset link to your registered email or mobile number.'}
      onClose={close}
      footer={
        sent ? (
          <MButton block onClick={close}>
            Back to sign in
          </MButton>
        ) : (
          <MButton block disabled={!target.trim()} onClick={() => setSent(true)}>
            Send reset link
          </MButton>
        )
      }
    >
      {sent ? (
        <div className="flex flex-col items-center py-4 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600">
            <Check size={28} strokeWidth={2.5} />
          </span>
          <p className="mt-3 text-[14px] text-slate-600">
            A reset link has been sent to <strong className="text-slate-900">{target}</strong> by {channel === 'sms' ? 'SMS' : 'email'}.
          </p>
        </div>
      ) : (
        <>
          <MField label="Registered Identifier" htmlFor="forgot-id">
            <MInput
              id="forgot-id"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="e.g. 98765 43210 or name@email.com"
              autoComplete="username"
            />
          </MField>
          <MField label="Send the link by">
            <MSegment
              value={channel}
              onChange={setChannel}
              options={[
                { value: 'sms', label: 'SMS' },
                { value: 'email', label: 'Email' },
              ]}
            />
          </MField>
        </>
      )}
    </MSheet>
  )
}

function ContactLink({
  href,
  icon: I,
  tone,
  title,
  text,
  tag,
  external,
}: {
  href: string
  icon: typeof Phone
  tone: Tone
  title: string
  text: string
  tag: string
  external?: boolean
}) {
  return (
    <a
      href={href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noreferrer' : undefined}
      className="flex min-h-[64px] items-center gap-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 active:bg-slate-50"
    >
      <span className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-xl', TONE[tone].soft)}>
        <I size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold text-slate-900">{title}</span>
        <span className="block truncate text-[13px] text-slate-500">{text}</span>
      </span>
      <MPill tone={tone} dot={false}>
        {tag}
      </MPill>
    </a>
  )
}

export function SupportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <MSheet
      open={open}
      title="Dexter support desk"
      subtitle="Calls answered Mon – Sat, 9:00 AM – 7:00 PM."
      onClose={onClose}
      footer={
        <MButton variant="secondary" block onClick={onClose}>
          Close
        </MButton>
      }
    >
      <div className="space-y-2.5">
        <ContactLink
          href="tel:18002084444"
          icon={Phone}
          tone="emerald"
          title="Franchise helpline"
          text="1800-208-4444 (toll free)"
          tag="9 AM – 7 PM"
        />
        <ContactLink
          href="https://wa.me/919876543210"
          external
          icon={MessageSquare}
          tone="teal"
          title="WhatsApp help desk"
          text="+91 98765 43210"
          tag="Instant"
        />
        <ContactLink
          href="mailto:support@dexterindia.com"
          icon={Mail}
          tone="brand"
          title="Operations desk"
          text="support@dexterindia.com"
          tag="4h reply"
        />
      </div>
      <p className="flex items-center gap-2 text-[13px] text-slate-500">
        <Headphones size={16} className="shrink-0" />
        After you sign in you can raise a ticket from the app.
      </p>
    </MSheet>
  )
}
