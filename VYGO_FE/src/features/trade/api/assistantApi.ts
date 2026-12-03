import { ApiError, request } from '../../../shared/api/client'

export type MessageTranslation = { messageId: string; target: 'vi' | 'en'; sourceLanguage: string; text: string }
/** A supplier chat message, or a chat message (event) on a quotation, contract or order. */
export type TranslationSource =
  | { kind: 'chat'; conversationId: string; messageId: number }
  | { kind: 'document'; documentId: string; eventId: string }

// Status rarely changes during a session; share one request between all components.
type AssistantStatus = { translation: boolean; quotationAi: boolean }
let status: Promise<AssistantStatus> | null = null
const loadStatus = () =>
  (status ??= request<AssistantStatus>('/api/v1/assistant/status').catch(() => {
    status = null
    return { translation: false, quotationAi: false }
  }))

export type PriceHistory = {
  count: number
  won: number
  lost: number
  min: number | null
  max: number | null
  median: number | null
  last: number | null
  lastAt: string | null
  medianQuantity: number | null
}
/** Range computed from the seller's own sales history and catalogue reference price, never by the model. */
export type PriceSuggestion = {
  low: number | null
  high: number | null
  recommended: number | null
  basis: 'History' | 'HistoryAndReference' | 'Reference' | 'None'
  confidence: 'High' | 'Medium' | 'Low' | 'None'
  referencePrice: number | null
  history: PriceHistory
}
export type QuotationDraftLine = {
  index: number
  productId: string | null
  name: string
  quantity: number
  unit: string
  specifications: string
  unitPrice: number | null
  price: PriceSuggestion
  rationale: string
}
export type QuotationDraft = {
  rfqId: string
  currency: string
  aiGenerated: boolean
  model: string
  lines: QuotationDraftLine[]
  notes: string
  paymentTerms: string
  packaging: string
  deliveryLeadDays: number | null
  validityDays: number
  internalSummary: string
  warnings: string[]
}
export type QuotationDraftRequest = {
  language: 'vi' | 'en'
  currency?: string
  lines?: { productId?: string | null; name: string; quantity: number; unit: string; specifications: string }[]
}

export const assistantApi = {
  translationEnabled: () => loadStatus().then((value) => value.translation),
  quotationAiEnabled: () => loadStatus().then((value) => value.quotationAi),
  draftQuotation: (rfqId: string, body: QuotationDraftRequest, signal?: AbortSignal) =>
    request<QuotationDraft>(`/api/v1/rfqs/${encodeURIComponent(rfqId)}/quotation-draft`, {
      method: 'POST',
      body,
      signal,
    }),
  translate: (source: TranslationSource, target: 'vi' | 'en', signal?: AbortSignal) =>
    request<MessageTranslation>(
      source.kind === 'chat'
        ? `/api/v1/conversations/${encodeURIComponent(source.conversationId)}/messages/${source.messageId}/translation`
        : `/api/v1/sales/documents/${encodeURIComponent(source.documentId)}/events/${encodeURIComponent(source.eventId)}/translation`,
      { method: 'POST', body: { target }, signal },
    ),
}

export function assistantError(error: unknown, vi: boolean) {
  if (error instanceof ApiError) {
    if (error.code === 'ASSISTANT_NOT_CONFIGURED')
      return vi ? 'Tính năng dịch tin nhắn chưa được bật.' : 'Message translation is disabled.'
    if (error.code === 'RATE_LIMITED' || error.code === 'ASSISTANT_BUSY')
      return vi
        ? 'Hệ thống đang nhận quá nhiều yêu cầu dịch. Vui lòng thử lại sau ít phút.'
        : 'Too many translation requests. Please try again in a minute.'
    if (error.code === 'TRANSLATION_UNSUPPORTED')
      return vi
        ? 'Chưa dịch được tin nhắn tiếng Việt không dấu.'
        : 'Vietnamese messages without diacritics cannot be translated yet.'
    if (error.code === 'ASSISTANT_DECLINED')
      return vi ? 'Không thể dịch nội dung tin nhắn này.' : 'This message could not be translated.'
    if (error.code === 'ASSISTANT_INPUT_INVALID' || error.status === 400)
      return vi ? 'Yêu cầu dịch không hợp lệ.' : 'The translation request is invalid.'
    if (error.code === 'CONVERSATION_NOT_FOUND' || error.code === 'MESSAGE_NOT_FOUND')
      return vi ? 'Không tìm thấy tin nhắn.' : 'Message not found.'
  }
  return vi ? 'Tính năng dịch tin nhắn tạm thời gián đoạn.' : 'Message translation is temporarily unavailable.'
}

export function quotationAssistantError(error: unknown, vi: boolean) {
  if (error instanceof ApiError) {
    if (error.code === 'RATE_LIMITED' || error.code === 'ASSISTANT_BUSY')
      return vi
        ? 'Trợ lý báo giá đang nhận quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.'
        : 'Too many quotation assistant requests. Please try again in a minute.'
    if (error.code === 'RFQ_STATE_INVALID')
      return vi
        ? 'RFQ này không còn nhận báo giá (đã đóng, hủy hoặc quá hạn phản hồi).'
        : 'This RFQ no longer accepts quotations (closed, cancelled or past its deadline).'
    if (error.code === 'QUOTATION_ASSISTANT_FORBIDDEN' || error.code === 'RFQ_NOT_FOUND' || error.status === 403)
      return vi ? 'Bạn không có quyền lập báo giá cho RFQ này.' : 'You cannot quote this RFQ.'
    if (error.code === 'ASSISTANT_INPUT_INVALID' || error.status === 400)
      return vi
        ? 'Hãy nhập tên hàng cho ít nhất một dòng trước khi dùng trợ lý.'
        : 'Enter an item name on at least one line before using the assistant.'
  }
  return vi ? 'Trợ lý báo giá tạm thời gián đoạn.' : 'The quotation assistant is temporarily unavailable.'
}
