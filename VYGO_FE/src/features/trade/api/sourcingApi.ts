import { ApiError, request } from '../../../shared/api/client'
import { tradeError } from './tradeApi'

export type OpenSourcingInput = {
  requestKey: string
  productName: string
  categoryCode: string
  quantity: number
  unit: string
  market: 'Domestic' | 'International'
  destination: string
  neededOn: string | null
  details: string
}
export type SourcingRequest = Omit<OpenSourcingInput, 'requestKey' | 'market'> & {
  id: string
  createdAt: string
  closedAt: string | null
}
export type SourcingProposal = {
  id: string
  sellerProfileId: string
  sellerName: string
  sellerAvailable: boolean
  note: string
  createdAt: string
  rfqId: string | null
  rfqStatus: string | null
}
export type BuyerSourcingPage = {
  openRequestId: string | null
  items: (SourcingRequest & { proposalCount?: number })[]
  totalPages: number
}
export type BuyerSourcingDetail = { request: SourcingRequest; proposals: SourcingProposal[] }
export type SourcingOpportunity = { request: SourcingRequest; quantityFits: boolean; proposalSent: boolean }
export type SellerSourcingPage = { hasPublishedProfile: boolean; items: SourcingOpportunity[]; totalPages: number }

const base = '/api/v1/sourcing'

export const sourcingApi = {
  requests: (page: number, signal: AbortSignal, months = 0) =>
    request<BuyerSourcingPage>(`${base}/requests?page=${page}${months ? `&months=${months}` : ''}`, { signal }),
  detail: (id: string, signal: AbortSignal) => request<BuyerSourcingDetail>(`${base}/requests/${id}`, { signal }),
  open: (body: OpenSourcingInput) => request<SourcingRequest>(`${base}/requests`, { method: 'POST', body }),
  close: (id: string) => request<SourcingRequest>(`${base}/requests/${id}/close`, { method: 'POST' }),
  opportunities: (page: number, id: string | null, signal: AbortSignal) => {
    const query = new URLSearchParams({ page: String(page) })
    if (id) query.set('requestId', id)
    return request<SellerSourcingPage>(`${base}/opportunities?${query}`, { signal })
  },
  propose: (id: string, note: string) =>
    request<string>(`${base}/opportunities/${id}/proposals`, { method: 'POST', body: { note } }),
  invite: (id: string, proposalId: string) =>
    request<{ rfqId: string }>(`${base}/requests/${id}/proposals/${proposalId}/rfq`, { method: 'POST' }),
}

export function sourcingError(error: unknown, vi: boolean) {
  const message =
    error instanceof ApiError
      ? (
          {
            SOURCING_ALREADY_OPEN: [
              'Bạn đã có một nhu cầu đang mở. Hãy tải lại danh sách.',
              'You already have an open request. Refresh the list.',
            ],
            SOURCING_NOT_FOUND: ['Nhu cầu này không còn khả dụng.', 'This request is no longer available.'],
            SOURCING_CATEGORY_INVALID: ['Chọn lại ngành hàng.', 'Choose an available category.'],
            SOURCING_PROFILE_REQUIRED: [
              'Công khai hồ sơ nhà cung cấp trước khi gửi đề xuất.',
              'Publish your supplier profile before submitting a proposal.',
            ],
            SOURCING_INVALID: [
              'Kiểm tra lại tên mặt hàng, số lượng, nơi giao và mô tả.',
              'Check the product, quantity, destination and description.',
            ],
          } as Record<string, [string, string]>
        )[error.code]
      : undefined
  return message?.[vi ? 0 : 1] ?? tradeError(error, vi)
}
