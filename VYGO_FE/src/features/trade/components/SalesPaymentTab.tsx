import type { SalesDoc, SalesInput } from '../api/salesTypes'
import type { PaymentScheduleTerms } from '../api/salesOrderTypes'
import OrderPaymentOverview from './OrderPaymentOverview'
import OrderPaymentSchedule from './OrderPaymentSchedule'
import OrderPaymentActions from './OrderPaymentActions'
import CancelledOrderFunds from './CancelledOrderFunds'
import PaymentScheduleEditor from './PaymentScheduleEditor'

type Props = {
  vi: boolean
  base: string
  doc: SalesDoc | null
  input: SalesInput | null
  editing: boolean
  lockedPrice: boolean | undefined
  total: number | undefined
  onDocChange: (doc: SalesDoc) => void
  onScheduleChange: (value: PaymentScheduleTerms) => void
}

/** Payment schedule tab: order payment status for issued orders, schedule terms otherwise. */
export default function SalesPaymentTab({
  vi,
  base,
  doc,
  input,
  editing,
  lockedPrice,
  total,
  onDocChange,
  onScheduleChange,
}: Props) {
  const scheduleEditor = (
    <PaymentScheduleEditor
      value={input?.paymentScheduleTerms ?? doc?.paymentScheduleTerms}
      onChange={onScheduleChange}
      currency={input?.currency ?? doc?.currency ?? 'VND'}
      total={total}
      vi={vi}
      readOnly={!editing || !!lockedPrice}
      showTemplates={false}
    />
  )

  if (editing || doc?.kind !== 'Order') {
    return <div className="sales-tab-content">{scheduleEditor}</div>
  }

  return (
    <div className="sales-tab-content">
      <OrderPaymentOverview key={`payment-${doc.id}`} doc={doc} vi={vi} />
      <OrderPaymentSchedule key={`schedule-${doc.id}`} doc={doc} base={base} vi={vi} onDocChange={onDocChange} />
      <OrderPaymentActions key={`payment-actions-${doc.id}-${doc.version}`} doc={doc} vi={vi} onChange={onDocChange} />
      {doc.state === 'Cancelled' && doc.paymentPolicy?.cancellationSettlementPending && (
        <CancelledOrderFunds doc={doc} base={base} vi={vi} />
      )}
      <section className="order-payment-terms">
        <h4>{vi ? 'Điều kiện lịch thanh toán' : 'Payment schedule terms'}</h4>
        {scheduleEditor}
      </section>
    </div>
  )
}
