import { formatCalendarDate, parseCalendarDate } from './calendarDate'

export function formatDayFirstDateTime(value: string) {
  if (!value) return ''
  const [date, time] = value.split('T')
  const formatted = formatCalendarDate(date, 'vi')
  return formatted && /^\d{2}:\d{2}$/.test(time || '') ? `${formatted} ${time}` : ''
}

export function parseDayFirstDateTime(text: string) {
  const parts = /^(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}):(\d{2})$/.exec(text.trim())
  if (!parts) return ''
  const date = parseCalendarDate(parts[1], 'vi')
  const hour = Number(parts[2])
  const minute = Number(parts[3])
  return date && hour <= 23 && minute <= 59 ? `${date}T${parts[2].padStart(2, '0')}:${parts[3]}` : ''
}
