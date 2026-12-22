// Download Center. UAT 05.12.2026 (app p4): TDS letters and WLA statements are no longer here (they live in
// Accounts), and documents already shown in Legal are not repeated. Only site documents not available anywhere
// else are listed, plus shortcuts to where the rest are.
// client 14.12.2026: Other legal documents are linked from the Download Center (opens Legal → Other documents).
import { FileBarChart, FileText, FolderOpen } from 'lucide-react'
import { useMobileNav } from '../nav'
import { useLegalData } from './legal/useLegalData'
import { MList, MRow, MScreen, MSection } from '../ui'
import GeneralDocs from './downloads/GeneralDocs'

export default function Downloads() {
  const { go } = useMobileNav()
  const legal = useLegalData()
  const others = legal.otherDocs.filter((d) => d.category !== 'Legal Notice').length
  return (
    <MScreen>
      <MSection title="Other legal documents">
        <MList>
          <MRow
            icon={FolderOpen}
            tone="violet"
            title="Other legal documents"
            subtitle={
              others ? `${others} on record · NOC, indemnity bond, rent agreement…` : 'NOC, indemnity bond, rent agreement, property deed…'
            }
            onClick={() => go('legal', { view: 'other' })}
          />
        </MList>
      </MSection>
      <GeneralDocs />
      <MSection title="Other documents are in">
        <MList>
          <MRow
            icon={FileText}
            tone="sky"
            title="TDS letters"
            subtitle="Accounts → TDS letters"
            onClick={() => go('accounts', { view: 'tds' })}
          />
          <MRow
            icon={FileBarChart}
            tone="indigo"
            title="WLA statements"
            subtitle="Accounts → WLA statements (upload and download)"
            onClick={() => go('accounts', { view: 'wla' })}
          />
          <MRow icon={FolderOpen} tone="violet" title="Agreement, LOI, affidavit and KYC" subtitle="Legal" onClick={() => go('legal')} />
        </MList>
      </MSection>
    </MScreen>
  )
}
