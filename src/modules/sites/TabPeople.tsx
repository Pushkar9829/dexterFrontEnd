// Site record › Engineer and manager: current assignment + history for both (two tabs in the current Site Profile).
import { useMemo, useState } from 'react'
import { CURRENT_ACTOR, ENGINEERS, MANAGERS, nowIso, type Site, type StepStatus } from '@/data/network'
import { Button, DataTable, Field, Modal, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { Status, Val, dDate, todayIso } from './lib'
import { saveSite } from './actions'
import { installForSite, useSiteInstallations } from '@/data/siteInstallation'
import { Panel } from '@/ds/Panel'
import { Facts } from '@/ds/Facts'

function stepTo(s: Site, key: string, status: StepStatus): Site['steps'] {
  const cur = s.steps[key]
  if (!cur || cur.status === status) return s.steps
  const now = nowIso()
  return { ...s.steps, [key]: { ...cur, status, since: now, updatedAt: now, remark: undefined } }
}

export function PeopleTab({ site, edit }: { site: Site; edit: boolean }) {
  return (
    <div className="space-y-4">
      <PersonPanel kind="engineer" site={site} edit={edit} />
      <PersonPanel kind="manager" site={site} edit={edit} />
    </div>
  )
}

type EngHist = Site['engineerHistory'][number]
type MgrHist = Site['managerHistory'][number]

function PersonPanel({ site, edit, kind }: { site: Site; edit: boolean; kind: 'engineer' | 'manager' }) {
  const toast = useToast()
  const isEng = kind === 'engineer'
  const pool = isEng ? ENGINEERS : MANAGERS
  const cur = isEng ? site.engineer : site.manager
  const curId = isEng ? site.engineer?.engineerId : site.manager?.managerId
  const [pick, setPick] = useState<{ id: string; type: string; error: string } | null>(null)
  // Engineers entered at installation Stage 7 are the site's engineers once the installation is approved (site flow counts them).
  const inst = installForSite(useSiteInstallations(), site.siteId)
  const instEng =
    isEng && inst
      ? (
          [
            ['ATM engineer', inst.engineers?.atmEngineerName, inst.engineers?.atmEngineerNumber],
            ['UPS engineer', inst.engineers?.upsEngineerName, inst.engineers?.upsEngineerNumber],
            ['Network engineer', inst.engineers?.networkEngineerName, inst.engineers?.networkEngineerNumber],
          ] as const
        ).filter(([, n]) => n?.trim())
      : []
  const types = useMemo(() => [...new Set(ENGINEERS.map((e) => e.type ?? ''))].filter(Boolean), [])
  const options = pool.filter((p) => p.id !== curId && (!isEng || !pick?.type || p.type === pick.type))
  const title = isEng ? 'Engineer' : 'Manager / RM'
  const noun = isEng ? 'engineer' : 'manager'
  const [busy, setBusy] = useState(false)

  const save = async () => {
    if (!pick || busy) return
    const person = pool.find((p) => p.id === pick.id)
    if (!person) return setPick({ ...pick, error: `Choose the ${noun}.` })
    const today = todayIso()
    setBusy(true)
    const res = isEng
      ? await saveSite(
          site.siteId,
          (s) => ({
            engineer: {
              engineerId: person.id,
              name: person.name,
              mobile: person.mobile,
              type: person.type ?? 'ATM',
              assignedOn: today,
              assignedBy: CURRENT_ACTOR,
            },
            engineerHistory: s.engineer ? [{ ...s.engineer, removedOn: today }, ...s.engineerHistory] : s.engineerHistory,
            steps: s.steps.engineerMapping?.status === 'On Hold' ? s.steps : stepTo(s, 'engineerMapping', 'Completed'),
          }),
          { action: site.engineer ? 'Engineer changed' : 'Engineer assigned', before: site.engineer?.name, after: person.name },
        )
      : await saveSite(
          site.siteId,
          (s) => ({
            manager: {
              managerId: person.id,
              name: person.name,
              empCode: person.empCode ?? '',
              mobile: person.mobile,
              email: person.email,
              department: person.department ?? '',
              reportingManager: person.reportingManager ?? '',
              mappedOn: today,
            },
            managerHistory: s.manager ? [{ ...s.manager, removedOn: today }, ...s.managerHistory] : s.managerHistory,
          }),
          { action: site.manager ? 'Manager / RM changed' : 'Manager / RM mapped', before: site.manager?.name, after: person.name },
        )
    setBusy(false)
    if (!res.ok) return setPick((x) => (x ? { ...x, error: res.error } : x))
    setPick(null)
    toast.success(`${title} updated`, 'The previous assignment is kept in history.')
  }

  return (
    <>
      <Panel
        flush
        title={isEng ? 'Engineer' : 'Manager / RM'}
        icon={isEng ? 'wrench' : 'user'}
        action={
          edit ? (
            <Button
              size="sm"
              variant={cur ? 'edit-outline' : 'primary'}
              icon={cur ? 'edit' : 'userPlus'}
              onClick={() => setPick({ id: '', type: '', error: '' })}
            >
              {cur ? `Change ${noun}` : `Assign ${noun}`}
            </Button>
          ) : null
        }
      >
        {!cur && instEng.length ? (
          <div>
            <p className="px-4 pt-3 text-label text-muted">
              From installation {inst!.id}
              {inst!.status === 'Approved' ? '' : ' (awaiting approval)'} · Stage 7 engineer contacts
            </p>
            <Facts items={instEng.map(([label, name, mob]) => ({ label, value: <Val v={mob ? `${name} · ${mob}` : name} /> }))} />
          </div>
        ) : !cur ? (
          <p className="px-4 py-3 text-body text-muted">No {isEng ? 'engineer' : 'manager / RM'} mapped to this site yet.</p>
        ) : isEng ? (
          <Facts
            items={[
              { label: 'Engineer', value: <Val v={site.engineer?.name} /> },
              { label: 'Engineer ID', value: <Val v={site.engineer?.engineerId} /> },
              { label: 'Type', value: <Val v={site.engineer?.type} /> },
              { label: 'Mobile', value: <Val v={site.engineer?.mobile} /> },
              { label: 'Assigned on', value: <Val v={dDate(site.engineer?.assignedOn)} /> },
              { label: 'Assigned by', value: <Val v={site.engineer?.assignedBy} /> },
              { label: 'Engineer mapping step', value: <Status s={site.steps.engineerMapping?.status} /> },
            ]}
          />
        ) : (
          <Facts
            items={[
              { label: 'Manager / RM', value: <Val v={site.manager?.name} /> },
              { label: 'Employee code', value: <Val v={site.manager?.empCode} /> },
              { label: 'Department', value: <Val v={site.manager?.department} /> },
              { label: 'Reporting manager', value: <Val v={site.manager?.reportingManager} /> },
              { label: 'Mobile', value: <Val v={site.manager?.mobile} /> },
              { label: 'Email', value: <Val v={site.manager?.email} /> },
              { label: 'Mapped on', value: <Val v={dDate(site.manager?.mappedOn)} /> },
            ]}
          />
        )}
        <div className="border-t border-line">
          <p className="px-4 pt-2.5 text-xs font-medium text-ink-soft">{title} history</p>
          {isEng ? (
            <DataTable
              rows={site.engineerHistory}
              rowKey={(h: EngHist) => `${h.engineerId}-${h.removedOn}-${site.engineerHistory.indexOf(h)}`}
              minWidth={760}
              empty={<p className="px-4 pb-3 text-body text-muted">No earlier assignments.</p>}
              columns={[
                { key: 'n', header: 'Engineer', cell: (h: EngHist) => h.name },
                { key: 'id', header: 'ID', cell: (h: EngHist) => h.engineerId },
                { key: 't', header: 'Type', cell: (h: EngHist) => h.type },
                { key: 'm', header: 'Mobile', cell: (h: EngHist) => h.mobile },
                { key: 'a', header: 'Assigned on', cell: (h: EngHist) => dDate(h.assignedOn) },
                { key: 'r', header: 'Removed on', cell: (h: EngHist) => dDate(h.removedOn) },
                { key: 'b', header: 'Assigned by', cell: (h: EngHist) => h.assignedBy },
              ]}
            />
          ) : (
            <DataTable
              rows={site.managerHistory}
              rowKey={(h: MgrHist) => `${h.managerId}-${h.removedOn}-${site.managerHistory.indexOf(h)}`}
              minWidth={760}
              empty={<p className="px-4 pb-3 text-body text-muted">No earlier assignments.</p>}
              columns={[
                { key: 'n', header: 'Manager / RM', cell: (h: MgrHist) => h.name },
                { key: 'c', header: 'Emp code', cell: (h: MgrHist) => h.empCode },
                { key: 'd', header: 'Department', cell: (h: MgrHist) => h.department },
                { key: 'm', header: 'Mobile', cell: (h: MgrHist) => h.mobile },
                { key: 'a', header: 'Mapped on', cell: (h: MgrHist) => dDate(h.mappedOn) },
                { key: 'r', header: 'Removed on', cell: (h: MgrHist) => dDate(h.removedOn) },
                { key: 'rm', header: 'Reporting manager', cell: (h: MgrHist) => h.reportingManager },
              ]}
            />
          )}
        </div>
      </Panel>
      <Modal
        open={!!pick}
        size="lg"
        title={cur ? `Change ${noun}` : `Assign ${noun}`}
        description={cur ? `${cur.name} moves to history with today's removal date.` : undefined}
        onClose={() => !busy && setPick(null)}
        footer={
          <>
            <Button variant="danger-outline" icon="x" disabled={busy} onClick={() => setPick(null)}>
              Cancel
            </Button>
            <Button icon="check" loading={busy} disabled={busy} onClick={save}>
              Save
            </Button>
          </>
        }
      >
        {pick ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {isEng ? (
              <Field label="Engineer type" htmlFor="eng-type">
                <Select
                  id="eng-type"
                  value={pick.type}
                  onChange={(e: { target: { value: string } }) => setPick({ ...pick, type: e.target.value, id: '' })}
                >
                  <option value="">All types</option>
                  {types.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <Field label={title} required error={pick.error} htmlFor="person-pick">
              <Select
                id="person-pick"
                invalid={!!pick.error}
                value={pick.id}
                onChange={(e: { target: { value: string } }) => setPick({ ...pick, id: e.target.value, error: '' })}
              >
                <option value="">Choose</option>
                {options.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.id}
                    {p.type ? ` · ${p.type}` : ''}
                    {p.department ? ` · ${p.department}` : ''}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        ) : null}
      </Modal>
    </>
  )
}
