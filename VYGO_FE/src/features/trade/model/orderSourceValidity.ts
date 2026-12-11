import type { SalesDoc } from '../api/salesTypes'

export function orderSourceEffective(
  doc: Pick<SalesDoc, 'kind' | 'validUntil' | 'effectiveFrom' | 'effectiveUntil'>,
  now = Date.now(),
) {
  if (doc.kind === 'Quotation') return !doc.validUntil || Date.parse(doc.validUntil) > now
  if (doc.kind !== 'Contract') return false
  const today = new Date(now).toISOString().slice(0, 10)
  return !!doc.effectiveFrom && doc.effectiveFrom <= today && (!doc.effectiveUntil || doc.effectiveUntil >= today)
}
