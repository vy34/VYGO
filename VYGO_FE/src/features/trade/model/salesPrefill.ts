import type { QuotationDraft } from '../api/assistantApi'
import type { SalesDoc, SalesInput, SalesKind } from '../api/salesTypes'
import type { Rfq } from '../api/tradeApi'
import { emptyLine } from './salesDraft'

const DAY_MS = 86400000
const INTERNAL_NOTES_LIMIT = 3000

/** Copies the RFQ's commercial terms and items into a new quotation draft. */
export function applyRfqTerms(value: SalesInput, rfq: Rfq) {
  value.rfqId = rfq.id
  value.market = rfq.terms?.market ?? 'Domestic'
  value.currency = rfq.terms?.currency || 'VND'
  value.destination = rfq.terms?.destination ?? ''
  value.paymentTerms = rfq.terms?.paymentTerms ?? ''
  value.packaging = rfq.terms?.packaging ?? ''
  value.neededOn = rfq.terms?.neededOn ?? null
  value.incoterm = rfq.terms?.incoterm ?? ''
  value.incotermPlace = rfq.terms?.incotermPlace ?? ''
  value.deliveryMethod = rfq.terms?.deliveryMethod ?? ''
  value.lines = rfq.items.map((item) => ({ ...emptyLine(), ...item }))
  return value
}

/**
 * Pre-fills the amount of a new Payment/Advance from the source document's schedule:
 * the requested installment first, otherwise the first installment that is currently due.
 */
export function prefillCashPayment(
  value: SalesInput,
  source: SalesDoc,
  kind: SalesKind,
  installmentKey: string | null,
  requestedAmount: number,
) {
  const schedule = source.paymentSchedule
  const installment = schedule?.installments.find((row) => row.key === installmentKey)
  if (installment && ['Payment', 'Advance'].includes(kind)) {
    value.paidAmount =
      requestedAmount > 0
        ? Math.min(requestedAmount, installment.outstanding)
        : Math.max(0, installment.outstanding - installment.pending)
    value.paymentApplications = [{ installmentKey: installment.key, amount: value.paidAmount }]
  } else if (kind === 'Payment' && schedule) {
    const due = schedule.installments.find(
      (row) =>
        row.outstanding > row.pending && (row.requiredBeforeDelivery || (row.dueOn && row.dueOn <= schedule.today)),
    )
    if (due) {
      value.paidAmount = due.outstanding - due.pending
      value.paymentApplications = [{ installmentKey: due.key, amount: value.paidAmount }]
    }
  } else if (kind === 'Advance' && schedule) {
    const advance = schedule.installments.find((row) => row.requiredBeforeDelivery && row.outstanding > 0)
    if (advance) {
      value.paidAmount = Math.max(0, advance.outstanding - advance.pending)
      value.paymentApplications = [{ installmentKey: advance.key, amount: value.paidAmount }]
    }
  }
}

/** Applies an AI quotation suggestion to the draft without discarding values the seller already entered. */
export function mergeQuotationDraft(current: SalesInput, suggestion: QuotationDraft, vi: boolean): SalesInput {
  const lines = current.lines.map((line, index) => {
    const proposed = suggestion.lines.find((item) => item.index === index)
    if (!proposed) return line
    return {
      ...line,
      unitPrice: proposed.unitPrice ?? line.unitPrice,
      specifications: proposed.specifications || line.specifications,
    }
  })
  const summary = `[${vi ? 'Trợ lý AI' : 'AI assistant'}] ${suggestion.internalSummary}`
  const internalNotes =
    suggestion.internalSummary && !current.internalNotes?.includes(summary)
      ? [current.internalNotes, summary].filter(Boolean).join('\n\n').slice(0, INTERNAL_NOTES_LIMIT)
      : current.internalNotes
  return {
    ...current,
    lines,
    notes: suggestion.notes || current.notes,
    paymentTerms: suggestion.paymentTerms || current.paymentTerms,
    packaging: suggestion.packaging || current.packaging,
    internalNotes,
    validUntil: new Date(Date.now() + suggestion.validityDays * DAY_MS).toISOString(),
    ...(suggestion.deliveryLeadDays != null
      ? { deliveryMode: 'ProcessingTime' as const, deliveryLeadDays: suggestion.deliveryLeadDays }
      : {}),
  }
}
