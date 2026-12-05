export type CalendarView = 'month' | 'week' | 'day'
export const DAY_MINUTES = 1440
const minute = 60_000
const dayMs = DAY_MINUTES * minute
const wallFormats = new Map<string, Intl.DateTimeFormat>()

const wallMilliseconds = (value: string) => Date.parse(`${value.length === 10 ? `${value}T00:00` : value}Z`)

export const addWall = (value: string, minutes: number) =>
  new Date(wallMilliseconds(value) + minutes * minute).toISOString().slice(0, 16)

export const addDays = (day: string, days: number) => addWall(day, days * DAY_MINUTES).slice(0, 10)
export const daysBetween = (from: string, to: string) =>
  Math.round((wallMilliseconds(to) - wallMilliseconds(from)) / dayMs)
export const wallDifference = (from: string, to: string) => (wallMilliseconds(to) - wallMilliseconds(from)) / minute
export const dayOfWeek = (day: string) => new Date(wallMilliseconds(day)).getUTCDay()
export const dayOfMonth = (day: string) => Number(day.slice(8, 10))
export const startOfWeek = (day: string) => addDays(day, -((dayOfWeek(day) + 6) % 7))
export const dateAtMinute = (day: string, minutes: number) => addWall(day, minutes)

export function minuteAt(column: Element, y: number, snap = Math.floor) {
  const { top, height } = column.getBoundingClientRect()
  return Math.min(DAY_MINUTES, Math.max(0, snap(((y - top) / height) * 96) * 15))
}

export function localWall(instant: Date | string, timeZone: string) {
  const date = typeof instant === 'string' ? new Date(instant) : instant
  let format = wallFormats.get(timeZone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    wallFormats.set(timeZone, format)
  }
  const parts = format.formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? ''
  return `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`
}

export function isDate(day: string | null): day is string {
  return (
    !!day &&
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    day >= '1901-01-01' &&
    day < '9998-12-01' &&
    Number.isFinite(wallMilliseconds(day)) &&
    addDays(day, 0) === day
  )
}

export function displayDay(day: string, locale: string, options: Intl.DateTimeFormatOptions = { dateStyle: 'full' }) {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(wallMilliseconds(day))
}

export function displayMonth(day: string, locale: string) {
  const label = displayDay(day, locale, { month: 'long', year: 'numeric' })
  return label[0].toLocaleUpperCase(locale) + label.slice(1)
}

export function changePage(day: string, view: CalendarView, direction: number) {
  if (view !== 'month') return addDays(day, direction * (view === 'week' ? 7 : 1))
  const date = new Date(wallMilliseconds(`${day.slice(0, 7)}-01`))
  date.setUTCMonth(date.getUTCMonth() + direction)
  return date.toISOString().slice(0, 10)
}

export function calendarRange(day: string, view: CalendarView) {
  const from = view === 'month' ? startOfWeek(`${day.slice(0, 7)}-01`) : view === 'week' ? startOfWeek(day) : day
  const nextMonth = view === 'month' ? changePage(day, view, 1) : ''
  const to = view === 'month' ? addDays(startOfWeek(addDays(nextMonth, -1)), 7) : addDays(from, view === 'week' ? 7 : 1)
  return { from, to, days: Array.from({ length: daysBetween(from, to) }, (_, index) => addDays(from, index)) }
}
