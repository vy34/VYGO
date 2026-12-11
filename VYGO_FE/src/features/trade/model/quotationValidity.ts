import type { SalesDoc } from '../api/salesTypes'

export function quotationExpired(
  doc: Pick<SalesDoc, 'state'> & Partial<Pick<SalesDoc, 'kind' | 'validUntil'>>,
  now = Date.now(),
) {
  return (
    doc.kind === 'Quotation' &&
    ['Approved', 'Published', 'Accepted'].includes(doc.state) &&
    !!doc.validUntil &&
    new Date(doc.validUntil).getTime() <= now
  )
}
