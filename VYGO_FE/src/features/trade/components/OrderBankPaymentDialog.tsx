import type { SalesDoc } from '../api/salesApi'
import BankPaymentModal from '../../banking/components/BankPaymentModal'
import OrderBankPaymentPanel from './OrderBankPaymentPanel'

/** Pays one installment of an order by bank transfer. */
export default function OrderBankPaymentDialog({
  doc,
  installmentKey,
  vi,
  onClose,
}: {
  doc: SalesDoc
  installmentKey: string
  vi: boolean
  onClose: () => void
}) {
  return (
    <BankPaymentModal title={vi ? 'Thanh toán chuyển khoản' : 'Bank transfer payment'} vi={vi} onClose={onClose}>
      <OrderBankPaymentPanel doc={doc} installmentKey={installmentKey} vi={vi} />
    </BankPaymentModal>
  )
}
