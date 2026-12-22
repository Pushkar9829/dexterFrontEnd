// Privacy policy sections (text unchanged from the v1 app).
import { Building, HardDrive, Lock, ShieldCheck, UserCheck } from 'lucide-react'

export type PrivacyCategory = 'collect' | 'use' | 'storage' | 'sharing' | 'rights'
export type PrivacySection = {
  id: string
  title: string
  tag: string
  summary: string
  icon: typeof Lock
  category: PrivacyCategory
  points: { title: string; desc: string }[]
}

export const PRIVACY_CATEGORIES: { value: 'all' | PrivacyCategory; label: string }[] = [
  { value: 'all', label: 'All topics' },
  { value: 'collect', label: 'Data collected' },
  { value: 'use', label: 'Purpose & use' },
  { value: 'storage', label: 'Storage & encryption' },
  { value: 'sharing', label: 'Bank sharing' },
  { value: 'rights', label: 'Your rights' },
]

export const SECTIONS: PrivacySection[] = [
  {
    id: 'sec-1',
    title: 'Information We Collect from Franchise Partners',
    tag: 'Section 1.0',
    icon: UserCheck,
    category: 'collect',
    summary: 'Identity credentials, KYC documents, banking information, and GPS telemetry required for WLA operations.',
    points: [
      {
        title: 'Identity & Statutory KYC Documents',
        desc: 'Masked Aadhaar XML, Permanent Account Number (PAN), Police Verification Certificate (PVC), and biometric/photographic proof submitted during onboarding.',
      },
      {
        title: 'Financial & Settlement Accounts',
        desc: 'Bank account number, IFSC code, cancelled cheque, Cash Loading Fund (CLF) ledger details, and Goods & Services Tax Identification Number (GSTIN).',
      },
      {
        title: 'Geotagged Location & Hardware Telemetry',
        desc: 'GPS coordinates captured during site surveys, ATM installation audits, and daily Cash Balance & CBR loading submissions to verify physical custodian presence.',
      },
      {
        title: 'Surveillance & Counter Logs',
        desc: 'EOD counter receipts, CCTV operational health telemetry, and ATM cassette status captured for switch audit reconciliation.',
      },
    ],
  },
  {
    id: 'sec-2',
    title: 'Lawful Grounds & Purpose of Data Processing',
    tag: 'Section 2.0',
    icon: Lock,
    category: 'use',
    summary: 'Processing rationale anchored in RBI regulatory compliance, cash protection, and commission calculations.',
    points: [
      {
        title: 'RBI White Label ATM Regulatory Mandate',
        desc: 'Compliance with Reserve Bank of India Master Directions on ATM security, KYC verification of franchise custodians, and cash supply chain verification.',
      },
      {
        title: 'Fraud Detection & Cash Skimming Prevention',
        desc: 'Real-time validation of cash loading indents, dispenser counter verification, and CCTV health alerts to protect against physical or cyber theft.',
      },
      {
        title: 'Commission Payout & Tax Deductions',
        desc: 'Accurate computation of monthly interchange earnings, automated TDS filing under Section 194C/194J, and GST e-invoicing.',
      },
    ],
  },
  {
    id: 'sec-3',
    title: 'Data Storage, Sovereignty & Security Architecture',
    tag: 'Section 3.0',
    icon: HardDrive,
    category: 'storage',
    summary: 'Sovereign Indian data residency, military-grade AES-256 encryption, and zero third-party monetization.',
    points: [
      {
        title: '100% Indian Data Localization',
        desc: 'In strict compliance with RBI circular on Storage of Payment System Data, all partner records and transaction logs reside exclusively in tier-IV data centers within the Republic of India.',
      },
      {
        title: 'End-to-End Encryption',
        desc: 'Data in transit is secured using TLS 1.3 protocol. Sensitive financial identifiers and stored documents are encrypted at rest using AES-256 bit encryption keys.',
      },
      {
        title: 'Role-Based Access Control (RBAC)',
        desc: 'Strict least-privilege access: only verified Dexter India support personnel and assigned field engineers can view site-level telemetry under audit logging.',
      },
    ],
  },
  {
    id: 'sec-4',
    title: 'Data Sharing with Regulated Financial Entities',
    tag: 'Section 4.0',
    icon: Building,
    category: 'sharing',
    summary: 'Authorized data exchange with Sponsor Banks (Axis / ICICI Bank) and NPCI for switch clearing.',
    points: [
      {
        title: 'Sponsor Banks (Axis Bank & ICICI Bank)',
        desc: 'Indent requisitions, daily CBR loading confirmations, and Cash Loading Fund settlement balances are shared over dedicated secure banking APIs.',
      },
      {
        title: 'National Payments Corporation of India (NPCI)',
        desc: 'Transaction switch logs and dispute investigation files are processed through NPCI National Financial Switch (NFS) for dispute resolution.',
      },
      {
        title: 'Law Enforcement & Statutory Inquiries',
        desc: 'Records are disclosed to legal authorities strictly pursuant to valid judicial orders, formal police investigation requisitions, or PMLA audits.',
      },
      {
        title: 'No Commercial Sale of Data',
        desc: 'Dexter India does not sell, trade, rent, or lease any Franchise Partner personal or commercial data to advertising brokers or marketing agencies.',
      },
    ],
  },
  {
    id: 'sec-5',
    title: 'Your Rights under DPDP Act 2023 & Retention Policy',
    tag: 'Section 5.0',
    icon: ShieldCheck,
    category: 'rights',
    summary: 'Your statutory rights to access, rectify, and review your franchise record under Digital Personal Data Protection Act.',
    points: [
      {
        title: 'Right to Access & Information',
        desc: 'Franchise partners may request a summary of personal information processed by Dexter India via the My Profile portal or DPO desk.',
      },
      {
        title: 'Right to Correction & Updating',
        desc: 'You have the right to promptly update changes to contact details, settlement bank accounts, or authorized signatory documentation.',
      },
      {
        title: 'Statutory Retention Mandate',
        desc: 'Under the Prevention of Money Laundering Act (PMLA) and RBI directions, banking transaction logs and signed agreements must be retained for 10 (ten) calendar years.',
      },
    ],
  },
]
