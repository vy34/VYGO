import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { marketplaceApi } from '../api/marketplaceApi'
import type { ShipmentCancellationSupport } from '../api/salesOrderTypes'
import { salesError } from '../model/salesLabels'

export default function ShipmentCancellationSupportPanel({
  orderId,
  support,
  vi,
  onReply,
}: {
  orderId: string
  support: ShipmentCancellationSupport
  vi: boolean
  onReply: (support: ShipmentCancellationSupport) => void
}) {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const command = useRef({ message: '', key: '' })
  const submittedMessage = message.trim()
  async function reply(event: FormEvent) {
    event.preventDefault()
    if (busy || !support.awaitingResponse || submittedMessage.length < 3) return
    if (command.current.message !== submittedMessage) command.current = { message: submittedMessage, key: randomUuid() }
    setBusy(true)
    setError('')
    try {
      onReply(
        await marketplaceApi.replyToShipmentCancellation(orderId, support.id, submittedMessage, command.current.key),
      )
    } catch (cause) {
      setError(salesError(cause, vi))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      className="sales-tab-content"
      aria-label={vi ? 'Hỗ trợ yêu cầu hủy phần chưa giao' : 'Cancellation support'}
    >
      <h3>{vi ? 'Hỗ trợ yêu cầu hủy phần chưa giao' : 'Cancellation support'}</h3>
      <p>
        {vi ? 'Bên mua gửi yêu cầu lúc' : 'Buyer requested support at'}{' '}
        <time dateTime={support.requestedAt}>
          {new Date(support.requestedAt).toLocaleString(vi ? 'vi-VN' : 'en-GB')}
        </time>
      </p>
      <p>{support.reason}</p>
      {error && <ToastNotice variant="error">{error}</ToastNotice>}
      {support.awaitingResponse ? (
        <form className="sales-action-box" onSubmit={reply}>
          <label data-field-size="text">
            <span>{vi ? 'Phản hồi cho bên mua và bên bán' : 'Reply to the buyer and seller'}</span>
            <textarea
              required
              minLength={3}
              maxLength={3000}
              rows={3}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
          </label>
          <button type="submit" data-tone="primary" disabled={busy || submittedMessage.length < 3}>
            {vi ? 'Gửi phản hồi' : 'Send response'}
          </button>
        </form>
      ) : support.response ? (
        <p>
          <strong>{vi ? 'Phản hồi của VYGO' : 'VYGO’s response'}</strong> · {support.response}
        </p>
      ) : (
        <p>{vi ? 'Yêu cầu hỗ trợ đã kết thúc.' : 'This support request has ended.'}</p>
      )}
    </section>
  )
}
