import { randomUuid } from '../../../shared/lib/randomUuid'
import { isCash } from '../api/salesTypes'
import type { SalesDoc, SalesInput, SalesKind, SalesLine } from '../api/salesTypes'
import { shipmentToday } from './shipmentDeadline'

export const salesUnits = ['kg', 'tons', 'containers', 'pieces', 'boxes']

const viUnitLabels: Record<string, string> = {
  kg: 'kg',
  tons: 'Tấn',
  containers: 'Container',
  pieces: 'Cái',
  boxes: 'Thùng',
}

export const unitLabel = (unit: string, vi: boolean) => (vi ? (viUnitLabels[unit] ?? unit) : unit)

/** Number-register bucket used when reserving a document number. */
export const registerKind = (kind: SalesKind) => (kind === 'Quotation' || kind === 'Contract' ? kind : 'Order')

export const emptyLine = (): Partial<SalesLine> => ({
  name: '',
  unit: 'kg',
  quantity: 1,
  unitPrice: 0,
  discountRate: 0,
  taxCode: '',
  taxTreatment: 'Unspecified',
  taxRate: 0,
  specifications: '',
  lot: '',
  warehouse: '',
  acceptedQuantity: 0,
  rejectedQuantity: 0,
})

/** ISO timestamp -> local `yyyy-MM-ddTHH:mm` for datetime-local inputs. */
export const dayTime = (iso: string | null) => {
  if (!iso) return ''
  const date = new Date(iso)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export const defaultValidityDates = () => {
  const today = dayTime(new Date().toISOString()).slice(0, 10)
  return { from: `${today.slice(0, 7)}-01`, to: '' }
}

/**
 * Builds the editable input for a document.
 * - `draft(doc)` edits an existing document.
 * - `draft(source, kind)` starts a new `kind` document derived from `source`.
 */
export function draft(d?: SalesDoc, kind?: SalesKind): SalesInput {
  const documentKind = kind ?? d?.kind ?? 'Quotation'
  const cash = isCash(documentKind)
  const commercial = ['Quotation', 'Contract', 'Order'].includes(documentKind)
  const fromQuote = kind === 'Order' && d?.kind === 'Quotation'
  const quoteDate = d?.quotedDeliveryOn ?? (d?.kind === 'Quotation' ? d.shipByOn : null)
  return {
    returnTreatment: d?.returnTreatment ?? 'Refund',
    exchangeRate: d?.exchangeRate ?? null,
    exchangeRateDate: d?.exchangeRateDate ?? null,
    exchangeRateSource: d?.exchangeRateSource ?? '',
    additionalSourceIds: kind ? [] : (d?.sources?.filter((s) => s.id !== d.sourceId).map((s) => s.id) ?? []),
    relatedReturnId: kind ? null : d?.relatedReturnId,
    allocations: kind ? [] : (d?.allocations ?? []),
    requestKey: randomUuid(),
    expectedVersion: kind ? '' : (d?.version ?? ''),
    kind: documentKind,
    rfqId: d?.rfqId ?? '',
    sourceId: kind ? (d?.id ?? null) : (d?.sourceId ?? null),
    paymentScheduleTerms: commercial ? (d?.paymentScheduleTerms ?? null) : null,
    paymentDate: cash ? (kind ? null : (d?.paymentDate ?? null)) : null,
    paymentApplications: cash && !kind ? (d?.paymentApplications ?? []) : [],
    effectiveFrom:
      kind === 'Contract' ? dayTime(new Date().toISOString()).slice(0, 10) : kind ? null : (d?.effectiveFrom ?? null),
    effectiveUntil: kind ? null : (d?.effectiveUntil ?? null),
    market: d?.market ?? 'Domestic',
    currency: d?.currency ?? 'VND',
    validUntil:
      (kind ?? d?.kind) === 'Contract' ? null : (d?.validUntil ?? new Date(Date.now() + 7 * 86400000).toISOString()),
    neededOn: d?.neededOn ?? null,
    shipByOn: commercial && !fromQuote && documentKind !== 'Quotation' ? (d?.shipByOn ?? null) : null,
    deliveryMode:
      documentKind === 'Quotation' || fromQuote
        ? (d?.deliveryMode ?? (quoteDate ? 'EstimatedDate' : 'AtOrder'))
        : documentKind === 'Order'
          ? d?.deliveryMode
          : undefined,
    deliveryLeadDays: documentKind === 'Quotation' || documentKind === 'Order' ? d?.deliveryLeadDays : undefined,
    quotedDeliveryOn: documentKind === 'Quotation' || documentKind === 'Order' ? quoteDate : null,
    requestedDeliveryOn:
      fromQuote && d.isBuyer && quoteDate && quoteDate >= shipmentToday(d.paymentScheduleTerms)
        ? quoteDate
        : !kind
          ? d?.requestedDeliveryOn
          : null,
    limitOrderQuantity: documentKind === 'Quotation' ? d?.limitOrderQuantity : undefined,
    destination: d?.destination ?? '',
    deliveryMethod: d?.deliveryMethod ?? '',
    incoterm: d?.incoterm ?? '',
    incotermPlace: d?.incotermPlace ?? '',
    paymentTerms: d?.paymentTerms ?? '',
    packaging: d?.packaging ?? '',
    notes: d?.notes ?? '',
    internalNotes: kind ? '' : (d?.internalNotes ?? ''),
    actionMessage: kind
      ? ''
      : ([...(d?.events ?? [])].reverse().find((event) => ['Create', 'Save', 'Revise'].includes(event.action))
          ?.message ?? ''),
    externalReference: kind ? '' : (d?.externalReference ?? ''),
    issuer: kind ? '' : (d?.issuer ?? ''),
    documentDiscount: cash ? 0 : (d?.documentDiscount ?? 0),
    fee: cash ? 0 : (d?.fee ?? 0),
    feeTaxRate: d?.feeTaxRate ?? 0,
    paidAmount:
      kind === 'Payment' && d
        ? (d.money?.outstanding ?? d.outstanding ?? Math.max(0, d.total - d.paid))
        : kind === 'Advance' && d
          ? d.total
          : kind === 'Refund' && d
            ? d.paidAmount - (d.refunded ?? 0)
            : (d?.paidAmount ?? 0),
    approvalMode: d?.approvalMode ?? 'Sequential',
    approverIds: kind ? [] : [...new Set(d?.approvals.filter((x) => x.round === 0).map((x) => x.userId) ?? [])],
    lines: cash
      ? []
      : (d?.lines.map((l) => ({
          ...l,
          id: undefined,
          sourceLineId: kind ? l.id : l.sourceLineId,
          acceptedQuantity: ['Receipt', 'Inspection'].includes(kind ?? '') ? l.quantity : l.acceptedQuantity,
          rejectedQuantity: kind ? 0 : l.rejectedQuantity,
        })) ?? [emptyLine()]),
  }
}
