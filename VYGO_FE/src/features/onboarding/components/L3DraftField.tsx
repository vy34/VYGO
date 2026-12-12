import type { L3Draft } from '../api/l3Api'

/** Field label that keeps a trailing required marker (" *") on the same line as the text. */
export function L3FieldLabel({ label }: { label: string }) {
  return (
    <span className="l3-field-label">
      {label.endsWith(' *') ? label.slice(0, -2) + String.fromCharCode(160) + '*' : label}
    </span>
  )
}

type Props = {
  draft: L3Draft
  onChange: (draft: L3Draft) => void
  name: keyof L3Draft
  label: string
  size?: string
  type?: string
  maxLength?: number
  disabled: boolean
}

/** Text-like input bound to one string property of the L3 draft. Clearing a date stores null. */
export default function L3DraftField({
  draft,
  onChange,
  name,
  label,
  size = 'text',
  type = 'text',
  maxLength = 200,
  disabled,
}: Props) {
  return (
    <label data-field-size={size}>
      <L3FieldLabel label={label} />
      <input
        name={name}
        type={type}
        maxLength={maxLength}
        value={typeof draft[name] === 'string' ? (draft[name] as string) : ''}
        disabled={disabled}
        onChange={(e) => onChange({ ...draft, [name]: e.target.value || (type === 'date' ? null : '') })}
      />
    </label>
  )
}
