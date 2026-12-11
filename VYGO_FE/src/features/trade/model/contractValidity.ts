import type { SalesDoc } from '../api/salesTypes'

export function contractExpired(
  doc: Pick<SalesDoc, 'state'> & Partial<Pick<SalesDoc, 'kind' | 'effectiveUntil'>>,
  now = Date.now(),
) {
  // Contract dates are inclusive UTC calendar dates, matching SalesService.
  return (
    doc.kind === 'Contract' &&
    ['Approved', 'Accepted'].includes(doc.state) &&
    !!doc.effectiveUntil &&
    doc.effectiveUntil < new Date(now).toISOString().slice(0, 10)
  )
}
