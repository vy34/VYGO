import { useState } from 'react'
import { Link } from 'react-router'
import type { SalesDoc, SalesFlow } from '../api/salesTypes'
import { salesApi } from '../api/salesApi'
import { kindLabel, salesError, stateLabel } from '../model/salesLabels'
import GoodsReceiptDialog from './GoodsReceiptDialog'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'

export default function OrderFulfillment({
  doc,
  flow,
  base,
  vi,
  onChange,
}: {
  doc: SalesDoc
  flow: SalesFlow
  base: string
  vi: boolean
  onChange: (value: SalesDoc) => void
}) {
  const [receiving, setReceiving] = useState<SalesDoc | null>(null)
  const [error, setError] = useState('')
  const deliveries = flow.documents.filter((d) => d.kind === 'Delivery')
  const returns = flow.documents.filter((d) => d.kind === 'Return')
  const cash = flow.documents.filter((d) => ['Payment', 'Advance', 'Refund'].includes(d.kind))
  const money = (amount: number) =>
    new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: doc.currency }).format(amount)
  const actions = (item: SalesDoc) => (
    <>
      {item.allowedActions.includes('AcknowledgeDelivery') && (
        <button type="button" data-tone="primary" onClick={() => setReceiving(item)}>
          {vi ? 'Xác nhận nhận hàng' : 'Receive goods'}
        </button>
      )}
      {item.allowedActions.includes('Create:Return') && (
        <Link to={`${base}?source=${item.id}&kind=Return`}>{vi ? 'Yêu cầu trả hàng' : 'Request return'}</Link>
      )}
      {item.allowedActions.includes('Create:Inspection') && (
        <Link to={`${base}?source=${item.id}&kind=Inspection`}>{vi ? 'Kiểm hàng' : 'Inspect goods'}</Link>
      )}
      {item.allowedActions.includes('Create:Refund') && (
        <Link to={`${base}?source=${item.id}&kind=Refund`}>{vi ? 'Hoàn tiền' : 'Refund'}</Link>
      )}
    </>
  )
  return (
    <section className="order-fulfillment">
      <h4>{vi ? 'Giao nhận & xử lý phát sinh' : 'Shipments & exceptions'}</h4>
      {error && <ToastNotice variant="error">{error}</ToastNotice>}
      {deliveries.length === 0 && <p>{vi ? 'Chưa có đợt giao hàng.' : 'No shipments yet.'}</p>}
      {deliveries.map((delivery) => (
        <article className="order-shipment" key={delivery.id}>
          <header>
            <Link to={`${base}/${delivery.id}`}>{delivery.number}</Link>
            <strong>
              {delivery.state === 'Draft'
                ? vi
                  ? 'Đang chuẩn bị'
                  : 'Preparing'
                : delivery.lines.every((l) => l.received >= l.quantity)
                  ? vi
                    ? 'Đã nhận đủ'
                    : 'Received in full'
                  : vi
                    ? 'Chờ nhận / Nhận một phần'
                    : 'Awaiting / partial receipt'}
            </strong>
          </header>
          <p>{delivery.lines.map((l) => `${l.name}: ${l.received}/${l.quantity} ${l.unit}`).join(' · ')}</p>
          <div className="order-inline-actions">
            {actions(delivery)}
            {!doc.isBuyer && delivery.state === 'Draft' && (
              <Link to={`${base}/${delivery.id}?edit=1`}>{vi ? 'Tiếp tục chuẩn bị giao' : 'Continue preparing'}</Link>
            )}
          </div>
          {flow.documents
            .filter((d) => d.sourceId === delivery.id && d.kind === 'Receipt')
            .map((receipt) => (
              <div className="order-inline-actions" key={receipt.id}>
                <Link to={`${base}/${receipt.id}`}>{receipt.number}</Link>
                {actions(receipt)}
              </div>
            ))}
        </article>
      ))}
      {(cash.length > 0 || returns.length > 0) && (
        <details open>
          <summary>{vi ? 'Các khoản tiền & yêu cầu trả hàng' : 'Payments & return requests'}</summary>
          {[...cash, ...returns].map((item) => (
            <article className="order-shipment" key={item.id}>
              <header>
                <Link to={`${base}/${item.id}`}>{item.number}</Link>
                <strong>
                  {kindLabel(item.kind, vi)} · {stateLabel(item.state, vi)}
                </strong>
                <span>
                  {money(['Payment', 'Advance', 'Refund'].includes(item.kind) ? item.paidAmount : item.total)}
                </span>
              </header>
              {item.kind === 'Return' && (
                <p>
                  {item.returnTreatment === 'Replacement'
                    ? vi
                      ? 'Đổi hàng: giữ nghĩa vụ thanh toán, giao thay thế sau khi xác nhận hàng trả.'
                      : 'Exchange: payment obligations remain; ship replacements after the return is confirmed.'
                    : vi
                      ? 'Trả hàng: giảm số tiền phải trả; khoản thu dư cần hoàn riêng.'
                      : 'Return: reduce the amount owed; refund overpayments separately.'}
                </p>
              )}
              <div className="order-inline-actions">
                {actions(item)}
                {item.allowedActions.some((a) => ['Confirm', 'SubmitPayment', 'SubmitDocument'].includes(a)) && (
                  <Link to={`${base}/${item.id}`}>{vi ? 'Kiểm tra & xử lý' : 'Review & process'}</Link>
                )}
              </div>
            </article>
          ))}
        </details>
      )}
      {receiving && (
        <GoodsReceiptDialog
          delivery={receiving}
          vi={vi}
          onClose={() => setReceiving(null)}
          onReceived={() => {
            setReceiving(null)
            void salesApi
              .get(doc.id)
              .then(onChange)
              .catch((e) => setError(salesError(e, vi)))
          }}
        />
      )}
    </section>
  )
}
