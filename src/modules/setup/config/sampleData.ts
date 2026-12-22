// Sample data copied from the current app (pages/setup/SlaRules, EscalationHierarchy, OrgUnitList).
// Used only without a backend (local demo): the records are demo values, kept in the page while it is open. With the
// API the same values are the server's first-read seed (/setup-config).

export type SlaSeverity = 'Critical' | 'High' | 'Medium' | 'Low'
export type SlaCategory =
  | 'Operations & CBR'
  | 'ATM Maintenance (FLM/SLM)'
  | 'Reconciliation & Disputes'
  | 'KYC & Onboarding'
  | 'Settlement & Payout'
  | 'Complaint Resolution'

export interface SlaRule {
  id: string
  ruleCode: string
  ruleName: string
  category: SlaCategory
  severity: SlaSeverity
  /** Target resolution time in hours (the current app stored text such as "4 Hours"). */
  targetHours: number
  warningHours?: number
  escalationTier: string
  breachAction: string
  status: 'Active' | 'Inactive'
  description?: string
  lastUpdated?: string
  /** Workflow module whose new tasks are due after targetHours (server only). */
  module?: string
}

export const INITIAL_RULES: SlaRule[] = [
  {
    id: 'sla-1',
    ruleCode: 'SLA-CBR-001',
    ruleName: 'Daily CBR Vault Replenishment',
    category: 'Operations & CBR',
    severity: 'Critical',
    targetHours: 4,
    warningHours: 3,
    escalationTier: 'Level 1 → Level 2 (Zonal Ops)',
    breachAction: 'Auto-Docket + Alert to CRA Lead',
    status: 'Active',
    description: 'Mandatory physical cash loading and counter verification once terminal reaches 15% threshold balance.',
    lastUpdated: '2026-10-24',
  },
  {
    id: 'sla-2',
    ruleCode: 'SLA-FLM-002',
    ruleName: 'First Line Maintenance (Paper Jam/Sensor)',
    category: 'ATM Maintenance (FLM/SLM)',
    severity: 'High',
    targetHours: 2,
    warningHours: 1.5,
    escalationTier: 'Level 1 → Field Custodian',
    breachAction: 'SMS & App notification to Field Custodian',
    status: 'Active',
    description: 'Minor hardware incidents including receipt printer paper jam, card reader cleaner, and fascia camera alignment.',
    lastUpdated: '2026-10-20',
  },
  {
    id: 'sla-3',
    ruleCode: 'SLA-SLM-003',
    ruleName: 'Second Line Maintenance (Dispenser/Cassette)',
    category: 'ATM Maintenance (FLM/SLM)',
    severity: 'Critical',
    targetHours: 4,
    warningHours: 3,
    escalationTier: 'Level 2 → OEM / Vendor Engineer',
    breachAction: 'OEM Engineer Dispatch + Penalty ₹500/hr',
    status: 'Active',
    description:
      'Major terminal hardware malfunction including cash dispenser motor fault, note validator sensor failure or power supply breakdown.',
    lastUpdated: '2026-10-18',
  },
  {
    id: 'sla-4',
    ruleCode: 'SLA-DISP-004',
    ruleName: 'Customer Failed Cash Dispense Dispute',
    category: 'Reconciliation & Disputes',
    severity: 'High',
    targetHours: 24,
    warningHours: 18,
    escalationTier: 'Level 1 → Reconciliation Analyst',
    breachAction: 'Provisional Credit Trigger + Bank Escalation',
    status: 'Active',
    description: 'Customer account debited without cash disbursement; switch EJ log check, CBR verification and nodal claim resolution.',
    lastUpdated: '2026-10-22',
  },
  {
    id: 'sla-5',
    ruleCode: 'SLA-CHRG-005',
    ruleName: 'Chargeback & Dispute Arbitration',
    category: 'Reconciliation & Disputes',
    severity: 'Medium',
    targetHours: 48,
    warningHours: 36,
    escalationTier: 'Level 2 → Nodal Dispute Officer',
    breachAction: 'NPCI / Switch Portal Auto-Filing',
    status: 'Active',
    description: 'Interchange dispute arbitration with acquiring and issuing bank networks following RBI dispute settlement guidelines.',
    lastUpdated: '2026-10-15',
  },
  {
    id: 'sla-6',
    ruleCode: 'SLA-KYC-006',
    ruleName: 'Franchisee KYC Verification',
    category: 'KYC & Onboarding',
    severity: 'Medium',
    targetHours: 24,
    warningHours: 18,
    escalationTier: 'Level 1 → KYC Verification Team',
    breachAction: 'Alert to Regional Franchise Manager',
    status: 'Active',
    description:
      'Document scrutiny of PAN, Aadhaar, bank statements, GST certificate and municipal clearance for new franchise applicants.',
    lastUpdated: '2026-10-19',
  },
  {
    id: 'sla-7',
    ruleCode: 'SLA-SET-007',
    ruleName: 'Nodal Settlement Payout Cycle',
    category: 'Settlement & Payout',
    severity: 'High',
    targetHours: 12,
    warningHours: 9,
    escalationTier: 'Level 2 → Finance & Treasury Head',
    breachAction: 'Automated Treasury Transfer Notification',
    status: 'Active',
    description: 'Daily gross and net interchange settlement credit to franchisee designated settlement bank accounts.',
    lastUpdated: '2026-10-25',
  },
  {
    id: 'sla-8',
    ruleCode: 'SLA-AUD-008',
    ruleName: 'Quarterly Physical Vault Cash Audit',
    category: 'Operations & CBR',
    severity: 'Low',
    targetHours: 72,
    warningHours: 48,
    escalationTier: 'Level 3 → Internal Audit Controller',
    breachAction: 'Management Audit Flagging',
    status: 'Inactive',
    description: 'Comprehensive physical vault count verification vs central switch electronic journal logs.',
    lastUpdated: '2026-09-30',
  },
]

export type EscalationLevel = 'Level 1' | 'Level 2' | 'Level 3' | 'Level 4' | 'Level 5'

export interface EscalationNode {
  id: string
  level: EscalationLevel
  levelTitle: string
  category: string
  role: string
  contactName: string
  email: string
  phone: string
  triggerTime: string
  channels: string[]
  status: 'Active' | 'Under Review'
  backupContact?: string
  /** Workflow modules whose overdue-task escalation at this level also e-mails this contact (server only). */
  modules?: string[]
}

export const INITIAL_HIERARCHY: EscalationNode[] = [
  // Level 1: Field Support & First Response
  {
    id: 'esc-1',
    level: 'Level 1',
    levelTitle: 'First Response / Field Ops',
    category: 'Cash Exhaustion & CBR',
    role: 'CRA Field Custodian',
    contactName: 'Paras Dubey',
    email: 'paras.dubey@dexter.in',
    phone: '+91 98250 11200',
    triggerTime: 'Immediate upon ticket raise',
    channels: ['SMS', 'In-App', 'Email'],
    status: 'Active',
    backupContact: 'Rakesh Verma (+91 98250 11205)',
  },
  {
    id: 'esc-2',
    level: 'Level 1',
    levelTitle: 'First Response / Field Ops',
    category: 'Terminal Hardware (FLM/SLM)',
    role: 'Zonal Technical Engineer',
    contactName: 'Sunil Mehta',
    email: 'sunil.mehta@dexter.in',
    phone: '+91 98220 44102',
    triggerTime: 'Immediate (Within 15 mins)',
    channels: ['SMS', 'In-App'],
    status: 'Active',
    backupContact: 'Amit Sharma (+91 98220 44108)',
  },
  {
    id: 'esc-3',
    level: 'Level 1',
    levelTitle: 'First Response / Field Ops',
    category: 'Customer Dispute / Failed TXN',
    role: 'Helpdesk & Dispute Analyst',
    contactName: 'Meera Iyer',
    email: 'meera.iyer@dexter.in',
    phone: '+91 98401 22390',
    triggerTime: 'Immediate upon docket generation',
    channels: ['Email', 'In-App'],
    status: 'Active',
    backupContact: 'Kavita Joshi (+91 98401 22395)',
  },

  // Level 2: Zonal / Lead Operations
  {
    id: 'esc-4',
    level: 'Level 2',
    levelTitle: 'Zonal / Area Management',
    category: 'Cash Exhaustion & CBR',
    role: 'Zonal Operations Manager',
    contactName: 'Ranjeet Pal',
    email: 'ranjeet.pal@dexter.in',
    phone: '+91 98260 77114',
    triggerTime: 'Breached 2 Hours SLA',
    channels: ['SMS', 'Email', 'WhatsApp'],
    status: 'Active',
    backupContact: 'Pramod Kumar (+91 98260 77120)',
  },
  {
    id: 'esc-5',
    level: 'Level 2',
    levelTitle: 'Zonal / Area Management',
    category: 'Terminal Hardware (FLM/SLM)',
    role: 'OEM Vendor Account Manager',
    contactName: 'Vikramaditya Rao',
    email: 'vikram.rao@oem-service.com',
    phone: '+91 99100 88231',
    triggerTime: 'Breached 4 Hours SLM SLA',
    channels: ['Email', 'Phone Alert'],
    status: 'Active',
    backupContact: 'Sandeep Roy (+91 99100 88240)',
  },
  {
    id: 'esc-6',
    level: 'Level 2',
    levelTitle: 'Zonal / Area Management',
    category: 'Franchisee Settlement & Payout',
    role: 'Treasury & Nodal Sweep Lead',
    contactName: 'Deepak Saxena',
    email: 'deepak.saxena@dexter.in',
    phone: '+91 97110 55410',
    triggerTime: 'Breached 6 Hours settlement SLA',
    channels: ['Email', 'SMS'],
    status: 'Active',
    backupContact: 'Sanjay Varma (+91 97110 55420)',
  },

  // Level 3: Regional & Nodal Leadership
  {
    id: 'esc-7',
    level: 'Level 3',
    levelTitle: 'Regional & Nodal Leadership',
    category: 'Customer Dispute / Failed TXN',
    role: 'Chief Nodal Dispute Officer',
    contactName: 'Ananya Sen',
    email: 'ananya.sen@dexter.in',
    phone: '+91 98190 33451',
    triggerTime: 'Breached 24 Hours Dispute SLA',
    channels: ['Email', 'Formal Docket'],
    status: 'Active',
    backupContact: 'Harish Nair (+91 98190 33460)',
  },
  {
    id: 'esc-8',
    level: 'Level 3',
    levelTitle: 'Regional & Nodal Leadership',
    category: 'Cash Exhaustion & CBR',
    role: 'Head of ATM Cash Balancing',
    contactName: 'Col. Arvind Rathore',
    email: 'arvind.rathore@dexter.in',
    phone: '+91 98330 66201',
    triggerTime: 'Breached 6 Hours CBR SLA',
    channels: ['Email', 'Phone Direct', 'SMS'],
    status: 'Active',
    backupContact: 'Manoj Pillai (+91 98330 66210)',
  },

  // Level 4: Executive & Board Level
  {
    id: 'esc-9',
    level: 'Level 4',
    levelTitle: 'Executive / Regulatory Escalation',
    category: 'Critical Network & Security Breach',
    role: 'Vice President — Operations',
    contactName: 'Dr. Rajiv Kapoor',
    email: 'rajiv.kapoor@dexter.in',
    phone: '+91 98200 99881',
    triggerTime: 'Immediate on Critical/Security Breach',
    channels: ['Direct Call', 'Priority Email', 'SMS'],
    status: 'Active',
    backupContact: 'COO Office (+91 98200 99890)',
  },
]

export type OrgUnitType = 'Corporate Headquarters' | 'Zonal Office' | 'Regional Division' | 'Functional Department'

export interface OrgUnit {
  id: string
  code: string
  name: string
  type: OrgUnitType
  parentUnit: string
  headOfUnit: string
  location: string
  staffCount: number
  managedAtms: number
  status: 'Active' | 'Inactive'
  contactEmail?: string
  contactPhone?: string
}

export const INITIAL_UNITS: OrgUnit[] = [
  {
    id: 'org-1',
    code: 'ORG-HQ-001',
    name: 'Corporate Headquarters',
    type: 'Corporate Headquarters',
    parentUnit: 'Dexter India Ltd',
    headOfUnit: 'Dr. Rajiv Kapoor (Managing Director)',
    location: 'Mumbai (BKC)',
    staffCount: 52,
    managedAtms: 1250,
    status: 'Active',
    contactEmail: 'hq@dexter.in',
    contactPhone: '+91 22 6120 4000',
  },
  {
    id: 'org-2',
    code: 'ORG-WZ-002',
    name: 'West Zone Operations Hub',
    type: 'Zonal Office',
    parentUnit: 'Corporate Headquarters',
    headOfUnit: 'Ranjeet Pal (Zonal VP)',
    location: 'Ahmedabad (SG Highway)',
    staffCount: 38,
    managedAtms: 450,
    status: 'Active',
    contactEmail: 'west.zone@dexter.in',
    contactPhone: '+91 79 4410 8800',
  },
  {
    id: 'org-3',
    code: 'ORG-NZ-003',
    name: 'North Zone Operations Hub',
    type: 'Zonal Office',
    parentUnit: 'Corporate Headquarters',
    headOfUnit: 'Col. Arvind Rathore (Zonal VP)',
    location: 'New Delhi (Connaught Place)',
    staffCount: 34,
    managedAtms: 380,
    status: 'Active',
    contactEmail: 'north.zone@dexter.in',
    contactPhone: '+91 11 2341 9900',
  },
  {
    id: 'org-4',
    code: 'ORG-SZ-004',
    name: 'South Zone Operations Hub',
    type: 'Zonal Office',
    parentUnit: 'Corporate Headquarters',
    headOfUnit: 'Ananya Sen (Zonal Director)',
    location: 'Bengaluru (MG Road)',
    staffCount: 28,
    managedAtms: 290,
    status: 'Active',
    contactEmail: 'south.zone@dexter.in',
    contactPhone: '+91 80 4112 5500',
  },
  {
    id: 'org-5',
    code: 'ORG-CBR-005',
    name: 'CBR & Cash Logistics Division',
    type: 'Functional Department',
    parentUnit: 'West Zone Operations Hub',
    headOfUnit: 'Paras Dubey (Lead Ops)',
    location: 'Pune (Shivaji Nagar)',
    staffCount: 24,
    managedAtms: 320,
    status: 'Active',
    contactEmail: 'cbr.desk@dexter.in',
    contactPhone: '+91 20 2553 1100',
  },
  {
    id: 'org-6',
    code: 'ORG-FIN-006',
    name: 'Nodal Finance & Settlement Desk',
    type: 'Functional Department',
    parentUnit: 'Corporate Headquarters',
    headOfUnit: 'Deepak Saxena (Treasury Head)',
    location: 'Mumbai (BKC)',
    staffCount: 16,
    managedAtms: 1250,
    status: 'Active',
    contactEmail: 'settlement@dexter.in',
    contactPhone: '+91 22 6120 4015',
  },
  {
    id: 'org-7',
    code: 'ORG-DISP-007',
    name: 'Disputes & Customer Reconciliations',
    type: 'Functional Department',
    parentUnit: 'Corporate Headquarters',
    headOfUnit: 'Meera Iyer (Dispute Nodal Officer)',
    location: 'Mumbai (Andheri East)',
    staffCount: 14,
    managedAtms: 1250,
    status: 'Active',
    contactEmail: 'disputes@dexter.in',
    contactPhone: '+91 22 6120 4030',
  },
  {
    id: 'org-8',
    code: 'ORG-MHR-008',
    name: 'Maharashtra Regional Division',
    type: 'Regional Division',
    parentUnit: 'West Zone Operations Hub',
    headOfUnit: 'Rameshwar Kulkarni (Area Head)',
    location: 'Nagpur (Civil Lines)',
    staffCount: 18,
    managedAtms: 190,
    status: 'Active',
    contactEmail: 'mh.ops@dexter.in',
    contactPhone: '+91 712 256 7800',
  },
  {
    id: 'org-9',
    code: 'ORG-GJR-009',
    name: 'Gujarat Regional Division',
    type: 'Regional Division',
    parentUnit: 'West Zone Operations Hub',
    headOfUnit: 'Bhavin Patel (Regional Manager)',
    location: 'Surat (Ring Road)',
    staffCount: 15,
    managedAtms: 160,
    status: 'Active',
    contactEmail: 'gj.ops@dexter.in',
    contactPhone: '+91 261 245 9900',
  },
  {
    id: 'org-10',
    code: 'ORG-UPR-010',
    name: 'Uttar Pradesh Regional Division',
    type: 'Regional Division',
    parentUnit: 'North Zone Operations Hub',
    headOfUnit: 'Sunil Mehta (Regional Head)',
    location: 'Lucknow (Hazratganj)',
    staffCount: 19,
    managedAtms: 220,
    status: 'Active',
    contactEmail: 'up.ops@dexter.in',
    contactPhone: '+91 522 405 1200',
  },
]
