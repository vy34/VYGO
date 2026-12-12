import { ApiError, request } from '../../../shared/api/client'

export type SupplierChatMessage = {
  id: number
  senderId: string
  senderName: string
  isBuyer: boolean
  text: string
  createdAt: string
  isAutomatic?: boolean
}
export type SupplierChatTarget = {
  sellerId?: string
  conversationId?: string
  rfqId?: string
  label?: string
  product?: { id: string; name: string }
  requestId?: string
}
export type SupplierChatReceipt = { deliveredThrough: number; readThrough: number }
export type SupplierConversation = {
  id: string
  sellerId: string
  buyerId: string
  sellerName: string
  buyerName: string
  isBuyer: boolean
  canSend: boolean
  messages: SupplierChatMessage[]
  hasMore: boolean
  partnerReceipt: SupplierChatReceipt
  ownReceipt: SupplierChatReceipt
}
export type SupplierConversationPage = {
  items: { id: string; sellerId: string; partnerName: string; lastMessage: string; updatedAt: string }[]
  page: number
  totalCount: number
}
const path = '/api/v1/conversations'
export const supplierChatApi = {
  start: (sellerId: string, signal?: AbortSignal) =>
    request<SupplierConversation>(path, { method: 'POST', body: { sellerId }, signal }),
  fromRfq: (rfqId: string, signal?: AbortSignal) =>
    request<SupplierConversation>(`${path}/from-rfq/${encodeURIComponent(rfqId)}`, { method: 'POST', signal }),
  fromBuyerRecommendation: (buyerId: string, signal?: AbortSignal) =>
    request<SupplierConversation>(`${path}/from-buyer-recommendation/${encodeURIComponent(buyerId)}`, {
      method: 'POST',
      signal,
    }),
  list: (page: number, signal?: AbortSignal, search = '') =>
    request<SupplierConversationPage>(
      `${path}?${new URLSearchParams({ page: String(page), ...(search.trim() ? { search: search.trim() } : {}) })}`,
      { signal },
    ),
  get: (id: string, signal?: AbortSignal, before?: number) =>
    request<SupplierConversation>(`${path}/${encodeURIComponent(id)}${before ? `?before=${before}` : ''}`, { signal }),
  send: (id: string, text: string, requestKey: string) =>
    request<SupplierChatMessage>(`${path}/${encodeURIComponent(id)}/messages`, {
      method: 'POST',
      body: { text, requestKey },
    }),
  acknowledge: (id: string, messageId: number, read = false) =>
    request<SupplierChatReceipt>(`${path}/${encodeURIComponent(id)}/receipts`, {
      method: 'POST',
      body: { messageId, read },
    }),
}
export function supplierChatError(error: unknown, vi: boolean) {
  if (error instanceof ApiError) {
    if (error.code === 'BUYER_RECOMMENDATION_UNAVAILABLE')
      return vi
        ? 'Doanh nghiệp này hiện không nhận kết nối qua gợi ý.'
        : 'This company is unavailable for suggested connections.'
    if (error.code === 'CONVERSATION_NOT_FOUND')
      return vi
        ? 'Không tìm thấy cuộc trao đổi hoặc bạn không có quyền truy cập.'
        : 'Conversation not found or access denied.'
    if (['SUPPLIER_NOT_FOUND', 'SUPPLIER_UNAVAILABLE'].includes(error.code))
      return vi ? 'Nhà cung cấp hiện không nhận tin nhắn.' : 'This supplier is not available for messages.'
    if (error.code === 'CHAT_SELF_NOT_ALLOWED')
      return vi
        ? 'Không thể tạo cuộc trao đổi với chính doanh nghiệp của bạn.'
        : 'You cannot start a conversation with your own business.'
  }
  return vi
    ? 'Chưa kết nối được. Nội dung đang soạn được giữ lại; vui lòng thử lại.'
    : 'Unable to connect. Your draft is preserved; please try again.'
}
