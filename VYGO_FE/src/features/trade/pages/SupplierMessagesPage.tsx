import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { supplierChatApi, supplierChatError } from '../api/supplierChatApi'
import type { SupplierConversation, SupplierConversationPage, SupplierChatTarget } from '../api/supplierChatApi'
import { useAuth } from '../../auth/providers/AuthProvider'
import { readProductMessage, writeProductMessage } from '../components/SupplierChatProduct'
import { useChatRealtime } from '../components/SupplierChatRealtime'
import SupplierChatInbox from '../components/SupplierChatInbox'
import SupplierThreadHeader from '../components/SupplierThreadHeader'
import SupplierChatMessageItem from '../components/SupplierChatMessageItem'
import SupplierChatComposer from '../components/SupplierChatComposer'
import { useChatReadReceipts } from '../hooks/useChatReadReceipts'
import { CHAT_POLL_MS, MAX_CHAT_MESSAGE, mergeConversation, mergeMessages } from '../model/supplierChatView'
import '../styles/supplier-messages.css'

/** Typing indicator is cleared after this long without input. */
const TYPING_IDLE_MS = 3000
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
        }, CHAT_POLL_MS)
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
          setThread((previous) => (previous?.id === value.id ? mergeConversation(previous, value) : value))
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
        }, CHAT_POLL_MS)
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
  useChatReadReceipts(thread, activeView, log, nearBottom, setThread)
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
    if (!thread || !thread.canSend || !text || text.length > MAX_CHAT_MESSAGE || sending) return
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
          <SupplierChatInbox
            inbox={inbox}
            inboxError={inboxError}
            search={search}
            debouncedSearch={debouncedSearch}
            page={page}
            setPage={setPage}
            base={base}
            activeId={id}
            embedded={embedded}
            vi={vi}
            onSearch={(value) => {
              setSearch(value)
              setPage(1)
            }}
            onOpen={(itemId) => setOpened({ key: targetKey, id: itemId })}
          />
        )}
        {(!embedded || id || seller || rfq) && (
          <section className="supplier-message-thread" aria-label={vi ? 'Nội dung trao đổi' : 'Conversation'}>
            {thread ? (
              <>
                <SupplierThreadHeader
                  thread={thread}
                  partnerName={partnerName}
                  connected={connected}
                  presence={realtime.presence}
                  vi={vi}
                  onBack={() => {
                    if (embedded) setOpened(null)
                    else void navigate(base)
                  }}
                />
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
                  {thread.messages.map((message, index) => (
                    <SupplierChatMessageItem
                      key={message.id}
                      message={message}
                      previous={thread.messages[index - 1]}
                      thread={thread}
                      vi={vi}
                    />
                  ))}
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
                      ? 'Hiện chưa thể gửi tin nhắn trong cuộc trao đổi này. Bạn vẫn có thể xem lịch sử.'
                      : 'Messaging is currently unavailable in this conversation. You can still view its history.'}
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
                <SupplierChatComposer
                  thread={thread}
                  draft={draft}
                  pendingProduct={pendingProduct}
                  outgoingText={outgoingText}
                  sending={sending}
                  embedded={embedded}
                  vi={vi}
                  onDraftChange={(value) => {
                    setDrafts((current) => ({ ...current, [thread.id]: value }))
                    type(thread.id, !!value.trim())
                    clearTimeout(typingStop.current)
                    typingStop.current = setTimeout(() => type(thread.id, false), TYPING_IDLE_MS)
                  }}
                  onStopTyping={() => {
                    clearTimeout(typingStop.current)
                    type(thread.id, false)
                  }}
                  onSend={() => {
                    void send()
                  }}
                  onDismissProduct={() => setDismissedProduct(targetKey)}
                />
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
