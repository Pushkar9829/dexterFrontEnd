// The current Reports hub's report list (Operations, Accounts, Daily reports, Compliance & legal, Projects).
// Used by the Reports catalogue and by the MIS & Reports section page (one small box per report).
/** Each opens the module's own register in report mode (?source=report keeps MIS & Reports active). */
export const REPORT_HUB: { group: string; items: [string, string, string][] }[] = [
  {
    group: 'Operations',
    items: [
      ['Monthly TXNs', '/reports/monthly-txns', 'Monthly transaction count and amount with date-wise details'],
      ['Cash loading register', '/operations/cash-loading-register?source=report', 'Daily cash loading and vault replenishment records'],
      // client UAT 15.12.2026: view-only (view + download)
      ['CBR database', '/reports/cbr-database', 'Every CBR entry per ATM, denomination-wise (2000 / 500 / 200 / 100) with totals'],
      ['EOD consolidated report', '/operations/eod?source=report', 'Consolidated end of day machine balance, physical cash and overage'],
      [
        'Monthly EOD (FFM & SF)',
        '/operations/monthly-eod?source=report',
        'Monthly EOD reconciliation for full funding and self funding sites',
      ],
      ['CRM EOD docket report', '/operations/crm-eod-request?source=report', 'CRM EOD request docket numbers and counter slips'],
      ['Charge-back dispute', '/operations/charge-back-dispute?source=report', 'Disputed transactions and charge-backs'],
      [
        'Dispute / failed TXNs',
        '/operations/failed-txns-dispute?source=report',
        'Customer failed transaction complaints and resolution report',
      ],
      ['Complaints queue', '/operations/complaints?source=report', 'Customer and site complaints queue report'],
      ['Apna App', '/projects/apna-app?source=report', 'Apna App sync, downloads and usage report'],
    ],
  },
  {
    group: 'Accounts',
    items: [
      ['Security deposit', '/finance/sd?source=report', 'Franchisee security deposit payments and receipts'],
      ['Cash loading funds (CLF)', '/finance/clf?source=report', 'CLF instalments and loading fund ledger'],
      // client 14.12.2026: view-only report pages (view + download, no editing)
      ['GST invoice data', '/finance/gst/invoice-report', 'GST invoices with tax breakup, vendor bank details, UTR and processed date'],
      ['Payout report', '/finance/payouts?source=report', 'Franchise settlement payout records'],
      ['Settlement account mapping', '/finance/account-mapping?source=report', 'WLA, Axis indent and ICICI nodal sweep mappings'],
      ['A/C change request', '/finance/change-request?source=report', 'Settlement and payout account change requests'],
      ['Account opening pipeline', '/finance/account-opening?source=report', 'Bank account opening status and KYC compliance'],
      ['WLA statement', '/operations/wla-statements/report', 'WLA monthly statements and bank reconciliation'],
      ['TDS letters & compliance', '/operations/tds-letters/report', 'Current TDS letters per ATM and month, and rectifications'],
    ],
  },
  {
    group: 'Daily reports',
    items: [
      ['Monthly CBR report', '/reports/monthly-cbr', 'ATM cash loading, denomination-wise balances and CBR records'],
      ['Cash replenishment (CBR)', '/operations/cbr-register?source=report', 'Physical cash replenishment and vault balances'],
      ['EOD summary', '/operations/cbr-register/eod-summary?source=report', 'End of day summary and cash positions'],
      ['CBR HAMP', '/operations/cbr-overview?source=report', 'HAMP compliance cash reports'],
      ['Additional cash loading fund', '/operations/alf-forecast?section=register&source=report', 'Overage deposits and auxiliary funds'],
    ],
  },
  {
    group: 'Compliance & legal',
    items: [['PVC status report', '/legal/pvc?source=report', 'Police verification certificates and security clearance']],
  },
  {
    group: 'Projects',
    items: [
      ['Site master / projects', '/projects/active?source=report', 'Active site rollouts, coordinates and readiness status'],
      ['Task report', '/communication-hub/team-tasks/my?source=report', 'Project deliverables, milestones and routine tasks'],
      ['Email tracker', '/communication-hub/email/inbox?source=report', 'Incoming and outgoing communications report'],
      ['Notifications broadcast', '/communication-hub/announcements?source=report', 'Regulatory, system and operations broadcast history'],
    ],
  },
]
