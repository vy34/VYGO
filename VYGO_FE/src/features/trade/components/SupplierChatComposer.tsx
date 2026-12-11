import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { SupplierConversation } from '../api/supplierChatApi'
import SupplierChatProduct, { writeProductMessage } from './SupplierChatProduct'
import type { ChatProduct } from './SupplierChatProduct'
import { MAX_CHAT_MESSAGE } from '../model/supplierChatView'

type Props = {
  thread: SupplierConversation
  draft: string
  pendingProduct: ChatProduct | null
  outgoingText: string
  sending: boolean
  embedded: boolean
  vi: boolean
  onDraftChange: (value: string) => void
  onStopTyping: () => void
  onSend: () => void
  onDismissProduct: () => void
}

/** Message box with the optional attached product; Ctrl/Cmd + Enter sends. */
export default function SupplierChatComposer({
  thread,
  draft,
  pendingProduct,
  outgoingText,
  sending,
  embedded,
  vi,
  onDraftChange,
  onStopTyping,
  onSend,
  onDismissProduct,
}: Props) {
  // The product enquiry text takes part of the limit; 2 characters separate it from the caption.
  const limit = pendingProduct
    ? Math.max(0, MAX_CHAT_MESSAGE - writeProductMessage(pendingProduct, '', vi).length - 2)
    : MAX_CHAT_MESSAGE
  return (
    <form
      className="supplier-message-compose"
      onSubmit={(event) => {
        event.preventDefault()
        onSend()
      }}
    >
      {pendingProduct && (
        <section className="supplier-product-pending" aria-label={vi ? 'Sản phẩm đính kèm' : 'Attached product'}>
          <SupplierChatProduct product={pendingProduct} vi={vi} />
          <button
            type="button"
            disabled={sending}
            aria-label={vi ? 'Bỏ sản phẩm đính kèm' : 'Remove product attachment'}
            onClick={onDismissProduct}
          >
            <OverviewIcon name="close" size={16} />
          </button>
        </section>
      )}
      <label htmlFor={embedded ? 'supplier-widget-message-input' : 'supplier-message-input'}>
        {vi ? 'Tin nhắn' : 'Message'}
      </label>
      <textarea
        id={embedded ? 'supplier-widget-message-input' : 'supplier-message-input'}
        value={draft}
        disabled={!thread.canSend || sending}
        maxLength={limit}
        placeholder={vi ? 'Nhập nội dung trao đổi…' : 'Write a message…'}
        onChange={(event) => {
          onDraftChange(event.target.value)
        }}
        onBlur={onStopTyping}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault()
            onSend()
          }
        }}
      />
      <div>
        <span>{draft.length ? `${draft.length}/${limit}` : vi ? 'Ctrl + Enter để gửi' : 'Ctrl + Enter to send'}</span>
        <button
          type="submit"
          data-tone="primary"
          disabled={!thread.canSend || sending || !outgoingText || outgoingText.length > MAX_CHAT_MESSAGE}
        >
          {sending ? (vi ? 'Đang gửi…' : 'Sending…') : vi ? 'Gửi' : 'Send'}
          <OverviewIcon name="send" size={18} />
        </button>
      </div>
    </form>
  )
}
