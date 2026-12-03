import { useRef, useState } from 'react'
import { useLocale } from '../../i18n/LocaleProvider'
import { formatCalendarDate, parseCalendarDate } from '../../i18n/calendarDate'
import OverviewIcon from '../icons/OverviewIcon'
import './localized-date-input.css'

export default function LocalizedDateInput({
  id,
  value,
  min,
  max,
  required,
  invalid,
  describedBy,
  dayFirst,
  onChange,
}: {
  id: string
  value: string
  min?: string
  max?: string
  required?: boolean
  invalid?: boolean
  describedBy?: string
  dayFirst?: boolean
  onChange: (value: string) => void
}) {
  const { locale } = useLocale()
  const dateLocale = dayFirst ? 'vi' : locale
  const picker = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState<{ value: string; text: string; locale: typeof locale } | null>(null)
  const text =
    typed?.value === value && typed.locale === dateLocale ? typed.text : formatCalendarDate(value, dateLocale)
  const pickerLabel = locale === 'vi' ? 'Chọn ngày' : 'Choose date'

  return (
    <div className="localized-date-input">
      <input
        id={id}
        type="text"
        value={text}
        placeholder={dateLocale === 'vi' ? 'dd/mm/yyyy' : 'mm/dd/yyyy'}
        maxLength={10}
        required={required}
        autoComplete="off"
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onChange={(event) => {
          const raw = event.target.value
          const parsed = parseCalendarDate(raw, dateLocale)
          setTyped({
            value: parsed,
            text: /^\d{4}-\d{2}-\d{2}$/.test(raw) && parsed ? formatCalendarDate(parsed, dateLocale) : raw,
            locale: dateLocale,
          })
          onChange(parsed)
        }}
        onBlur={() => {
          const parsed = parseCalendarDate(text, dateLocale)
          if (parsed) setTyped({ value: parsed, text: formatCalendarDate(parsed, dateLocale), locale: dateLocale })
        }}
      />
      <input
        ref={picker}
        className="localized-date-picker"
        type="date"
        value={value}
        min={min}
        max={max}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const next = event.target.value
          setTyped({ value: next, text: formatCalendarDate(next, dateLocale), locale: dateLocale })
          onChange(next)
        }}
      />
      <button
        className="localized-date-button"
        type="button"
        aria-label={pickerLabel}
        title={pickerLabel}
        onClick={() => {
          const element = picker.current
          if (element?.showPicker) element.showPicker()
          else element?.click()
        }}
      >
        <OverviewIcon name="calendar" size={17} />
      </button>
    </div>
  )
}
