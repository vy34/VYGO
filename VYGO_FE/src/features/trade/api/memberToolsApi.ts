import { ApiError, request } from '../../../shared/api/client'
import type { SalesDoc, SalesLine } from './salesTypes'

type QuotationSummary = Pick<SalesDoc, 'id' | 'number' | 'sellerName' | 'state' | 'currency' | 'total'>
export type MemberQuotationCandidate = QuotationSummary & { requestSubject: string | null }
export type MemberQuotationPage = { items: MemberQuotationCandidate[]; totalPages: number }
type MemberQuotationTerms = QuotationSummary &
  Pick<
    SalesDoc,
    | 'validUntil'
    | 'deliveryMode'
    | 'deliveryLeadDays'
    | 'quotedDeliveryOn'
    | 'incoterm'
    | 'incotermPlace'
    | 'destination'
    | 'paymentTerms'
    | 'paymentScheduleTerms'
  > & {
    lines: Pick<SalesLine, 'id' | 'name' | 'unit' | 'specifications' | 'quantity' | 'unitPrice'>[]
  }
export type MemberQuotationComparison = { quotation: MemberQuotationTerms; publicSupplierId: string | null }
export type FollowUp = { id: string; number: string; buyerName: string; subject: string; dueAt: string | null }
export type SellerFollowUps = { requests: FollowUp[]; quotations: FollowUp[] }

const base = '/api/v1/membership'

export function memberRequired(error: unknown) {
  return error instanceof ApiError && error.code === 'MEMBER_REQUIRED'
}

export const memberToolsApi = {
  quotations: (search: string, page: number, signal: AbortSignal) => {
    const query = new URLSearchParams({ page: String(page) })
    if (search) query.set('search', search)
    return request<MemberQuotationPage>(`${base}/buyer/quotations?${query}`, { signal })
  },
  compare: (ids: string[], signal: AbortSignal) =>
    request<MemberQuotationComparison[]>(`${base}/buyer/quotations/compare`, { method: 'POST', body: { ids }, signal }),
  followUps: (signal: AbortSignal) => request<SellerFollowUps>(`${base}/seller/follow-ups`, { signal }),
}
