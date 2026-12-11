import { Link } from 'react-router'
import type { SalesDoc, SalesKind } from '../api/salesTypes'

type Props = {
  doc: SalesDoc | null
  currentKind: SalesKind
  editing: boolean
  base: string
  vi: boolean
  deliveryPaymentBlocked: boolean
}

/** Status notices shown above a sales document form. */
export default function SalesDocumentNotices({ doc, currentKind, editing, base, vi, deliveryPaymentBlocked }: Props) {
  return (
    <>
      {deliveryPaymentBlocked && (
        <p className="sales-notice">
          {vi
            ? 'Chưa được xác nhận giao: cần nhận đủ khoản cọc / trả trước. '
            : 'Shipment cannot be confirmed until the required advance is received. '}
          <Link to={`${base}/${doc?.sourceId}`}>
            {vi ? 'Mở đơn để đối soát tiền cọc' : 'Open order to review advance'}
          </Link>
        </p>
      )}
      {!editing && doc?.rfqChanged && (
        <p className="sales-notice">
          {vi
            ? 'Yêu cầu báo giá đã được Buyer điều chỉnh. Báo giá này theo phiên bản cũ; cần tạo bản sửa đổi trước khi duyệt, phát hành hoặc chấp nhận.'
            : 'The buyer amended the RFQ. This quotation is based on an older revision; create a revised quotation before submitting, publishing or accepting it.'}
        </p>
      )}
      {!editing && doc?.kind === 'Order' && doc.isBuyer && doc.completedAt && (
        <div className="sales-toolbar">
          {doc.lines
            .filter((l) => l.productId && l.accepted > 0)
            .map((l) => (
              <Link key={l.id} to={`/products/${l.productId}#product-reviews`}>
                {vi ? 'Đánh giá sản phẩm' : 'Review product'}: {l.name}
              </Link>
            ))}
        </div>
      )}
      {currentKind === 'Issue' && (
        <p className="sales-notice">
          {vi
            ? 'Chứng từ tham chiếu: nhập nguồn và số chứng từ thực tế để đối soát giao nhận.'
            : 'Reference document: record the actual issuer and reference for fulfillment reconciliation.'}
        </p>
      )}
    </>
  )
}
