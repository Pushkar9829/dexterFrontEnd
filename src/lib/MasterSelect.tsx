// <MasterSelect masterKey="closureReasons" value={f.reason} onChange={(v) => set('reason', v)} current={record?.reason} />
// A ds Select whose options come from an admin-editable master (lib/masters.ts). The record's stored value stays
// selectable when the admin deactivated it ("(inactive)"). With `allowAdd`, a master that allows inline adds and a user
// with the Masters Create right get a "+ Add" next to the dropdown (the new value is saved to the master and selected).
import { useState } from 'react'
import { Button, Input, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { addMasterValue, canAddMasterValue, useMasterOptions, type UseMasterOptions } from './masters'

export type MasterSelectProps = UseMasterOptions & {
  masterKey: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  /** offer "+ Add" when the master allows inline adds and the user may add values */
  allowAdd?: boolean
  id?: string
  invalid?: boolean
  disabled?: boolean
  className?: string
}

export function MasterSelect({
  masterKey,
  value,
  onChange,
  placeholder = 'Select',
  allowAdd,
  current,
  fallback,
  parent,
  filter,
  includeHidden,
  id,
  invalid,
  disabled,
  className,
}: MasterSelectProps) {
  const toast = useToast()
  // the value on screen is always kept selectable (it is the record's value until the user picks another one)
  const { options, loading, info } = useMasterOptions(masterKey, { current: current ?? value, fallback, parent, filter, includeHidden })
  const [adding, setAdding] = useState(false)
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const canAdd = !!allowAdd && !!info?.allowInlineAdd && !info.codesLocked && canAddMasterValue() && !disabled

  const save = async () => {
    const l = label.trim().replace(/\s+/g, ' ')
    if (!l) return
    setBusy(true)
    try {
      // a value added from a filtered list is tagged for that list
      const o = await addMasterValue(masterKey, { label: l, parent, meta: filter ? { [filter.field]: [filter.value] } : undefined })
      onChange(o.value)
      setAdding(false)
      setLabel('')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not add the value.')
    } finally {
      setBusy(false)
    }
  }

  if (adding)
    return (
      <div className={`flex items-center gap-1.5 ${className ?? ''}`}>
        <Input
          value={label}
          autoFocus
          placeholder={`New ${info?.title.toLowerCase() ?? 'value'}`}
          onChange={(e: { target: { value: string } }) => setLabel(e.target.value)}
          onKeyDown={(e: { key: string }) => e.key === 'Enter' && save()}
        />
        <Button size="sm" loading={busy} onClick={save} disabled={!label.trim()}>
          Add
        </Button>
        <Button size="sm" variant="danger-outline" icon="x" onClick={() => setAdding(false)}>
          Cancel
        </Button>
      </div>
    )
  return (
    <div className={`flex items-center gap-1.5 ${className ?? ''}`}>
      <Select
        id={id}
        invalid={invalid}
        disabled={disabled || loading}
        value={value}
        onChange={(e: { target: { value: string } }) => onChange(e.target.value)}
        className="flex-1"
      >
        <option value="">{loading ? 'Loading…' : placeholder}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.inactive && o.value !== value}>
            {o.label}
          </option>
        ))}
      </Select>
      {canAdd ? (
        <Button size="sm" variant="secondary" icon="plus" onClick={() => setAdding(true)} title="Add a value to this list">
          Add
        </Button>
      ) : null}
    </div>
  )
}
export default MasterSelect
