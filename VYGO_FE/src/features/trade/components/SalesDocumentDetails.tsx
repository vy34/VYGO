import { Link } from 'react-router'
import { stateLabel } from '../model/salesLabels'
import type { SalesDoc, SalesKind } from '../api/salesTypes'
import { contractExpired } from '../model/contractValidity'
import { orderStatusLabel } from '../model/orderStatus'
import { paymentStatusLabel } from '../model/paymentStatus'
import { shipmentDateLabel } from '../model/shipmentDeadline'

type Props = {
  vi: boolean
  locale: string
  base: string
  doc: SalesDoc
  currentKind: SalesKind
}

/** Read-only header details of an issued sales document. */
export default function SalesDocumentDetails({ vi, locale, base, doc, currentKind }: Props) {
  return (
    <>
      <div>
        <span>{vi ? 'Bên mua' : 'Buyer'}</span>
        <strong>{doc.buyerName}</strong>
      </div>
      <div>
        <span>{vi ? 'Bên bán' : 'Seller'}</span>
        <strong>{doc.sellerName}</strong>
      </div>
      {doc.paymentDate && (
        <div>
          <span>{vi ? 'Ngày chuyển / nhận tiền' : 'Transfer / receipt date'}</span>
          <strong>{new Date(`${doc.paymentDate}T00:00:00`).toLocaleDateString(locale)}</strong>
        </div>
      )}
      {doc.goodsReceivedOn && (
        <div>
          <span>{vi ? 'Đã nhận hàng ngày' : 'Goods received on'}</span>
          <strong>{new Date(`${doc.goodsReceivedOn}T00:00:00`).toLocaleDateString(locale)}</strong>
        </div>
      )}
      {doc.shipment && (
        <div data-field-size="standard">
          <span>{vi ? 'Ngày bàn giao thực tế' : 'Actual shipment date'}</span>
          <strong>
            {shipmentDateLabel(doc.shipment.shippedOn, vi)}
            {doc.shipment.isLate && (
              <span className="order-deadline-status" data-overdue="true">
                {' · '}
                {vi ? 'Giao trễ hạn' : 'Shipped late'}
              </span>
            )}
          </strong>
        </div>
      )}
      {(doc.paymentSource === 'SePayBankHub' || doc.paymentSource === 'SePayWebhooks') && (
        <div>
          <span>{vi ? 'Nguồn thanh toán' : 'Payment source'}</span>
          <strong>
            {vi ? 'Ngân hàng xác nhận tự động' : 'Automatically confirmed by bank'} ·{' '}
            {doc.paymentSource === 'SePayWebhooks' ? 'SePay Webhooks' : 'SePay Bank Hub'}
          </strong>
        </div>
      )}
      {doc.paymentSource === 'UserRecorded' && (
        <div>
          <span>{vi ? 'Nguồn thanh toán' : 'Payment source'}</span>
          <strong>{vi ? 'Người dùng ghi nhận · Xác nhận thủ công' : 'User recorded · Manual confirmation'}</strong>
        </div>
      )}
      <div>
        <span>{vi ? 'Ngày lập' : 'Created'}</span>
        <strong>{new Date(doc.createdAt).toLocaleString(locale)}</strong>
      </div>
      <div>
        <span>{vi ? 'Trạng thái' : 'Status'}</span>
        <strong>
          {doc.kind === 'Payment'
            ? paymentStatusLabel(
                doc.state,
                vi,
                doc.events.some((event) => event.action === 'Create' && event.actorId !== doc.buyerId),
              )
            : contractExpired(doc)
              ? vi
                ? 'Hết hiệu lực'
                : 'Expired'
              : (orderStatusLabel(doc, vi) ?? stateLabel(doc.state, vi))}
          {doc.workflowStatus !== 'OnHold' && doc.holds.some((h) => h.active)
            ? vi
              ? ' · Đang treo'
              : ' · On hold'
            : ''}
        </strong>
      </div>
      {currentKind === 'Contract' && (
        <>
          <div>
            <span>{vi ? 'Số hợp đồng VYGO' : 'VYGO contract number'}</span>
            <strong>{doc.number}</strong>
          </div>
          <div>
            <span>{vi ? 'Diễn giải hợp đồng' : 'Contract description'}</span>
            <strong>{doc.notes || ''}</strong>
          </div>
          <div>
            <span>{vi ? 'Ngày hiệu lực' : 'Effective from'}</span>
            <strong>
              {doc.effectiveFrom
                ? new Date(`${doc.effectiveFrom}T00:00:00`).toLocaleDateString(locale)
                : vi
                  ? 'Chưa khai báo'
                  : 'Not specified'}
            </strong>
          </div>
          <div>
            <span>{vi ? 'Ngày hết hiệu lực' : 'Effective until'}</span>
            <strong>
              {doc.effectiveUntil
                ? new Date(`${doc.effectiveUntil}T00:00:00`).toLocaleDateString(locale)
                : doc.effectiveFrom
                  ? vi
                    ? 'Không xác định thời hạn'
                    : 'Open-ended'
                  : vi
                    ? 'Chưa khai báo'
                    : 'Not specified'}
            </strong>
          </div>
        </>
      )}
      {currentKind !== 'Contract' && (
        <div>
          <span>{vi ? 'Hạn xác nhận điều kiện' : 'Terms confirmation deadline'}</span>
          <strong>{doc.validUntil ? new Date(doc.validUntil).toLocaleString(locale) : ''}</strong>
        </div>
      )}
      <div>
        <span>{vi ? 'Thanh toán' : 'Payment terms'}</span>
        <strong>{doc.paymentTerms || ''}</strong>
      </div>
      {doc.currency !== 'VND' && (
        <div>
          <span>{vi ? 'Tỷ giá tham chiếu' : 'Reference FX rate'}</span>
          <strong>
            {doc.exchangeRate ?? ''} VND / {doc.currency} · {doc.exchangeRateDate ?? ''} · {doc.exchangeRateSource}
          </strong>
        </div>
      )}
      <div>
        <span>{vi ? 'Giao dịch / Tiền tệ' : 'Market / Currency'}</span>
        <strong>
          {doc.market === 'Domestic' ? (vi ? 'Nội địa' : 'Domestic') : vi ? 'Quốc tế' : 'International'} ·{' '}
          {doc.currency}
        </strong>
      </div>
      <div>
        <span>{vi ? 'Chứng từ nguồn' : 'Source'}</span>
        {doc.sourceId ? (
          <Link to={`${base}/${doc.sourceId}`}>{vi ? 'Xem chứng từ nguồn' : 'View source'}</Link>
        ) : (
          <Link to={`${base.replace('/sales', '/requests')}/${doc.rfqId}`}>RFQ</Link>
        )}
      </div>
    </>
  )
}
