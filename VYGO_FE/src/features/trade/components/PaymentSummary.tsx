export default function PaymentSummary({ amount, currency, vi }: { amount: number; currency: string; vi: boolean }) {
  const formatted = new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency }).format(amount)
  return (
    <div className="quotation-summary payment-summary">
      <span className="quotation-summary-caption">
        {vi ? 'Thanh toán' : 'Payment'} · {currency}
      </span>
      <dl>
        <div>
          <dt>{vi ? 'Số tiền' : 'Amount'}</dt>
          <dd>{formatted}</dd>
        </div>
      </dl>
    </div>
  )
}
