// Franchise agreement clauses shown on the Terms screen (text unchanged from the v1 app).
export type TermCategory = 'franchise' | 'cash' | 'payout' | 'security' | 'termination'
export type TermClause = {
  id: string
  title: string
  section: string
  category: TermCategory
  summary: string
  details: string[]
  badge?: string
}

export const TERM_CATEGORIES: { value: 'all' | TermCategory; label: string }[] = [
  { value: 'all', label: 'All clauses' },
  { value: 'franchise', label: 'Franchise scope' },
  { value: 'cash', label: 'Cash & CBR' },
  { value: 'payout', label: 'Payout & SLA' },
  { value: 'security', label: 'Security & deposit' },
  { value: 'termination', label: 'Exit & dispute' },
]

export const CLAUSES: TermClause[] = [
  {
    id: 'clause-1',
    title: 'Franchise Scope & White Label ATM Authorization',
    section: 'Clause 1.0',
    category: 'franchise',
    badge: 'RBI / WLA Policy',
    summary: 'Rights, authorization, and territorial exclusivity granted to operate a White Label ATM under Dexter India network.',
    details: [
      '1.1 Dexter India grants the Franchise Partner a non-transferable, revocable license to operate a White Label ATM (WLA) kiosk at the approved site location.',
      '1.2 All operations must strictly adhere to the Reserve Bank of India (RBI) Guidelines for White Label ATMs (2019/2026 revisions) and NPCI National Financial Switch (NFS) operational standards.',
      '1.3 The Franchise Partner shall maintain exclusive operational rights within a 150-meter radius of the designated kiosk location for the duration of this agreement.',
      '1.4 Any proposed alteration, relocation, or structural modification to the approved ATM kiosk requires mandatory written approval from the Dexter India Operations Committee.',
    ],
  },
  {
    id: 'clause-2',
    title: 'Kiosk Infrastructure & Site Standards',
    section: 'Clause 2.0',
    category: 'franchise',
    badge: 'Site Compliance',
    summary: 'Electrical specifications, UPS runtime, CCTV surveillance retention, and branding requirements.',
    details: [
      '2.1 Uninterrupted Power Supply: The Franchise Partner shall ensure 24/7 commercial power with a minimum 4-hour dedicated online UPS backup capable of supporting the ATM machine, surveillance system, and router.',
      '2.2 Climate Control: Air conditioning must maintain ambient room temperature between 20°C and 24°C to prevent thermal stress on dispenser mechanisms and cash cassettes.',
      '2.3 24/7 CCTV Surveillance: High-definition IP camera coverage must be active 24/7, with recorded footage preserved on the local DVR and cloud mirror for a minimum retention period of 90 calendar days as mandated by RBI security standards.',
      '2.4 Signage & Dexter Branding: The kiosk must display official Dexter India signage, toll-free helpline numbers, and emergency contact details prominently at the entrance.',
    ],
  },
  {
    id: 'clause-3',
    title: 'Cash Loading, Indents & Daily CBR Reconciliations',
    section: 'Clause 3.0',
    category: 'cash',
    badge: 'Zero Discrepancy SLA',
    summary: 'Cash loading cycles, sponsor bank indents, CBR submission deadlines, and physical cash shortage liability.',
    details: [
      '3.1 Cash Indent & Dispatch: Indents are issued via Sponsor Banks (Axis Bank / ICICI Bank). Cash loading must be executed strictly by designated authorized custodians within stipulated cutoff hours.',
      '3.2 Daily EOD Submission: End-of-Day (EOD) counter readings, physical cash counts, and switch settlement slips must be submitted via the Dexter Mobile App daily prior to 11:30 PM IST.',
      '3.3 Prohibition of Commingling: Only verified bank-issued currency shall be loaded into the ATM cash cassettes. Commingling of non-cleared or unauthorized personal funds is strictly prohibited and constitutes an immediate material breach.',
      '3.4 Shortage Indemnity: In the event of physical cash shortages identified during audits or electronic switch reconciliation, the Franchise Partner accepts primary indemnity to settle discrepancies within 48 business hours.',
    ],
  },
  {
    id: 'clause-4',
    title: 'Commercial Payouts, Interchange & Service Level Agreement',
    section: 'Clause 4.0',
    category: 'payout',
    badge: 'Monthly Settlement',
    summary: 'Transaction interchange sharing, minimum 96.5% uptime SLA, tax deductions, and downtime penalties.',
    details: [
      '4.1 Transaction Fees: Dexter India shall credit monthly transaction fees on or before the 7th working day of the subsequent month. Financial transactions: ₹9.50 per valid cash withdrawal; Non-financial transactions: ₹2.50 per balance inquiry/mini-statement.',
      '4.2 Uptime SLA: The Franchise Partner is obligated to maintain a minimum of 96.5% monthly operational kiosk uptime.',
      '4.3 Downtime Penalties: Unscheduled downtime exceeding 48 cumulative hours in a billing cycle (excluding scheduled maintenance and bank switch outages) shall incur a penalty deduction of ₹500 per day from accrued commissions.',
      '4.4 Statutory Tax Withholding: Payouts are subject to Tax Deducted at Source (TDS) under Section 194C / 194J of the Income Tax Act, 1961, and applicable Goods and Services Tax (GST) provisions.',
    ],
  },
  {
    id: 'clause-5',
    title: 'Security Deposit & Cash Loading Fund (CLF)',
    section: 'Clause 5.0',
    category: 'security',
    badge: 'Refundable Guarantee',
    summary: 'Security deposit custody, lien conditions, CLF advance guidelines, and interest-free refund upon exit.',
    details: [
      '5.1 Refundable Security Deposit: A refundable deposit of ₹1,00,000 per ATM booth is maintained in an escrow account with Dexter India as a performance guarantee for hardware and operational integrity.',
      '5.2 Cash Loading Fund (CLF): CLF advances provided for liquidity management are subject to daily settlement reconciliation against ATM dispenses and cannot be diverted for collateral or third-party liabilities.',
      '5.3 Return of Security Deposit: Upon termination and completion of physical asset handover without damages, the full security deposit shall be released within 30 banking days.',
    ],
  },
  {
    id: 'clause-6',
    title: 'Agreement Term, Exit Procedure & Dispute Resolution',
    section: 'Clause 6.0',
    category: 'termination',
    badge: '3-Year Term',
    summary: 'Contract tenure, notice periods, de-installation protocols, arbitration and governing law in New Delhi.',
    details: [
      '6.1 Tenure & Renewal: This agreement is valid for a tenure of 3 (three) years from the effective date and may be renewed by mutual consent subject to operational audit clearance.',
      '6.2 Termination for Convenience: Either party may terminate this agreement by providing 90 (ninety) days prior written notice via registered email or speed post.',
      '6.3 Asset De-installation: Upon termination, Dexter India reserves the right to retrieve the ATM machine, UPS, battery bank, and SIM router. The Franchise Partner shall provide unobstructed physical site access.',
      '6.4 Governing Law & Arbitration: Any dispute arising out of this agreement shall be referred to sole arbitration in New Delhi under the Arbitration and Conciliation Act, 1996, and subject to Delhi High Court jurisdiction.',
    ],
  },
]
