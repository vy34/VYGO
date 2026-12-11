import { Fragment } from 'react'
import type { SupplierChatMessage, SupplierConversation } from '../api/supplierChatApi'
import SupplierChatProduct, { readProductMessage } from './SupplierChatProduct'
import ChatMessageTranslation from './ChatMessageTranslation'

/** Messages from the same sender within this window are visually grouped. */
const GROUP_WINDOW_MS = 5 * 60 * 1000

type Props = {
  message: SupplierChatMessage
  previous: SupplierChatMessage | undefined
  thread: SupplierConversation
  vi: boolean
}

/** One chat bubble with an optional day divider, product enquiry, translation and delivery receipt. */
export default function SupplierChatMessageItem({ message, previous, thread, vi }: Props) {
  const own = message.isBuyer === thread.isBuyer
  const date = new Date(message.createdAt)
  const showDay = !previous || new Date(previous.createdAt).toDateString() !== date.toDateString()
  const sameSender = !showDay && previous?.senderId === message.senderId && previous.isAutomatic === message.isAutomatic
  const grouped = sameSender && date.getTime() - new Date(previous.createdAt).getTime() < GROUP_WINDOW_MS
  const enquiry = readProductMessage(message.text)
  const receipt = own
    ? message.id <= (thread.partnerReceipt?.readThrough ?? 0)
      ? vi
        ? 'Đã đọc'
        : 'Read'
      : message.id <= (thread.partnerReceipt?.deliveredThrough ?? 0)
        ? vi
          ? 'Đã nhận'
          : 'Delivered'
        : vi
          ? 'Đã gửi'
          : 'Sent'
    : ''
  return (
    <Fragment key={message.id}>
      {showDay && (
        <div className="supplier-message-day">
          <time dateTime={message.createdAt}>{date.toLocaleDateString(vi ? 'vi-VN' : 'en-GB')}</time>
        </div>
      )}
      <article className={`${own ? 'is-own' : ''}${grouped ? ' is-grouped' : ''}`}>
        {!own && !sameSender && <strong className="supplier-message-author">{message.senderName}</strong>}
        {message.isAutomatic && (
          <span className="supplier-message-automatic">{vi ? 'Tin nhắn tự động' : 'Automatic message'}</span>
        )}
        {enquiry ? (
          <>
            <SupplierChatProduct product={enquiry.product} vi={vi} />
            {enquiry.caption && <p>{enquiry.caption}</p>}
          </>
        ) : (
          <p>{message.text}</p>
        )}
        {!own && !message.isAutomatic && (enquiry ? enquiry.caption.trim() : message.text.trim()) && (
          <ChatMessageTranslation source={{ kind: 'chat', conversationId: thread.id, messageId: message.id }} vi={vi} />
        )}
        <time className="supplier-message-time" dateTime={message.createdAt}>
          {date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })}
          {own && !message.isAutomatic && <span className="supplier-message-receipt"> · {receipt}</span>}
        </time>
      </article>
    </Fragment>
  )
}
