// Permission grid: one line per box, one tick per action. Used for a role of an organisation and for the network limits.
import { Fragment } from 'react'
import { Choice } from '@/ds/ui'

const SECTION: Record<string, string> = {
  communication: 'Communication Hub',
  franchise: 'Franchise Network',
  projects: 'Projects',
  operations: 'Operations',
  finance: 'Finance & Accounts',
  legal: 'Legal & Compliance',
  mis: 'MIS & Reports',
}
type Box = { key: string; section: string; label: string; actions: string[] }
/** Every action needs View: ticking another action ticks View too, and taking View away clears the line. */
export function toggle(current: string[], action: string, on: boolean): string[] {
  if (!on) return action === 'View' ? [] : current.filter((a) => a !== action)
  return [...new Set([...current, 'View', action])]
}
export function Grants({
  boxes,
  value,
  onChange,
  disabled,
}: {
  boxes: Box[]
  value: (key: string) => string[]
  onChange: (key: string, actions: string[]) => void
  disabled?: boolean
}) {
  return (
    <div className="space-y-2">
      {boxes.map((b, i) => (
        <Fragment key={b.key}>
          {b.section !== boxes[i - 1]?.section ? (
            <p className="pt-2 text-label font-semibold text-muted first:pt-0">{SECTION[b.section] ?? b.section}</p>
          ) : null}
          <fieldset className="rounded-lg border border-line px-3 py-2">
            <legend className="sr-only">{b.label}</legend>
            <p className="mb-1.5 text-body font-medium text-ink" aria-hidden>
              {b.label}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {b.actions
                .filter((a) => a !== 'View Own')
                .map((a) => (
                  <Choice
                    key={a}
                    checked={value(b.key).includes(a)}
                    disabled={disabled}
                    aria-label={`${b.label}: ${a}`}
                    onChange={(on: boolean) => onChange(b.key, toggle(value(b.key), a, on))}
                  >
                    {a}
                  </Choice>
                ))}
            </div>
          </fieldset>
        </Fragment>
      ))}
    </div>
  )
}
