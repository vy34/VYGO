import type { SalesDoc } from '../api/salesApi'
import { Link } from 'react-router'
import { orderProgressLabel } from '../model/orderStatus'
import { shipmentDateLabel } from '../model/shipmentDeadline'

export default function OrderSummary({ doc, base, vi }: { doc: SalesDoc; base: string; vi: boolean }) {
  const locale = vi ? 'vi-VN' : 'en-GB'
  const date = (value: string | null) => (value ? new Date(value).toLocaleString(locale) : '')
  const deadlineStatus = doc.operations?.shipmentDeadlineStatus
  const agreedOn = doc.deliveryMode ? doc.officialDeliveryOn : doc.shipByOn
  const awaitingReceipt = (doc.operations?.fulfillment ?? doc.workflowStatus) === 'AwaitingReceipt'
  const receiveByOn = doc.operations?.deliveryTiming?.receiveByOn
  const overdueItems = doc.guidance?.tasks
    .filter((task) => task.code === 'UNFULFILLED_QUANTITY' && task.quantity && task.quantity > 0)
    .map((task) => `${task.quantity?.toLocaleString(locale)} ${task.unit ?? ''} ${task.item ?? ''}`.trim())
    .join(' · ')
  const settlement =
    doc.workflowStatus === 'Completed'
      ? vi
        ? 'Đã tất toán'
        : 'Settled'
      : doc.workflowStatus === 'AwaitingCommissionConfirmation'
        ? vi
          ? 'Chờ VYGO xác nhận'
          : 'Awaiting VYGO confirmation'
        : doc.workflowStatus === 'AwaitingCommissionPolicy'
          ? vi
            ? 'Chờ chính sách hoa hồng'
            : 'Awaiting commission policy'
          : `${vi ? 'Còn nợ hoa hồng' : 'Commission outstanding'} ${new Intl.NumberFormat(locale, { style: 'currency', currency: doc.currency }).format(doc.commissionOutstanding ?? 0)}`
  return (
    <>
      <div data-field-size="text">
        <span>{vi ? 'Bên mua' : 'Buyer'}</span>
        <strong>{doc.buyerName}</strong>
      </div>
      <div data-field-size="text">
        <span>{vi ? 'Bên bán' : 'Seller'}</span>
        <strong>{doc.sellerName}</strong>
      </div>
      <div data-field-size="standard">
        <span>{vi ? 'Loại giao dịch' : 'Market'}</span>
        <strong>{doc.market === 'Domestic' ? (vi ? 'Nội địa' : 'Domestic') : vi ? 'Quốc tế' : 'International'}</strong>
      </div>
      <div data-field-size="short">
        <span>{vi ? 'Tiền tệ' : 'Currency'}</span>
        <strong>{doc.currency}</strong>
      </div>
      {doc.completedAt && (
        <>
          <div data-field-size="standard">
            <span>{vi ? 'Giao dịch hoàn thành' : 'Trade completed'}</span>
            <strong>{date(doc.completedAt)}</strong>
          </div>
          {!doc.isBuyer && (
            <div data-field-size="standard">
              <span>{vi ? 'Tất toán đơn hàng' : 'Order settlement'}</span>
              <strong>{settlement}</strong>
            </div>
          )}
        </>
      )}
      <div data-field-size="standard">
        <span>{vi ? 'Hạn xác nhận điều kiện' : 'Terms confirmation deadline'}</span>
        <strong>{date(doc.validUntil)}</strong>
      </div>
      {doc.deliveryMode && doc.requestedDeliveryOn && (
        <div data-field-size="standard">
          <span>{vi ? 'Ngày bàn giao mong muốn' : 'Requested delivery date'}</span>
          <strong>{shipmentDateLabel(doc.requestedDeliveryOn, vi)}</strong>
        </div>
      )}
      {doc.deliveryMode && doc.proposedDeliveryOn && (
        <div data-field-size="standard">
          <span>{vi ? 'Ngày bên bán đề xuất' : 'Seller’s proposed date'}</span>
          <strong>{shipmentDateLabel(doc.proposedDeliveryOn, vi)}</strong>
        </div>
      )}
      {(agreedOn || deadlineStatus) && (
        <div data-field-size="standard">
          <span>
            {doc.deliveryMode
              ? vi
                ? 'Ngày hẹn bàn giao'
                : 'Agreed delivery date'
              : vi
                ? 'Hạn bàn giao'
                : 'Ship by'}
          </span>
          <strong>
            {agreedOn && shipmentDateLabel(agreedOn, vi)}
            {deadlineStatus && (
              <span className="order-deadline-status" data-overdue={deadlineStatus === 'ShipmentOverdue'}>
                {agreedOn && ' · '}
                {orderProgressLabel(deadlineStatus, vi)}
                {deadlineStatus === 'ShipmentOverdue' && overdueItems && ` · ${overdueItems}`}
              </span>
            )}
          </strong>
        </div>
      )}
      {awaitingReceipt && (
        <div data-field-size="standard">
          <span>{vi ? 'Trạng thái giao nhận' : 'Delivery status'}</span>
          <strong>{orderProgressLabel('AwaitingReceipt', vi)}</strong>
        </div>
      )}
      {doc.actualDeliveryOn && (
        <div data-field-size="short">
          <span>{vi ? 'Ngày nhận hàng cuối' : 'Last receipt date'}</span>
          <strong>{shipmentDateLabel(doc.actualDeliveryOn, vi)}</strong>
        </div>
      )}
      {doc.operations?.receiptOverdue && receiveByOn && (
        <div data-field-size="standard">
          <span>{vi ? 'Ngày cần hàng' : 'Required date'}</span>
          <strong>
            {shipmentDateLabel(receiveByOn, vi)}
            <span className="order-deadline-status" data-overdue="true">
              {' '}
              · {orderProgressLabel('ReceiptOverdue', vi)}
            </span>
          </strong>
        </div>
      )}
      <div data-field-size="standard">
        <span>{vi ? 'Điều kiện thanh toán' : 'Payment terms'}</span>
        <strong>{doc.paymentTerms || ''}</strong>
      </div>
      {doc.operations?.payment === 'Paid' &&
        (deadlineStatus === 'ShipmentOverdue' || doc.operations.shipmentCancellation) && (
          <div data-field-size="standard">
            <span>{vi ? 'Trạng thái thanh toán' : 'Payment status'}</span>
            <strong>{vi ? 'Đã thanh toán đủ' : 'Paid in full'}</strong>
          </div>
        )}
      {doc.currency !== 'VND' && (
        <>
          <div data-field-size="short">
            <span>{vi ? 'Tỷ giá VND / 1 ngoại tệ' : 'VND per currency unit'}</span>
            <strong>{doc.exchangeRate?.toLocaleString(locale) ?? ''}</strong>
          </div>
          <div data-field-size="short">
            <span>{vi ? 'Ngày tỷ giá' : 'Rate date'}</span>
            <strong>
              {doc.exchangeRateDate ? new Date(`${doc.exchangeRateDate}T00:00:00`).toLocaleDateString(locale) : ''}
            </strong>
          </div>
          <div data-field-size="text">
            <span>{vi ? 'Nguồn tỷ giá tham chiếu' : 'Reference rate source'}</span>
            <strong>{doc.exchangeRateSource || ''}</strong>
          </div>
        </>
      )}
      <div data-field-size="code">
        <span>{vi ? 'Số tham chiếu ERP / ngân hàng' : 'ERP / bank reference'}</span>
        <strong>{doc.externalReference || ''}</strong>
      </div>
      <div data-field-size="text">
        <span>{vi ? 'Đơn vị phát hành / nguồn xác nhận' : 'Issuer / confirmation source'}</span>
        <strong>{doc.issuer || ''}</strong>
      </div>
      <div data-field-size="standard">
        <span>{vi ? 'Chứng từ nguồn' : 'Source'}</span>
        <strong>
          {doc.sources?.length ? (
            doc.sources.map((source, index) => (
              <span key={source.id}>
                {index > 0 && ', '}
                <Link to={`${base}/${source.id}`}>{source.number}</Link>
              </span>
            ))
          ) : doc.sourceId ? (
            <Link to={`${base}/${doc.sourceId}`}>{vi ? 'Xem chứng từ nguồn' : 'View source'}</Link>
          ) : (
            <Link to={`${base.replace('/sales', '/requests')}/${doc.rfqId}`}>RFQ</Link>
          )}
        </strong>
      </div>
    </>
  )
}
