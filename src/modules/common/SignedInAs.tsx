// "Signed in as" line above dispute and courier pages. With demo data it is a person picker instead, so one browser can
// play the maker, the checker and the approver.
import { apiEnabled } from '@/lib/api'
import { PERSONAS, actAs, useOpsUser } from '@/modules/operations/recon/opsAccess'
import { Icon } from '@/ds/icons'
import { Select } from '@/ds/ui'

export function SignedInAs({ hint, className = 'mb-2' }: { hint?: string; className?: string }) {
  const u = useOpsUser()
  const known = PERSONAS.some((p) => p.name === u.name)
  return (
    <div className={`flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted ${className}`}>
      <Icon name="user" size={14} className="text-brand-600" />
      {apiEnabled ? (
        <>
          <span>
            Signed in as <b className="font-medium text-ink">{u.name}</b> · {u.role}
            {u.designation && u.designation !== u.role ? ` · ${u.designation}` : ''}
          </span>
          <span className="text-subtle">Maker-checker is enforced by the server</span>
        </>
      ) : (
        <>
          <span>Acting as</span>
          <Select
            className="w-64!"
            value={known ? u.name : ''}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
              const p = PERSONAS.find((x) => x.name === e.target.value)
              if (p) actAs(p)
            }}
            aria-label="Acting as"
          >
            {known ? null : (
              <option value="">
                {u.name} · {u.role}
              </option>
            )}
            {PERSONAS.map((p) => (
              <option key={p.empId} value={p.name}>
                {p.name} · {p.designation}
              </option>
            ))}
          </Select>
          <span className="text-subtle">{hint ?? 'Demo data: switch person to act as maker, checker or approver'}</span>
        </>
      )}
    </div>
  )
}
