import type { PublicVerificationCheck } from '../api/suppliersApi'

export function reviewedFacilities(checks: PublicVerificationCheck[]) {
  const groups = new Map<
    string,
    { subject: string; address: string; checks: { check: PublicVerificationCheck; index: number }[] }
  >()
  checks.forEach((check, index) => {
    if (check.kind !== 'Certificate' || !check.facilityAddress?.trim()) return
    const key = `${check.subjectName.trim()}|${check.facilityAddress.trim()}`.replace(/\s+/g, ' ').toLocaleLowerCase()
    const facility = groups.get(key) ?? {
      subject: check.subjectName,
      address: check.facilityAddress.trim(),
      checks: [],
    }
    facility.checks.push({ check, index })
    groups.set(key, facility)
  })
  return [...groups.values()]
}

export function trustDate(value: string | null | undefined, locale: 'vi' | 'en') {
  return value && Number.isFinite(Date.parse(value))
    ? new Intl.DateTimeFormat(locale, { timeZone: 'UTC' }).format(new Date(value))
    : locale === 'vi'
      ? 'Chưa công bố'
      : 'Not published'
}
