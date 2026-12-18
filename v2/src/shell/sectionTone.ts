// 18.12.2026 (UI cleanup · Navy Pro): one colour per sidebar section, used by its sidebar tile and its boxes.
import type { NavGroup } from './nav'

const TONES: Record<string, string> = {
  Dashboard: '#0ea5e9',
  Overview: '#2563eb', // Communication Hub
  Franchise: '#c026d3', // Franchise Network
  'Sites & franchises': '#4f46e5', // Projects
  'Cash & ATM operations': '#f97316', // Operations
  Money: '#059669', // Finance & Accounts
  Legal: '#d97706', // Legal & Compliance
  Reports: '#7c3aed', // MIS & Reports
  People: '#0d9488', // HR Management
  'Access control': '#e11d48', // Identity & Access
  Settings: '#64748b', // System Configuration
  Privacy: '#db2777', // Data Privacy (DPDP)
}
const BY_TITLE: Record<string, string> = {
  'Communication Hub': TONES.Overview,
  'Franchise Network': TONES.Franchise,
  Projects: TONES['Sites & franchises'],
  Operations: TONES['Cash & ATM operations'],
  'Finance & Accounts': TONES.Money,
  'Legal & Compliance': TONES.Legal,
  'MIS & Reports': TONES.Reports,
  'HR Management': TONES.People,
  'Identity & Access': TONES['Access control'],
  'System Configuration': TONES.Settings,
  'Data Privacy (DPDP)': TONES.Privacy,
  Dashboard: TONES.Dashboard,
}
export const DEFAULT_TONE = '#2563eb'

/** A section's colour, by the section or by its sidebar title. */
export function toneOf(section?: Pick<NavGroup, 'title' | 'key'> | string | null): string {
  if (!section) return DEFAULT_TONE
  if (typeof section === 'string') return BY_TITLE[section] ?? DEFAULT_TONE
  return TONES[section.key ?? ''] ?? BY_TITLE[section.title] ?? DEFAULT_TONE
}
