// The one way to choose a file (docs/ui-design-system.md, section 5).
//   FileDrop    the box to click or drop a file on, for forms
//   PickFile    a button that opens the file chooser, for toolbars and table rows
//   FileRow     one chosen or stored file: name, size, state, and Remove
// All three only choose and show files. Sending them to the server stays with the page.
import { useRef, useState, type ReactNode } from 'react'
import { fmtSize } from '@/lib/format'
import { cx } from './cx'
import { Icon } from './icons'
import { Button, Spinner } from './ui'

type Rules = { accept?: string; maxMb?: number }

/** "PDF, JPG, PNG · up to 5 MB" */
export function fileRules({ accept, maxMb }: Rules) {
  const kinds = [
    ...new Set(
      (accept ?? '')
        .split(',')
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean)
        .map((x) => (x === 'image/*' ? 'photo' : x === '.jpeg' ? 'JPG' : x.replace(/^\.|^.*\//, '').toUpperCase())),
    ),
  ]
  return [kinds.join(', '), maxMb ? `up to ${maxMb} MB` : ''].filter(Boolean).join(' · ')
}
/** Why a file cannot be used, or null. The chooser's own type list does not apply to dropped files, so it is checked here. */
export function fileProblem(file: File, { accept, maxMb }: Rules): string | null {
  const rules = (accept ?? '')
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean)
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  if (
    rules.length &&
    !rules.some((r) =>
      r.startsWith('.')
        ? name.endsWith(r)
        : r.endsWith('/*')
          ? type.startsWith(r.slice(0, -1)) || (!type && r === 'image/*' && /\.(jpe?g|png|webp|heic|heif|gif)$/.test(name))
          : type === r,
    )
  )
    return `${file.name}: this type of file cannot be used`
  if (maxMb && file.size > maxMb * 1024 * 1024) return `${file.name} is ${fmtSize(file.size)}. The limit is ${maxMb} MB`
  return null
}
function sort(list: FileList | null | undefined, rules: Rules, multiple?: boolean) {
  const all = Array.from(list ?? []).slice(0, multiple ? undefined : 1)
  return {
    good: all.filter((f) => !fileProblem(f, rules)),
    problem: all
      .map((f) => fileProblem(f, rules))
      .filter(Boolean)
      .join('. '),
  }
}

export function FileDrop({
  id,
  onFiles,
  accept,
  maxMb,
  multiple,
  label,
  hint,
  busy,
  disabled,
  invalid,
  large,
  className,
  'aria-label': ariaLabel,
}: Rules & {
  id?: string
  onFiles: (files: File[]) => void
  multiple?: boolean
  label?: string
  /** Default: the allowed types and the size limit */
  hint?: ReactNode
  busy?: boolean
  disabled?: boolean
  invalid?: boolean
  /** Tall, centred box, for a page whose main job is the upload */
  large?: boolean
  className?: string
  'aria-label'?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [problem, setProblem] = useState('')
  const off = disabled || busy
  const take = (list: FileList | null | undefined) => {
    const { good, problem: bad } = sort(list, { accept, maxMb }, multiple)
    setProblem(bad)
    if (good.length) onFiles(good)
  }
  return (
    <div className={className}>
      <button
        id={id}
        type="button"
        data-file-drop
        disabled={off}
        aria-label={ariaLabel}
        onClick={() => input.current?.click()}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          take(e.dataTransfer.files)
        }}
        className={cx(
          'flex w-full items-center rounded-lg border border-dashed text-left text-body transition disabled:cursor-not-allowed disabled:bg-sunken disabled:opacity-70',
          large ? 'flex-col justify-center gap-2 px-4 py-8 text-center' : 'gap-3 px-3 py-2',
          over
            ? 'border-brand-500 bg-brand-50'
            : cx(
                'bg-paper enabled:hover:border-brand-500 enabled:hover:bg-brand-50/50',
                invalid || problem ? 'border-danger-600/60' : 'border-line-strong',
              ),
        )}
      >
        <span
          className={cx(
            'grid shrink-0 place-items-center bg-brand-50 text-brand-600',
            large ? 'h-11 w-11 rounded-full' : 'h-8 w-8 rounded-md',
          )}
        >
          {busy ? <Spinner size={large ? 20 : 14} /> : <Icon name="file" size={large ? 22 : 16} />}
        </span>
        <span className="min-w-0">
          <span className="block font-medium text-ink">
            {busy
              ? 'Uploading…'
              : (label ?? (multiple ? 'Click to choose files, or drop them here' : 'Click to choose a file, or drop it here'))}
          </span>
          <span className="block text-caption text-muted">{hint ?? (fileRules({ accept, maxMb }) || 'Any type of file')}</span>
        </span>
      </button>
      <input
        ref={input}
        type="file"
        tabIndex={-1}
        aria-hidden="true"
        className="hidden"
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          take(e.target.files)
          e.target.value = ''
        }}
      />
      {problem ? (
        <p role="alert" className="mt-1 text-caption text-danger-700">
          {problem}
        </p>
      ) : null}
    </div>
  )
}

export function PickFile({
  onFiles,
  onProblem,
  accept,
  maxMb,
  multiple,
  label = 'Choose file',
  icon = 'file',
  size = 'sm',
  variant = 'secondary',
  busy,
  disabled,
  'aria-label': ariaLabel,
  title,
}: Rules & {
  onFiles: (files: File[]) => void
  /** Where to show why a file was refused; default: under the button */
  onProblem?: (text: string) => void
  multiple?: boolean
  label?: ReactNode
  icon?: string
  size?: string
  variant?: string
  busy?: boolean
  disabled?: boolean
  'aria-label'?: string
  title?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState('')
  return (
    <>
      <Button
        size={size}
        variant={variant}
        icon={icon}
        loading={busy}
        disabled={disabled}
        aria-label={ariaLabel}
        title={title}
        onClick={() => input.current?.click()}
      >
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        tabIndex={-1}
        aria-hidden="true"
        className="hidden"
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          const { good, problem: bad } = sort(e.target.files, { accept, maxMb }, multiple)
          e.target.value = ''
          if (onProblem) bad && onProblem(bad)
          else setProblem(bad)
          if (good.length) onFiles(good)
        }}
      />
      {problem ? (
        <span role="alert" className="text-caption text-danger-700">
          {problem}
        </span>
      ) : null}
    </>
  )
}

export function FileRow({
  name,
  size,
  note,
  state = 'ready',
  compact,
  onRemove,
  disabled,
  className,
  children,
}: {
  name: string
  /** Bytes */
  size?: number | null
  /** Short words after the size: "saved", "Envelope" */
  note?: ReactNode
  state?: 'ready' | 'busy' | 'error'
  /** Only as wide as its text, to sit beside others */
  compact?: boolean
  onRemove?: () => void
  disabled?: boolean
  className?: string
  /** Extra buttons before Remove: Open, View */
  children?: ReactNode
}) {
  const info = [fmtSize(size), state === 'busy' ? 'uploading…' : ''].filter(Boolean).join(' · ')
  return (
    <span
      data-file-row
      className={cx(
        'min-h-8 max-w-full items-center gap-2 rounded-lg border px-2.5 py-1 text-body',
        compact ? 'inline-flex' : 'flex w-full',
        state === 'error' ? 'border-danger-600/30 bg-danger-50' : 'border-line bg-sunken/60',
        className,
      )}
    >
      {state === 'busy' ? (
        <Spinner size={14} />
      ) : (
        <Icon
          name={state === 'error' ? 'alertCircle' : 'fileText'}
          size={15}
          className={cx('shrink-0', state === 'error' ? 'text-danger-700' : 'text-brand-600')}
        />
      )}
      <span className={cx('min-w-0 truncate text-ink', !compact && 'flex-1')} title={name}>
        {name}
        {info ? <span className="ml-1.5 text-caption text-muted">{info}</span> : null}
        {note ? <span className={cx('ml-1.5 text-caption', state === 'error' ? 'text-danger-700' : 'text-muted')}>{note}</span> : null}
      </span>
      {children}
      {onRemove ? (
        <button
          type="button"
          aria-label={`Remove ${name}`}
          title="Remove"
          disabled={disabled}
          onClick={onRemove}
          className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-muted hover:bg-danger-50 hover:text-danger-700 disabled:opacity-50"
        >
          <Icon name="x" size={14} />
        </button>
      ) : null}
    </span>
  )
}
