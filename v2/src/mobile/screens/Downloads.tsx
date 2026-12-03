// Downloads: TDS letters, WLA statements (upload / replace / download) and documents shared with the franchise.
// Same data and calls as v1 (src/pages/mobile/screens/MobileDownloadsScreen.tsx).
import { useMobileNav, useView } from '../nav'
import { MScreen, MSegment } from '../ui'
import FranchiseBar from './downloads/FranchiseBar'
import GeneralDocs from './downloads/GeneralDocs'
import TdsList from './downloads/TdsList'
import { WlaForm, WlaList } from './downloads/Wla'

type Tab = 'tds' | 'wla' | 'docs'
type View = 'list' | 'wla-new'

export default function Downloads() {
  const { params, setParams } = useMobileNav()
  const { view, id, open, close } = useView<View>('list')
  const tab = (['tds', 'wla', 'docs'].includes(params.get('tab') ?? '') ? params.get('tab') : 'tds') as Tab

  if (view === 'wla-new') return <WlaForm key={id ?? 'new'} replacingId={id ?? undefined} onDone={close} />

  return (
    <MScreen>
      <MSegment<Tab>
        value={tab}
        onChange={(t) => setParams({ tab: t })}
        options={[
          { value: 'tds', label: 'TDS letters' },
          { value: 'wla', label: 'WLA statements' },
          { value: 'docs', label: 'Documents' },
        ]}
      />
      {tab !== 'docs' ? <FranchiseBar /> : null}
      {tab === 'tds' ? <TdsList /> : null}
      {tab === 'wla' ? <WlaList onUpload={(rid) => open('wla-new', rid)} /> : null}
      {tab === 'docs' ? <GeneralDocs /> : null}
    </MScreen>
  )
}
