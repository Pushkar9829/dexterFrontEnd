// Police Verification Certificate: latest record, validity, file on record, renewal upload, status per ATM.
import { useState } from 'react'
import { Eye, ShieldCheck, UploadCloud } from 'lucide-react'
import { addPvcRecord, updatePvcRecord } from '@/data/legalPvc'
import { useToast } from '~/ds/useToast'
import { MBanner, MButton, MCard, MConfirm, MFacts, MFilePick, MHero, MList, MPill, MRow, MScreen, MSection } from '../../ui'
import { DocCard, SiteTracks } from './DocView'
import { READ_ONLY_NOTE, type LegalData } from './useLegalData'

export default function PvcView({ data }: { data: LegalData }) {
  const toast = useToast()
  const rec = data.pvcRec
  const [file, setFile] = useState<File | null>(null)
  const [ask, setAsk] = useState(false)
  const originals = data.legalDocs.filter((d) => d.kind === 'PVC')
  const tone = !rec ? 'slate' : rec.status === 'Active' ? 'emerald' : 'amber'

  const send = () => {
    if (!file) return
    const site = data.sites.find((x) => x.siteId === rec?.siteId) ?? data.sites[0]
    setAsk(false)
    if (!site) return toast.error('No site is mapped to your franchise yet.')
    const sizeKb = Math.max(1, Math.round(file.size / 1024))
    if (rec) updatePvcRecord(rec.id, { fileName: file.name, fileSizeKb: sizeKb, status: 'Pending', remark: 'Renewal uploaded from the franchise app' })
    else
      addPvcRecord({ siteId: site.siteId, siteLoi: `LOI-${site.siteId.replace(/^SITE-/, '')}`, atmId: site.atmId, franchiseName: data.franchise?.name ?? data.frId, mobileNumber: data.user?.phone ?? '', model: site.machineType, email: data.user?.email ?? '', pvcDate: '', expiryDate: '', status: 'Pending', fileName: file.name, fileSizeKb: sizeKb, remark: 'Uploaded from the franchise app' })
    toast.success('PVC sent', `“${file.name}” went to the Legal team for verification.`)
    setFile(null)
  }

  return (
    <MScreen>
      <MHero tone={tone} icon={ShieldCheck} eyebrow="Police verification (PVC)" title={rec ? rec.status : 'No PVC on record'} subtitle={rec?.remark || (rec ? `ATM ${rec.atmId}` : 'Upload your police verification certificate.')} />

      {rec ? (
        <MCard className="space-y-4 p-4">
          <MFacts items={[{ label: 'Issue date', value: rec.pvcDate || '—' }, { label: 'Valid till', value: rec.expiryDate || '—' }, { label: 'ATM', value: rec.atmId }, { label: 'Site', value: rec.siteId }, { label: 'File on record', value: rec.fileName ? `${rec.fileName}${rec.fileSizeKb ? ` · ${rec.fileSizeKb} KB` : ''}` : '—' }]} />
          <MButton block variant="secondary" icon={Eye} onClick={() => (rec.fileName ? toast.info(rec.fileName, `${rec.fileSizeKb ?? 0} KB (demo: no file server)`) : toast.info('No PVC certificate on file yet.'))}>
            View certificate
          </MButton>
        </MCard>
      ) : null}

      <MSection title={rec ? 'Renew your PVC' : 'Upload your PVC'}>
        {data.isFranchisee ? (
          <MBanner tone="info" title="The Legal team records your PVC">
            {READ_ONLY_NOTE}
          </MBanner>
        ) : (
          <MCard className="space-y-3 p-4">
            <p className="text-[13px] text-slate-600">Upload the new annual police verification certificate. The Legal team checks it and updates the validity.</p>
            <MFilePick file={file} onPick={setFile} onClear={() => setFile(null)} accept="application/pdf,image/*" hint="PDF or photo of the certificate" label="Choose the PVC certificate" />
            <MButton block icon={UploadCloud} disabled={!file} onClick={() => setAsk(true)}>
              Send to Legal team
            </MButton>
          </MCard>
        )}
      </MSection>

      {data.pvcRecords.length > 1 ? (
        <MSection title="All PVC records">
          <MList>
            {data.pvcRecords.map((r) => (
              <MRow key={r.id} title={`${r.atmId} · ${r.id}`} subtitle={`${r.pvcDate || '—'} to ${r.expiryDate || '—'}`} right={<MPill>{r.status}</MPill>} />
            ))}
          </MList>
        </MSection>
      ) : null}

      {originals.length ? (
        <MSection title="PVC from the Legal team">
          <div className="space-y-3">
            {originals.map((d) => (
              <DocCard key={d.id} d={d} data={data} />
            ))}
          </div>
        </MSection>
      ) : null}

      <SiteTracks data={data} kind="PVC" />
      <MConfirm open={ask} title="Send this PVC?" text={`“${file?.name}” goes to the Legal team for verification.`} confirmLabel="Send" onConfirm={send} onClose={() => setAsk(false)} />
    </MScreen>
  )
}
