import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { Fragment, useEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { supplierChatApi, supplierChatError } from '../api/supplierChatApi'
import type {
  SupplierConversation,
  SupplierConversationPage,
  SupplierChatMessage,
  SupplierChatTarget,
} from '../api/supplierChatApi'
import { useAuth } from '../../auth/providers/AuthProvider'
import SupplierChatProduct, { readProductMessage, writeProductMessage } from '../components/SupplierChatProduct'
import { useChatRealtime } from '../components/SupplierChatRealtime'
import ChatMessageTranslation from '../components/ChatMessageTranslation'
import '../styles/supplier-messages.css'

const initials = (name: string) => {
  const words = name.trim().split(/\s+/)
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? (words.at(-1)?.[0] ?? '') : '')).toLocaleUpperCase()
}
const avatarTone = (name: string) => [...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 5
const mergeMessages = (previous: SupplierChatMessage[], incoming: SupplierChatMessage[]) =>
  [...new Map([...previous, ...incoming].map((message) => [message.id, message])).values()].sort((a, b) => a.id - b.id)
export type SupplierChatSession = {
  drafts: Record<string, string>
  setDrafts: Dispatch<SetStateAction<Record<string, string>>>
  commands: Map<string, { text: string; key: string }>
}

export default function SupplierMessagesPage({
  embedded = false,
  activeView = true,
  target,
  session,
  onFullPagePathChange,
}: {
  embedded?: boolean
  activeView?: boolean
  target?: SupplierChatTarget
  session?: SupplierChatSession
  onFullPagePathChange?: (path: string | null) => void
}) {
  const { id: routeId } = useParams()
  const { user } = useAuth()
  const [params] = useSearchParams()
  const targetKey = target?.requestId ?? JSON.stringify(target ?? {})
  const [opened, setOpened] = useState<{ key: string; id: string } | null>(null)
  const id = embedded ? (opened?.key === targetKey ? opened.id : target?.conversationId) : routeId
  const seller = embedded ? target?.sellerId : params.get('seller')
  const rfq = embedded ? target?.rfqId : null
  const { pathname } = useLocation()
  const base = (embedded ? !rfq && user?.roles.includes('Buyer') : pathname.startsWith('/buyer'))
    ? '/buyer/messages'
    : '/seller/messages'
  useEffect(() => {
    onFullPagePathChange?.(
      id ? `${base}/${id}` : rfq ? null : seller ? `${base}?seller=${encodeURIComponent(seller)}` : base,
    )
  }, [id, base, rfq, seller, targetKey, onFullPagePathChange])
  const navigate = useNavigate()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const realtime = useChatRealtime()
  const { connected, revision, watch, type } = realtime
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 200)
    return () => window.clearTimeout(timer)
  }, [search])
  const [inbox, setInbox] = useState<SupplierConversationPage | null>(null)
  const [thread, setThread] = useState<SupplierConversation | null>(null)
  const [localDrafts, setLocalDrafts] = useState<Record<string, string>>({})
  const drafts = session?.drafts ?? localDrafts
  const setDrafts = session?.setDrafts ?? setLocalDrafts
  const [error, setError] = useState('')
  const [inboxError, setInboxError] = useState('')
  const [sending, setSending] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const commands = useRef(session?.commands ?? new Map<string, { text: string; key: string }>())
  const log = useRef<HTMLDivElement>(null)
  const nearBottom = useRef(true)
  const typingStop = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const reading = useRef(new Set<string>())
  const active = useRef(id)
  active.current = id
  const draft = id ? (drafts[id] ?? '') : ''
  const [dismissedProduct, setDismissedProduct] = useState<string | null>(null)
  const pendingProduct = embedded && target?.product && dismissedProduct !== targetKey ? target.product : null
  const outgoingText = pendingProduct ? writeProductMessage(pendingProduct, draft.trim(), vi) : draft.trim()
  useEffect(() => {
    if (embedded && (id || seller || rfq)) return
    const controller = new AbortController()
    let running = false
    const load = async () => {
      if (running) return
      running = true
      try {
        const value = await supplierChatApi.list(page, controller.signal, debouncedSearch)
        if (!controller.signal.aborted) {
          setInbox(value)
          setInboxError('')
        }
      } catch (reason) {
        if (!controller.signal.aborted) setInboxError(supplierChatError(reason, vi))
      } finally {
        running = false
      }
    }
    void load()
    const timer = connected
      ? undefined
      : window.setInterval(() => {
          if (!document.hidden) void load()
        }, 8000)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [page, attempt, vi, embedded, id, seller, rfq, debouncedSearch, revision, connected])
  useEffect(() => {
    if (!(seller || rfq) || id || (seller && !base.startsWith('/buyer'))) return
    const controller = new AbortController()
    setError('')
    const start = rfq
      ? supplierChatApi.fromRfq(rfq, controller.signal)
      : supplierChatApi.start(seller!, controller.signal)
    void start
      .then((value) => {
        if (!controller.signal.aborted) {
          if (embedded) setOpened({ key: targetKey, id: value.id })
          else {
            void navigate(`${base}/${value.id}`, { replace: true })
            void supplierChatApi
              .list(1)
              .then(setInbox)
              .catch(() => {})
          }
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(supplierChatError(reason, vi))
      })
    return () => controller.abort()
  }, [seller, rfq, id, base, navigate, attempt, vi, embedded, targetKey])
  useEffect(() => {
    if (!id || !target?.product) return
    // Clear only the old automatically filled enquiry; keep anything the user wrote.
    setDrafts((current) => {
      const previous = readProductMessage(current[id] ?? '')
      return previous && previous.product.id === target.product?.id && !previous.caption
        ? { ...current, [id]: '' }
        : current
    })
  }, [id, target?.product?.id, target?.product?.name, vi])
  useEffect(() => {
    setThread(null)
    setError('')
    nearBottom.current = true
  }, [id])
  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    let running = false
    const load = async () => {
      if (running) return
      running = true
      try {
        const value = await supplierChatApi.get(id, controller.signal)
        if (!controller.signal.aborted)
          setThread((previous) =>
            previous?.id === value.id
              ? {
                  ...value,
                  hasMore: previous.hasMore,
                  messages: mergeMessages(previous.messages, value.messages),
                  ownReceipt: {
                    deliveredThrough: Math.max(
                      previous.ownReceipt?.deliveredThrough ?? 0,
                      value.ownReceipt?.deliveredThrough ?? 0,
                    ),
                    readThrough: Math.max(previous.ownReceipt?.readThrough ?? 0, value.ownReceipt?.readThrough ?? 0),
                  },
                  partnerReceipt: {
                    deliveredThrough: Math.max(
                      previous.partnerReceipt?.deliveredThrough ?? 0,
                      value.partnerReceipt?.deliveredThrough ?? 0,
                    ),
                    readThrough: Math.max(
                      previous.partnerReceipt?.readThrough ?? 0,
                      value.partnerReceipt?.readThrough ?? 0,
                    ),
                  },
                }
              : value,
          )
      } catch (reason) {
        if (!controller.signal.aborted) setError(supplierChatError(reason, vi))
      } finally {
        running = false
      }
    }
    void load()
    const timer = connected
      ? undefined
      : window.setInterval(() => {
          if (!document.hidden) void load()
        }, 8000)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [id, attempt, vi, revision, connected])
  useEffect(() => {
    if (id && activeView) return watch(id)
  }, [id, activeView, watch])
  useEffect(
    () => () => {
      clearTimeout(typingStop.current)
      if (id) type(id, false)
    },
    [id, activeView, type],
  )
  const partnerName = thread ? (thread.isBuyer ? thread.sellerName : thread.buyerName) : ''
  const newest = thread?.messages.at(-1)?.id
  useEffect(() => {
    if (log.current && nearBottom.current) log.current.scrollTop = log.current.scrollHeight
  }, [id, newest])
  useEffect(() => {
    if (!thread || !activeView) return
    const incoming = thread.messages
      .filter((message) => !message.isAutomatic && message.isBuyer !== thread.isBuyer)
      .at(-1)
    const acknowledge = async () => {
      if (
        !incoming ||
        document.hidden ||
        !document.hasFocus() ||
        !nearBottom.current ||
        reading.current.has(thread.id) ||
        incoming.id <= (thread.ownReceipt?.readThrough ?? 0)
      )
        return
      reading.current.add(thread.id)
      try {
        const receipt = await supplierChatApi.acknowledge(thread.id, incoming.id, true)
        setThread((previous) =>
          previous?.id === thread.id
            ? {
                ...previous,
                ownReceipt: {
                  deliveredThrough: Math.max(previous.ownReceipt?.deliveredThrough ?? 0, receipt.deliveredThrough),
                  readThrough: Math.max(previous.ownReceipt?.readThrough ?? 0, receipt.readThrough),
                },
              }
            : previous,
        )
      } catch {
        /* Do not claim a read until SQL confirms it. */
      } finally {
        reading.current.delete(thread.id)
      }
    }
    const onScroll = () => {
      const element = log.current
      nearBottom.current = !!element && element.scrollHeight - element.scrollTop - element.clientHeight < 32
      void acknowledge()
    }
    const frame = requestAnimationFrame(() => {
      void acknowledge()
    })
    const element = log.current
    element?.addEventListener('scroll', onScroll)
    window.addEventListener('focus', onScroll)
    document.addEventListener('visibilitychange', onScroll)
    return () => {
      cancelAnimationFrame(frame)
      element?.removeEventListener('scroll', onScroll)
      window.removeEventListener('focus', onScroll)
      document.removeEventListener('visibilitychange', onScroll)
    }
  }, [thread, activeView])
  const partnerTyping =
    !!id && connected && Object.entries(realtime.typing).some(([key, value]) => key.startsWith(`${id}:`) && value)
  async function older() {
    if (!thread || loadingOlder || !thread.messages.length) return
    setLoadingOlder(true)
    setError('')
    const threadId = thread.id
    const previousHeight = log.current?.scrollHeight ?? 0
    try {
      const value = await supplierChatApi.get(threadId, undefined, thread.messages[0].id)
      if (active.current !== threadId) return
      setThread((previous) =>
        previous?.id === threadId
          ? { ...previous, hasMore: value.hasMore, messages: mergeMessages(value.messages, previous.messages) }
          : previous,
      )
      requestAnimationFrame(() => {
        if (log.current) log.current.scrollTop += log.current.scrollHeight - previousHeight
      })
    } catch (reason) {
      if (active.current === threadId) setError(supplierChatError(reason, vi))
    } finally {
      setLoadingOlder(false)
    }
  }
  async function send() {
    const text = outgoingText
    if (!thread || !thread.canSend || !text || text.length > 3000 || sending) return
    const threadId = thread.id
    const sentTarget = targetKey
    setSending(true)
    setError('')
    clearTimeout(typingStop.current)
    type(threadId, false)
    nearBottom.current = true
    if (commands.current.get(threadId)?.text !== text) commands.current.set(threadId, { text, key: randomUuid() })
    try {
      const message = await supplierChatApi.send(threadId, text, commands.current.get(threadId)!.key)
      setThread((previous) =>
        previous?.id === threadId ? { ...previous, messages: mergeMessages(previous.messages, [message]) } : previous,
      )
      setDrafts((current) => ({ ...current, [threadId]: '' }))
      commands.current.delete(threadId)
      if (pendingProduct) setDismissedProduct(sentTarget)
      // Refresh the inbox without resetting the active conversation.
      if (!embedded)
        void supplierChatApi
          .list(page, undefined, debouncedSearch)
          .then(setInbox)
          .catch(() => {})
    } catch (reason) {
      if (active.current === threadId) setError(supplierChatError(reason, vi))
    } finally {
      setSending(false)
    }
  }
  return (
    <div
      className={`supplier-messages-page${embedded ? ' is-embedded' : ''}${id || seller || rfq ? ' has-conversation' : ''}`}
    >
      <header className="supplier-messages-title">
        <h1>
          <OverviewIcon name="chat" size={22} />
          {vi ? 'Trao đổi' : 'Messages'}
        </h1>
        <button type="button" onClick={() => setAttempt((current) => current + 1)} disabled={sending}>
          {vi ? 'Tải lại' : 'Refresh'}
        </button>
      </header>
      <div className="supplier-messages-layout">
        {(!embedded || (!id && !seller && !rfq)) && (
          <aside className="supplier-message-inbox" aria-label={vi ? 'Cuộc trao đổi' : 'Conversations'}>
            <header className="supplier-inbox-heading">
              <h2>{vi ? 'Tin nhắn' : 'Messages'}</h2>
              <span>{inbox?.totalCount ?? 0}</span>
            </header>
            <label className="supplier-inbox-search">
              <OverviewIcon name="search" size={18} />
              <input
                type="search"
                aria-label={vi ? 'Tìm hội thoại' : 'Search conversations'}
                placeholder={vi ? 'Tìm hội thoại' : 'Search conversations'}
                maxLength={200}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value)
                  setPage(1)
                }}
              />
            </label>
            {inboxError && <ToastNotice variant="error">{inboxError}</ToastNotice>}
            {!inbox && !inboxError && <p role="status">{vi ? 'Đang tải…' : 'Loading…'}</p>}
            {inbox?.items.map((item) => (
              <Link
                to={`${base}/${item.id}`}
                onClick={(event) => {
                  if (embedded) {
                    event.preventDefault()
                    setOpened({ key: targetKey, id: item.id })
                  }
                }}
                key={item.id}
                aria-current={id === item.id ? 'page' : undefined}
              >
                <span className="supplier-chat-avatar" data-tone={avatarTone(item.partnerName)} aria-hidden="true">
                  {initials(item.partnerName)}
                </span>
                <div className="supplier-inbox-copy">
                  <strong>{item.partnerName}</strong>
                  <span>
                    {readProductMessage(item.lastMessage)?.product.name ||
                      item.lastMessage ||
                      (vi ? 'Chưa có tin nhắn' : 'No messages yet')}
                  </span>
                </div>
                <time dateTime={item.updatedAt}>
                  {new Date(item.updatedAt).toLocaleDateString(vi ? 'vi-VN' : 'en-GB', {
                    day: '2-digit',
                    month: '2-digit',
                  })}
                </time>
              </Link>
            ))}
            {inbox && !inbox.items.length && (
              <p>
                {debouncedSearch
                  ? vi
                    ? 'Không tìm thấy hội thoại phù hợp.'
                    : 'No matching conversations.'
                  : vi
                    ? 'Chưa có cuộc trao đổi. Bạn có thể bắt đầu từ trang nhà cung cấp.'
                    : 'No conversations yet. Start from a supplier profile.'}
              </p>
            )}
            {inbox && inbox.totalCount > 20 && (
              <footer>
                <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>
                  {vi ? 'Trước' : 'Previous'}
                </button>
                <span>{page}</span>
                <button
                  type="button"
                  disabled={page * 20 >= inbox.totalCount}
                  onClick={() => setPage((current) => current + 1)}
                >
                  {vi ? 'Sau' : 'Next'}
                </button>
              </footer>
            )}
          </aside>
        )}
        {(!embedded || id || seller || rfq) && (
          <section className="supplier-message-thread" aria-label={vi ? 'Nội dung trao đổi' : 'Conversation'}>
            {thread ? (
              <>
                <header>
                  <button
                    type="button"
                    className="supplier-thread-back"
                    aria-label={vi ? 'Quay lại hội thoại' : 'Back to conversations'}
                    onClick={() => {
                      if (embedded) setOpened(null)
                      else void navigate(base)
                    }}
                  >
                    <OverviewIcon name="arrow" size={20} />
                  </button>
                  <span className="supplier-chat-avatar" data-tone={avatarTone(partnerName)} aria-hidden="true">
                    {initials(partnerName)}
                  </span>
                  <div className="supplier-thread-identity">
                    <strong>{partnerName}</strong>
                    <span>{thread.isBuyer ? (vi ? 'Nhà cung cấp' : 'Supplier') : vi ? 'Khách hàng' : 'Customer'}</span>
                    <span
                      className="supplier-thread-presence"
                      data-online={connected && realtime.presence[thread.id] === true}
                    >
                      {!connected || realtime.presence[thread.id] === undefined
                        ? vi
                          ? 'Đang kết nối…'
                          : 'Connecting…'
                        : realtime.presence[thread.id]
                          ? vi
                            ? 'Đang hoạt động'
                            : 'Online'
                          : vi
                            ? 'Ngoại tuyến'
                            : 'Offline'}
                    </span>
                  </div>
                  <Link className="supplier-thread-profile" to={`/suppliers/${thread.sellerId}`}>
                    <OverviewIcon name="briefcase" size={19} />
                    <span>{vi ? 'Gian hàng' : 'Storefront'}</span>
                  </Link>
                </header>
                <div
                  ref={log}
                  className="supplier-message-log"
                  role="log"
                  aria-live="polite"
                  aria-relevant="additions"
                  aria-label={vi ? 'Tin nhắn' : 'Messages'}
                >
                  {thread.hasMore && (
                    <button
                      type="button"
                      disabled={loadingOlder}
                      onClick={() => {
                        void older()
                      }}
                    >
                      {vi ? 'Tải tin nhắn trước' : 'Load earlier messages'}
                    </button>
                  )}
                  {thread.messages.map((message, index) => {
                    const own = message.isBuyer === thread.isBuyer
                    const date = new Date(message.createdAt)
                    const showDay =
                      index === 0 ||
                      new Date(thread.messages[index - 1].createdAt).toDateString() !== date.toDateString()
                    const previous = thread.messages[index - 1]
                    const sameSender =
                      !showDay &&
                      previous?.senderId === message.senderId &&
                      previous.isAutomatic === message.isAutomatic
                    const grouped =
                      sameSender && date.getTime() - new Date(previous.createdAt).getTime() < 5 * 60 * 1000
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
                          {!own && !sameSender && (
                            <strong className="supplier-message-author">{message.senderName}</strong>
                          )}
                          {message.isAutomatic && (
                            <span className="supplier-message-automatic">
                              {vi ? 'Tin nhắn tự động' : 'Automatic message'}
                            </span>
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
                            <ChatMessageTranslation
                              source={{ kind: 'chat', conversationId: thread.id, messageId: message.id }}
                              vi={vi}
                            />
                          )}
                          <time className="supplier-message-time" dateTime={message.createdAt}>
                            {date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })}
                            {own && !message.isAutomatic && (
                              <span className="supplier-message-receipt"> · {receipt}</span>
                            )}
                          </time>
                        </article>
                      </Fragment>
                    )
                  })}
                  {partnerTyping && (
                    <div className="supplier-message-typing" role="status">
                      <i />
                      <i />
                      <i />
                      <span>{vi ? 'Đang nhập…' : 'Typing…'}</span>
                    </div>
                  )}
                  {!thread.messages.length && (
                    <p className="supplier-message-empty">
                      {vi
                        ? 'Chào hỏi và trao đổi nhu cầu với đối tác tại đây.'
                        : 'Say hello and discuss your needs with your counterparty here.'}
                    </p>
                  )}
                </div>
                {!thread.canSend && (
                  <p role="status">
                    {vi
                      ? 'Nhà cung cấp hiện không nhận tin nhắn. Bạn vẫn có thể xem lịch sử.'
                      : 'This supplier is not accepting messages. Conversation history is still available.'}
                  </p>
                )}
                {!connected && (
                  <p className="supplier-message-connection" role="status">
                    {vi
                      ? 'Đang kết nối lại… Tin nhắn sẽ tự động đồng bộ.'
                      : 'Reconnecting… Messages will sync automatically.'}
                  </p>
                )}
                {error && <ToastNotice variant="error">{error}</ToastNotice>}
                <form
                  className="supplier-message-compose"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void send()
                  }}
                >
                  {pendingProduct && (
                    <section
                      className="supplier-product-pending"
                      aria-label={vi ? 'Sản phẩm đính kèm' : 'Attached product'}
                    >
                      <SupplierChatProduct product={pendingProduct} vi={vi} />
                      <button
                        type="button"
                        disabled={sending}
                        aria-label={vi ? 'Bỏ sản phẩm đính kèm' : 'Remove product attachment'}
                        onClick={() => setDismissedProduct(targetKey)}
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
                    maxLength={
                      pendingProduct ? Math.max(0, 3000 - writeProductMessage(pendingProduct, '', vi).length - 2) : 3000
                    }
                    placeholder={vi ? 'Nhập nội dung trao đổi…' : 'Write a message…'}
                    onChange={(event) => {
                      const value = event.target.value
                      setDrafts((current) => ({ ...current, [thread.id]: value }))
                      type(thread.id, !!value.trim())
                      clearTimeout(typingStop.current)
                      typingStop.current = setTimeout(() => type(thread.id, false), 3000)
                    }}
                    onBlur={() => {
                      clearTimeout(typingStop.current)
                      type(thread.id, false)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                        event.preventDefault()
                        void send()
                      }
                    }}
                  />
                  <div>
                    <span>
                      {draft.length
                        ? `${draft.length}/${pendingProduct ? Math.max(0, 3000 - writeProductMessage(pendingProduct, '', vi).length - 2) : 3000}`
                        : vi
                          ? 'Ctrl + Enter để gửi'
                          : 'Ctrl + Enter to send'}
                    </span>
                    <button
                      type="submit"
                      data-tone="primary"
                      disabled={!thread.canSend || sending || !outgoingText || outgoingText.length > 3000}
                    >
                      {sending ? (vi ? 'Đang gửi…' : 'Sending…') : vi ? 'Gửi' : 'Send'}
                      <OverviewIcon name="send" size={18} />
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div className="supplier-message-empty supplier-message-welcome">
                {!id && !seller && !rfq && (
                  <>
                    <span className="supplier-welcome-icon">
                      <OverviewIcon name="chat" size={48} />
                    </span>
                    <h2>{vi ? 'Chào mừng đến Trao đổi' : 'Welcome to Messages'}</h2>
                  </>
                )}
                {error ? (
                  <>
                    <ToastNotice variant="error">{error}</ToastNotice>
                    <button type="button" onClick={() => setAttempt((current) => current + 1)}>
                      {vi ? 'Thử lại' : 'Retry'}
                    </button>
                  </>
                ) : (
                  <p role="status">
                    {id || seller || rfq
                      ? vi
                        ? 'Đang mở cuộc trao đổi…'
                        : 'Opening conversation…'
                      : vi
                        ? 'Chọn một cuộc trao đổi để xem tin nhắn.'
                        : 'Select a conversation to view messages.'}
                  </p>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  )
}
