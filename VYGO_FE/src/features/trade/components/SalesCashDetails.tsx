import type { SalesDoc, SalesKind } from '../api/salesTypes'

function recordTitle(kind: SalesKind, vi: boolean) {
  if (kind === 'Advance') return vi ? 'Ghi nhận tiền cọc / Trả trước' : 'Record deposit / advance'
  if (kind === 'Refund') return vi ? 'Ghi nhận hoàn tiền' : 'Record refund'
  return vi ? 'Ghi nhận thanh toán' : 'Record payment'
}

/** Instructions shown on the Lines tab while recording a payment, advance or refund. */
export function SalesCashEditingNotice({ kind, vi }: { kind: SalesKind; vi: boolean }) {
  return (
    <section className="sales-tab-content payment-details">
      <h4>{recordTitle(kind, vi)}</h4>
      <p>
        {vi
          ? 'Nhập số tiền đã thanh toán và số tham chiếu chuyển khoản nếu có. Khoản khai báo được đối soát khi người bán xác nhận đã nhận tiền.'
          : 'Enter the amount paid and the transfer reference, if available. The payment is reconciled when the seller confirms receipt.'}
      </p>
    </section>
  )
}

/** Read-only reconciliation details of a saved cash document. */
export function SalesCashSummary({ doc, vi, money }: { doc: SalesDoc; vi: boolean; money: (value: number) => string }) {
  return (
    <div className="sales-tab-content">
      <p>
        {vi
          ? 'Chỉ khoản đã được bên nhận xác nhận mới cập nhật tiền đã đối chiếu.'
          : 'Only confirmation by the receiving party updates reconciled funds.'}
      </p>
      <dl>
        <dt>{vi ? 'Đã hoàn' : 'Refunded'}</dt>
        <dd>{money(doc.refunded ?? 0)}</dd>
      </dl>
    </div>
  )
}
