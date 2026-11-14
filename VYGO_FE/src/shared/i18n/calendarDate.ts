type DateLocale = 'vi' | 'en'

function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  if (year < 1 || month < 1 || month > 12 || day < 1) return false
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
}

export function formatCalendarDate(value: string, locale: DateLocale) {
  if (!isCalendarDate(value)) return ''
  const [year, month, day] = value.split('-')
  return locale === 'vi' ? `${day}/${month}/${year}` : `${month}/${day}/${year}`
}

export function parseCalendarDate(text: string, locale: DateLocale) {
  const value = text.trim()
  if (isCalendarDate(value)) return value
  const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value)
  if (!parts) return ''
  const [, first, second, year] = parts
  const month = locale === 'vi' ? second : first
  const day = locale === 'vi' ? first : second
  const result = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
  return isCalendarDate(result) ? result : ''
}
