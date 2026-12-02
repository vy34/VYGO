import { ApiError, request } from '../../../shared/api/client'

export type MessageTranslation = { messageId: string; target: 'vi' | 'en'; sourceLanguage: string; text: string }
/** A supplier chat message, or a chat message (event) on a quotation, contract or order. */
export type TranslationSource =
  | { kind: 'chat'; conversationId: string; messageId: number }
  | { kind: 'document'; documentId: string; eventId: string }

// Status rarely changes during a session; share one request between all components.
type AssistantStatus = { translation: boolean }
let status: Promise<AssistantStatus> | null = null
const loadStatus = () =>
  (status ??= request<AssistantStatus>('/api/v1/assistant/status').catch(() => {
    status = null
    return { translation: false }
  }))

export const assistantApi = {
  translationEnabled: () => loadStatus().then((value) => value.translation),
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
