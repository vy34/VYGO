import { useRef, useState } from 'react'
import { useLocale } from '../../i18n/LocaleProvider'
import { formatDayFirstDateTime, parseDayFirstDateTime } from '../../i18n/calendarDateTime'
import OverviewIcon from '../icons/OverviewIcon'
import './localized-date-input.css'

export default function LocalizedDateTimeInput({
  id,
  value,
  invalid,
  onChange,
  onInvalidChange,
}: {
  id?: string
  value: string
  invalid?: boolean
  onChange: (value: string) => void
  onInvalidChange?: (invalid: boolean) => void
}) {
  const picker = useRef<HTMLInputElement>(null)
  const { locale } = useLocale()
  const [typed, setTyped] = useState<{ value: string; text: string } | null>(null)
  const text = typed?.value === value ? typed.text : formatDayFirstDateTime(value)
  const pickerLabel = locale === 'vi' ? 'Chọn ngày giờ' : 'Choose date and time'
  return (
    <div className="localized-datetime-input">
      <input
        id={id}
        type="text"
        value={text}
        placeholder="dd/mm/yyyy HH:mm"
        maxLength={16}
        autoComplete="off"
        aria-invalid={invalid}
        onChange={(event) => {
          const raw = event.target.value
          const parsed = parseDayFirstDateTime(raw)
          setTyped({ value: parsed, text: raw })
          onInvalidChange?.(!!raw.trim() && !parsed)
          onChange(parsed)
        }}
        onBlur={() => {
          if (value) setTyped({ value, text: formatDayFirstDateTime(value) })
        }}
      />
      <input
        ref={picker}
        className="localized-datetime-picker"
        type="datetime-local"
        value={value}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const next = event.target.value
          setTyped(null)
          onInvalidChange?.(false)
          onChange(next)
        }}
      />
      <button
        className="localized-date-button"
        type="button"
        aria-label={pickerLabel}
        title={pickerLabel}
        onClick={() => {
          if (picker.current?.showPicker) picker.current.showPicker()
          else picker.current?.click()
        }}
      >
        <OverviewIcon name="calendar" size={17} />
      </button>
    </div>
  )
}
