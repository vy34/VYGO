import { randomUuid } from '../../../shared/lib/randomUuid'
import { ApiError } from '../../../shared/api/client'
import { salesApi } from '../api/salesApi'
import { isCash } from '../api/salesTypes'
import type { SalesDoc, SalesInput, SalesKind } from '../api/salesTypes'
import type { tradeApi } from '../api/tradeApi'
import { dayTime, draft } from './salesDraft'
import { applyRfqTerms, prefillCashPayment } from './salesPrefill'

type Rfq = Awaited<ReturnType<typeof tradeApi.detail>>

/** Reservation keys survive retries so the API hands back the same document number. */
export type NumberKeys = Map<string, string>

/** A new quotation for `rfq` with its number reserved and the RFQ terms applied. */
export async function quotationDraftFromRfq(rfq: Rfq, numberKeys: NumberKeys, signal?: AbortSignal) {
  const value = draft()
  const reservationKey = numberKeys.get(rfq.id) ?? randomUuid()
  numberKeys.set(rfq.id, reservationKey)
  const reservation = await salesApi.reserveQuotationNumber(rfq.id, reservationKey, signal)
  value.numberReservationKey = reservation.requestKey
  applyRfqTerms(value, rfq)
  return { value, reservedNumber: reservation.number }
}

type SourceDraft = { source: SalesDoc; value: SalesInput | null; reservedNumber: string | null }

/**
 * A new `kind` document drafted from `sourceId`: open quantities for goods documents, the requested instalment for
 * cash documents and a reserved number for contracts. `value` is null when the source does not allow a payment.
 */
export async function sourceDraft(
  sourceId: string,
  kind: SalesKind,
  numberKeys: NumberKeys,
  installment: { key: string | null; amount: number },
  signal: AbortSignal,
): Promise<SourceDraft> {
  const source = await salesApi.get(sourceId, signal)
  if (kind === 'Payment' && !source.allowedActions.includes('Create:Payment'))
    return { source, value: null, reservedNumber: null }
  const value = draft(source, kind)
  if (isCash(kind)) {
    value.paymentDate = source.paymentSchedule?.today ?? dayTime(new Date().toISOString()).slice(0, 10)
    prefillCashPayment(value, source, kind, installment.key, installment.amount)
  }
  if (!isCash(kind)) {
    const available = await salesApi.sourceLines(sourceId, kind, signal)
    value.lines = value.lines
      .map((l) => {
        const quantity = available.find((a) => a.lineId === l.sourceLineId)?.available ?? 0
        return { ...l, quantity, acceptedQuantity: ['Receipt', 'Inspection'].includes(kind) ? quantity : 0 }
      })
      .filter((l) => l.quantity > 0)
    if (!value.lines.length) throw new ApiError(409, undefined, 'SOURCE_QUANTITY_EXCEEDED')
  }
  let reservedNumber: string | null = null
  if (kind === 'Contract') {
    const numberKey = `Contract:${sourceId}`
    const reservationKey = numberKeys.get(numberKey) ?? randomUuid()
    numberKeys.set(numberKey, reservationKey)
    const reservation = await salesApi.reserveContractNumber(sourceId, reservationKey, signal)
    value.numberReservationKey = reservation.requestKey
    reservedNumber = reservation.number
  }
  return { source, value, reservedNumber }
}

/** Totals of a saved document, matching the quotation preview of an edited one. */
export const documentAmounts = (doc: SalesDoc) => ({
  gross: doc.lines.reduce((sum, l) => sum + l.net + l.discount, 0),
  discount: doc.lines.reduce((sum, l) => sum + l.discount, 0),
  fee: doc.fee,
  tax: doc.total - doc.lines.reduce((sum, l) => sum + l.net, 0) - doc.fee,
  total: doc.total,
})
