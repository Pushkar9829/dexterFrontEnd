// Stage 5 fields, same names, order and rules as the admin form: ATM ID first (needed before Tech / Cash Live),
// then Tech Live and Cash Live with their dates, projection date (view only here) and remarks.
import { useEffect, useState } from 'react'
import { updateActivation, type InstallRecord } from '@/data/siteInstallation'
import { MFacts, MField, MInput, MSelect, MTextarea } from '@/mobile/ui'
import { fmtDay } from '@/lib/format'

const ATM_ID = /^[A-Z0-9]{4,20}$/
const ROWS = [
  { key: 'techLive', dateKey: 'techLiveDate', label: 'Tech Live' },
  { key: 'cashLive', dateKey: 'cashLiveDate', label: 'Cash Live' },
] as const

export function GoLive({ r, editable, onError }: { r: InstallRecord; editable: boolean; onError: (e: string) => void }) {
  const a = r.activation
  const [atm, setAtm] = useState(r.atmId ?? '')
  useEffect(() => setAtm(r.atmId ?? ''), [r.atmId])
  const bad = !!atm && !ATM_ID.test(atm)
  // a typed ATM ID that is not saved yet goes in the same request as "Live" (as on the admin form)
  const typed = atm && !bad && atm !== (r.atmId ?? '') ? atm : undefined
  const save = (next: Parameters<typeof updateActivation>[1]) => {
    const res = updateActivation(r.id, next, 'Franchise')
    onError(res.ok ? '' : res.error)
  }
  return (
    <>
      <MField
        label="ATM ID"
        required
        htmlFor="act-atm"
        hint={r.atmId ? undefined : 'Needed before Tech Live and Cash Live'}
        error={bad ? 'ATM ID: 4–20 letters or digits' : undefined}
      >
        <MInput
          id="act-atm"
          value={atm}
          disabled={!editable}
          invalid={bad}
          placeholder="e.g. DXUP0482"
          autoCapitalize="characters"
          onChange={(e) =>
            setAtm(
              e.target.value
                .toUpperCase()
                .replace(/[^A-Z0-9]/g, '')
                .slice(0, 20),
            )
          }
          onBlur={() => typed && save({ atmId: typed })}
        />
      </MField>
      {ROWS.map(({ key, dateKey, label }) => (
        <div key={key} className="grid grid-cols-2 gap-2">
          <MField label={label} required htmlFor={`act-${key}`}>
            <MSelect
              id={`act-${key}`}
              disabled={!editable}
              value={a[key]}
              onChange={(e) => {
                const v = e.target.value as 'Pending' | 'Live'
                if (v === 'Live' && !r.atmId && !typed) return onError(`Enter the ATM ID first. It is needed to mark ${label}.`)
                save({ ...(v === 'Live' && typed ? { atmId: typed } : {}), [key]: v })
              }}
            >
              <option value="Pending">Pending</option>
              <option value="Live" disabled={a[key] !== 'Live' && !r.atmId && !typed}>
                Live
              </option>
            </MSelect>
          </MField>
          <MField label={`${label} date`} required={a[key] === 'Live'} htmlFor={`act-${dateKey}`}>
            <MInput
              id={`act-${dateKey}`}
              disabled={!editable}
              type="date"
              value={a[dateKey]}
              onChange={(e) => save({ [dateKey]: e.target.value })}
            />
          </MField>
        </div>
      ))}
      <MFacts cols={1} items={[{ label: 'Projection completion date', value: fmtDay(a.projectionDate) }]} />
      {editable ? (
        <MField label="Remarks">
          <MTextarea
            key={a.remarks}
            rows={2}
            maxLength={500}
            defaultValue={a.remarks}
            onBlur={(e) => e.target.value !== (a.remarks ?? '') && save({ remarks: e.target.value })}
          />
        </MField>
      ) : (
        <MFacts cols={1} items={[{ label: 'Remarks', value: a.remarks }]} />
      )}
    </>
  )
}
