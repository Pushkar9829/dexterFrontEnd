// A "choose file" button and the chosen file's row, for forms that keep the file until Save (courier, disputes).
import type { PickedFile } from '@/modules/operations/recon/util'
import { FileRow, PickFile } from '@/ds/FileDrop'

export type { PickedFile }

/** Keeps the name and size to show, and the file itself for the upload. */
export function FilePick({
  label,
  onPick,
  accept,
  disabled,
  multiple,
}: {
  label: string
  onPick: (f: PickedFile[]) => void
  accept?: string
  disabled?: boolean
  multiple?: boolean
}) {
  return (
    <PickFile
      label={label}
      accept={accept}
      disabled={disabled}
      multiple={multiple}
      onFiles={(files) => onPick(files.map((f) => ({ name: f.name, size: f.size, file: f })))}
    />
  )
}

export function FileChip({ name, sub, onRemove }: { name: string; sub?: string; onRemove?: () => void }) {
  return <FileRow compact name={name} note={sub} onRemove={onRemove} />
}
