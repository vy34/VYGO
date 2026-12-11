import type { SupplierChatMessage, SupplierConversation } from '../api/supplierChatApi'

/** Longest message the API accepts, including an attached product enquiry. */
export const MAX_CHAT_MESSAGE = 3000
/** Conversations per inbox page (fixed by the API). */
export const INBOX_PAGE_SIZE = 20
/** Polling interval while the realtime connection is down. */
export const CHAT_POLL_MS = 8000

export const initials = (name: string) => {
  const words = name.trim().split(/\s+/)
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? (words.at(-1)?.[0] ?? '') : '')).toLocaleUpperCase()
}
export const avatarTone = (name: string) => [...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 5
export const mergeMessages = (previous: SupplierChatMessage[], incoming: SupplierChatMessage[]) =>
  [...new Map([...previous, ...incoming].map((message) => [message.id, message])).values()].sort((a, b) => a.id - b.id)

/** A refreshed conversation merged into the loaded one: keeps older pages and never moves receipts backwards. */
export const mergeConversation = (
  previous: SupplierConversation,
  value: SupplierConversation,
): SupplierConversation => ({
  ...value,
  hasMore: previous.hasMore,
  messages: mergeMessages(previous.messages, value.messages),
  ownReceipt: {
    deliveredThrough: Math.max(previous.ownReceipt?.deliveredThrough ?? 0, value.ownReceipt?.deliveredThrough ?? 0),
    readThrough: Math.max(previous.ownReceipt?.readThrough ?? 0, value.ownReceipt?.readThrough ?? 0),
  },
  partnerReceipt: {
    deliveredThrough: Math.max(
      previous.partnerReceipt?.deliveredThrough ?? 0,
      value.partnerReceipt?.deliveredThrough ?? 0,
    ),
    readThrough: Math.max(previous.partnerReceipt?.readThrough ?? 0, value.partnerReceipt?.readThrough ?? 0),
  },
})
