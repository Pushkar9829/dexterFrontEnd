// User › Take a tour (`/user/tour`): the current app's 4-step walkthrough (previous / next / skip / finish),
// with the tips updated to how the v2 console works (sidebar links and menu search instead of tile hubs).
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge, Button, Card, PageHeader } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'

const STEPS = [
  {
    title: 'Workspace navigation and modules',
    subtitle: 'Everything in one sidebar',
    desc: 'The sidebar gives direct access to every Dexter area: Onboarding, Legal, Projects, Reports, Operations, Finance, Governance, Tasks and your account. It only lists the screens your role can open.',
    tip: 'Press / or Ctrl+K to search the menu and jump straight to a screen.',
  },
  {
    title: 'Reports and analytics',
    subtitle: 'Pre-configured financial and operational reports',
    desc: 'Search every standard report, pick a date range (today, 7 days, this month, financial year) and export to CSV with the data source shown on every report.',
    tip: 'Reports lists the module registers and data reports in one catalogue.',
  },
  {
    title: 'Tasks and operational workflows',
    subtitle: 'Daily routine, approvals and SLA management',
    desc: 'Keep track of daily ATM loading checks, pending franchisee KYC approvals, vendor payouts and open incidents before SLAs breach.',
    tip: 'My work shows what is waiting for you, with the SLA time left.',
  },
  {
    title: 'Governance and security compliance',
    subtitle: 'Regulatory checklists and audit trails',
    desc: 'Review tamper-evident audit logs, live sessions, security policies and White Label ATM compliance.',
    tip: 'Session timeouts and security rules are set centrally in the security policy.',
  },
]

export default function TourPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const [i, setI] = useState(0)
  const step = STEPS[i]
  const last = i === STEPS.length - 1
  const leave = (msg: string) => {
    toast.info(msg)
    navigate('/user/help-support')
  }
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <PageHeader
        title="Take a tour"
        breadcrumbs={[{ label: 'User', to: '/user' }, { label: 'Help and support', to: '/user/help-support' }, { label: 'Tour' }]}
      />
      <div className="flex gap-2" aria-hidden>
        {STEPS.map((_, n) => (
          <div key={n} className={`h-1.5 flex-1 rounded-full ${n <= i ? 'bg-brand-500' : 'bg-sunken'}`} />
        ))}
      </div>
      <Card className="p-6">
        <div className="flex items-center justify-between text-label text-muted">
          <Badge tone="info">
            Step {i + 1} of {STEPS.length}
          </Badge>
          <span>{Math.round(((i + 1) / STEPS.length) * 100)}% completed</span>
        </div>
        <h2 className="mt-4 text-page font-semibold tracking-tight text-ink">{step.title}</h2>
        <p className="mt-0.5 text-body font-medium text-brand-700">{step.subtitle}</p>
        <p className="mt-4 text-body leading-relaxed text-ink-soft">{step.desc}</p>
        <div className="mt-5 flex items-start gap-2 rounded-lg border border-line bg-sunken p-3 text-body text-ink-soft">
          <Icon name="sparkles" size={16} className="mt-0.5 shrink-0 text-warning-600" />
          <span>
            <b className="text-ink">Tip:</b> {step.tip}
          </span>
        </div>
        <div className="mt-6 flex items-center justify-between border-t border-line pt-4">
          <Button variant="secondary" icon="arrowLeft" disabled={i === 0} onClick={() => setI((n) => n - 1)}>
            Previous
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => leave('Tour skipped.')}>
              Skip tour
            </Button>
            <Button
              iconRight={last ? 'check' : 'arrowRight'}
              onClick={() => (last ? leave('Tour completed. Welcome to Dexter.') : setI((n) => n + 1))}
            >
              {last ? 'Finish tour' : 'Next step'}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
