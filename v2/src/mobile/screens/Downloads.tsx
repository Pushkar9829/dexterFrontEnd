// Download Center. UAT 05.12.2026 (app p4): TDS letters and WLA statements are no longer here (they live in
// Accounts), and documents already shown in Legal are not repeated. Only site documents not available anywhere
// else are listed, plus shortcuts to where the rest are.
import { FileBarChart, FileText, FolderOpen } from 'lucide-react'
import { useMobileNav } from '../nav'
import { MList, MRow, MScreen, MSection } from '../ui'
import GeneralDocs from './downloads/GeneralDocs'

export default function Downloads() {
  const { go } = useMobileNav()
  return (
    <MScreen>
      <GeneralDocs />
      <MSection title="Other documents are in">
        <MList>
          <MRow icon={FileText} tone="sky" title="TDS letters" subtitle="Accounts → TDS letters" onClick={() => go('accounts', { view: 'tds' })} />
          <MRow icon={FileBarChart} tone="indigo" title="WLA statements" subtitle="Accounts → WLA statements (upload and download)" onClick={() => go('accounts', { view: 'wla' })} />
          <MRow icon={FolderOpen} tone="violet" title="Agreement, LOI, affidavit, KYC and other legal documents" subtitle="Legal" onClick={() => go('legal')} />
        </MList>
      </MSection>
    </MScreen>
  )
}
