// User › Help and support (`/user/help-support`, `/user/help-center`): the Help & Support hub and the Help
// Center on one page. Search and category stay in the URL. The guides are the current app's built-in list.
import { useMemo } from 'react'
import { Badge, Card, EmptyState, LinkButton, PageHeader, SearchInput } from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { Icon } from '@/ds/icons'
import { useDebouncedSearch, useUrlFilters } from '@/lib/listState'

type Guide = { id: string; title: string; category: string; readTime: string; snippet: string }
const GUIDES: Guide[] = [
  {
    id: 'ART-101',
    title: 'Daily CBR reconciliation and EOD submission guide',
    category: 'Operations',
    readTime: '5 min read',
    snippet: 'Step-by-step walkthrough for verifying switch balances, identifying variances, and submitting daily EOD CBR reports.',
  },
  {
    id: 'ART-102',
    title: 'Franchisee onboarding and KYC pack verification SLA',
    category: 'Onboarding',
    readTime: '4 min read',
    snippet: 'Understanding the 48-hour identity verification workflow for PAN, Aadhaar, and physical site verification checks.',
  },
  {
    id: 'ART-103',
    title: 'Security deposit (SD) top-ups and ledger adjustments',
    category: 'Finance',
    readTime: '3 min read',
    snippet: 'How to request, review, and approve security deposit adjustments, bank guarantees, and RTGS payment vouchers.',
  },
  {
    id: 'ART-104',
    title: 'RBI White Label ATM compliance requirements',
    category: 'Governance',
    readTime: '6 min read',
    snippet: 'Overview of quarterly capital adequacy, CCTV 90-day retention policies, and clean note compliance.',
  },
  {
    id: 'ART-105',
    title: 'Configuring escalation hierarchies and SLA triggers',
    category: 'Setup',
    readTime: '4 min read',
    snippet: 'Guide to defining business units, tier escalation matrices, and automated timeout notification rules.',
  },
]
const CATEGORIES = ['All', 'Operations', 'Onboarding', 'Finance', 'Governance', 'Setup']

export default function HelpPage() {
  const { values, update } = useUrlFilters(['q', 'cat'] as const)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const cat = CATEGORIES.includes(values.cat) ? values.cat : 'All'
  const shown = useMemo(() => {
    const q = values.q.toLowerCase()
    return GUIDES.filter(
      (a) => (!q || a.title.toLowerCase().includes(q) || a.snippet.toLowerCase().includes(q)) && (cat === 'All' || a.category === cat),
    )
  }, [values.q, cat])

  return (
    <div className="space-y-3">
      <PageHeader
        title="Help and support"
        breadcrumbs={[{ label: 'User', to: '/user' }, { label: 'Help and support' }]}
        actions={
          <>
            <LinkButton to="/user/tour" variant="ghost" size="sm" icon="sparkles">
              Take a tour
            </LinkButton>
            <LinkButton to="/user/tickets" size="sm" icon="ticket">
              Tickets
            </LinkButton>
          </>
        }
      />
      <Card className="p-4">
        <p className="text-title font-semibold text-ink">How can we help?</p>
        <p className="mb-3 text-body text-muted">Search operating procedures, compliance guides and franchise workflows.</p>
        <SearchInput
          className="max-w-lg"
          value={search.draft}
          onChange={search.onChange}
          placeholder="Search guides, SOPs, error codes…"
          aria-label="Search guides"
        />
      </Card>
      <Tabs
        inline
        value={cat}
        onChange={(v: string) => update({ cat: v === 'All' ? '' : v }, { replace: true })}
        tabs={CATEGORIES.map((c) => ({ value: c, label: c }))}
      />
      {shown.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {shown.map((a) => (
            <Card key={a.id} className="p-4">
              <div className="flex items-center justify-between text-caption text-muted">
                <Badge tone="info">{a.category}</Badge>
                <span>{a.readTime}</span>
              </div>
              <h3 className="mt-2 text-body font-semibold text-ink">{a.title}</h3>
              <p className="mt-1 text-body leading-relaxed text-ink-soft">{a.snippet}</p>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState icon="search" title="No matching guides" description="Try another word or category." />
        </Card>
      )}
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600">
            <Icon name="message" size={18} />
          </span>
          <div>
            <p className="text-body font-semibold text-ink">Still need help?</p>
            <p className="text-label text-muted">Raise a ticket with the operations help desk.</p>
          </div>
        </div>
        <LinkButton to="/user/tickets?new=1" variant="secondary" icon="ticket">
          Submit a ticket
        </LinkButton>
      </Card>
    </div>
  )
}
