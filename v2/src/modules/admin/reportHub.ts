// The current Reports hub's report list (Operations, Accounts, Daily reports, Compliance & legal, Projects).
// Used by the Reports catalogue and by the MIS & Reports section page (one small box per report).
/** Each opens the module's own register in report mode (?source=report keeps MIS & Reports active). */
export const REPORT_HUB: { group: string; items: [string, string, string][] }[] = [
  {
    group: 'Operations',
    items: [
      ['Monthly TXNs', '/reports/monthly-txns', 'Monthly transaction count and amount with date-wise details'],
      ['Cash loading register', '/operations/cash-loading/register?source=report', 'Daily cash loading and vault replenishment records'],
      ['EOD consolidated report', '/operations/eod/overview?source=report', 'Consolidated end of day machine balance, physical cash and overage'],
      ['Monthly EOD (FFM & SF)', '/operations/eod/monthly?source=report', 'Monthly EOD reconciliation for full funding and self funding sites'],
      ['CRM EOD docket report', '/operations/eod/crm?source=report', 'CRM EOD request docket numbers and counter slips'],
      ['Charge-back dispute', '/operations/reconciliation/charge-back?source=report', 'Disputed transactions and charge-backs'],
      ['Dispute / failed TXNs', '/operations/reconciliation/failed-txns?source=report', 'Customer failed transaction complaints and resolution report'],
      ['Complaints queue', '/operations/complaints?source=report', 'Customer and site complaints queue report'],
      ['Apna App', '/franchise/apna-app?source=report', 'Apna App sync, downloads and usage report'],
    ],
  },
  {
    group: 'Accounts',
    items: [
      ['Security deposit', '/finance/sd?source=report', 'Franchisee security deposit payments and receipts'],
      ['Cash loading funds (CLF)', '/finance/clf?source=report', 'CLF instalments and loading fund ledger'],
      // client 14.12.2026: view-only report pages (view + download, no editing)
      ['GST invoice data', '/finance/gst/invoice-report', 'GST invoices with tax breakup, vendor bank details, UTR and processed date'],
      ['Payout report', '/finance/payout?source=report', 'Franchise settlement payout records'],
      ['Settlement account mapping', '/finance/settlement-bank/account-mapping?source=report', 'WLA, Axis indent and ICICI nodal sweep mappings'],
      ['A/C change request', '/finance/settlement-bank/ac-change-request?source=report', 'Settlement and payout account change requests'],
      ['Account opening pipeline', '/finance/settlement-bank/account-opening?source=report', 'Bank account opening status and KYC compliance'],
      ['WLA statement', '/operations/wla-statement/report', 'WLA monthly statements and bank reconciliation'],
      ['TDS letters & compliance', '/operations/tds/report', 'Current TDS letters per ATM and month, and rectifications'],
    ],
  },
  {
    group: 'Daily reports',
    items: [
      ['Monthly CBR report', '/reports/monthly-cbr', 'ATM cash loading, denomination-wise balances and CBR records'],
      ['Cash replenishment (CBR)', '/cbr/replenishment?source=report', 'Physical cash replenishment and vault balances'],
      ['EOD summary', '/cbr/eod-summary?source=report', 'End of day summary and cash positions'],
      ['CBR HAMP', '/cbr/consolidated?source=report', 'HAMP compliance cash reports'],
      ['Additional cash loading fund', '/finance/clf?source=report', 'Overage deposits and auxiliary funds'],
    ],
  },
  {
    group: 'Compliance & legal',
    items: [
      ['Legal LOI report', '/legal/loi?source=report', 'Letters of intent and agreement status'],
      ['Legal affidavit report', '/legal/affidavit?source=report', 'Sworn affidavits and notary verification records'],
      ['Legal agreement report', '/legal/agreement?source=report', 'Master franchise agreements and legal contracts'],
      ['FFM cheques', '/legal/fm-checks?source=report', 'Franchise fee management and post-dated cheques'],
      ['PVC status report', '/legal/pvc?source=report', 'Police verification certificates and security clearance'],
    ],
  },
  {
    group: 'Projects',
    items: [
      ['Site master / projects', '/projects/active?source=report', 'Active site rollouts, coordinates and readiness status'],
      ['Site installation', '/projects/installation?source=report', 'ATM installation, site preparation and deployment checklist'],
      ['Task report', '/tasks/my?source=report', 'Project deliverables, milestones and routine tasks'],
      ['Email tracker', '/email/inbox?source=report', 'Incoming and outgoing communications report'],
      ['Notifications broadcast', '/work-management/broadcast/all?source=report','Regulatory, system and operations broadcast history'],
    ],
  },
]
