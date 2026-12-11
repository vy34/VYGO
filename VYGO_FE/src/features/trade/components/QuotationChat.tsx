import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { SalesDoc } from '../api/salesTypes'
import { salesApi } from '../api/salesApi'
import { salesError } from '../model/salesLabels'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import ChatMessageTranslation from './ChatMessageTranslation'
import { ApiError } from '../../../shared/api/client'
import '../styles/quotation-chat.css'

export default function QuotationChat({
  doc,
  vi,
  onChange,
}: {
  doc: SalesDoc
  vi: boolean
  onChange: (value: SalesDoc) => void
}) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const command = useRef<{ text: string; key: string; document: SalesDoc } | null>(null)
  const messages = doc.events.filter((event) => event.action === 'Message')
  const canChat =
    doc.allowedActions.includes('Message') && !['Draft', 'PendingApproval', 'Approved'].includes(doc.state)
  const partner = doc.isBuyer ? doc.sellerName : doc.buyerName
  useEffect(() => {
    if (!canChat || sending) return
    const controller = new AbortController()
    let running = false
    const refresh = async () => {
      if (running || document.hidden) return
      running = true
      try {
        const value = await salesApi.get(doc.id, controller.signal)
        if (!controller.signal.aborted) onChange(value)
      } catch {
        /* Keep the conversation visible during a temporary polling failure. */
      } finally {
        running = false
      }
    }
    const timer = window.setInterval(() => {
      void refresh()
    }, 8000)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [doc.id, canChat, onChange, sending])
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [messages.length])
  async function refresh() {
    setRefreshing(true)
    setError('')
    try {
      onChange(await salesApi.get(doc.id))
    } catch (reason) {
      setError(salesError(reason, vi))
    } finally {
      setRefreshing(false)
    }
  }
  async function send(event?: FormEvent) {
    event?.preventDefault()
    const message = text.trim()
    if (!message || message.length > 3000 || sending || !canChat) return
    setSending(true)
    setError('')
    try {
      if (command.current?.text !== message)
        command.current = { text: message, key: randomUuid(), document: await salesApi.get(doc.id) }
      // Retain the exact request after a lost response so retries cannot duplicate a message.
      const value = await salesApi.act(command.current.document, 'Message', message, command.current.key)
      onChange(value)
      setText('')
      command.current = null
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === 'REQUEST_CHANGED') command.current = null
      setError(salesError(reason, vi))
    } finally {
      setSending(false)
    }
  }
  return (
    <section
      className="sales-tab-content quotation-chat"
      aria-label={vi ? 'Trao đổi về báo giá' : 'Quotation conversation'}
    >
      <header className="quotation-chat-heading">
        <div>
          <strong>{partner}</strong>
          <span>
            {vi ? 'Trao đổi về báo giá' : 'Conversation about'} {doc.number}
          </span>
        </div>
        <button
          type="button"
          disabled={refreshing || sending}
          onClick={() => {
            void refresh()
          }}
        >
          <OverviewIcon name="refresh" size={15} />
          {vi ? 'Tải lại' : 'Refresh'}
        </button>
      </header>
      <div
        ref={list}
        className="quotation-chat-messages"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label={vi ? 'Tin nhắn' : 'Messages'}
      >
        {messages.length ? (
          messages.map((message, index) => {
            const buyer = message.actorId === doc.buyerId
            const own = buyer === doc.isBuyer
            return (
              <article
                key={`${message.createdAt}-${index}`}
                className={`quotation-chat-message${own ? ' is-own' : ''}`}
              >
                <div className="quotation-chat-meta">
                  <strong>{buyer ? doc.buyerName : doc.sellerName}</strong>
                  <time dateTime={message.createdAt}>
                    {new Date(message.createdAt).toLocaleString(vi ? 'vi-VN' : 'en-GB', { hour12: false })}
                  </time>
                </div>
                <p>{message.message}</p>
                {!own && message.id && message.message.trim() && (
                  <ChatMessageTranslation
                    source={{ kind: 'document', documentId: doc.id, eventId: message.id }}
                    vi={vi}
                  />
                )}
              </article>
            )
          })
        ) : (
          <p className="quotation-chat-empty">
            {canChat
              ? vi
                ? 'Chưa có tin nhắn. Bắt đầu trao đổi với đối tác tại đây.'
                : 'No messages yet. Start a conversation with your counterparty here.'
              : vi
                ? 'Gửi báo giá cho khách hàng để bắt đầu trao đổi.'
                : 'Send the quotation to start a conversation.'}
          </p>
        )}
      </div>
      {error && <ToastNotice variant="error">{error}</ToastNotice>}
      <div className="quotation-chat-compose">
        <label htmlFor="quotation-chat-message">{vi ? 'Tin nhắn' : 'Message'}</label>
        <textarea
          id="quotation-chat-message"
          data-field-size="text"
          value={text}
          disabled={!canChat || sending}
          maxLength={3000}
          placeholder={vi ? 'Nhập tin nhắn cho đối tác…' : 'Write a message to your counterparty…'}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              void send()
            }
          }}
        />
        <div>
          <span>{text.length}/3000</span>
          <button
            type="button"
            data-tone="primary"
            disabled={!canChat || sending || !text.trim()}
            onClick={() => {
              void send()
            }}
          >
            {sending ? (vi ? 'Đang gửi…' : 'Sending…') : vi ? 'Gửi tin nhắn' : 'Send message'}
          </button>
        </div>
      </div>
    </section>
  )
}
