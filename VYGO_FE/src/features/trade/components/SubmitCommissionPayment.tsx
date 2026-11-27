import { useState } from 'react'
import type { CommissionBank } from '../api/commissionPaymentsApi'
import CommissionAutomaticPayment from './CommissionAutomaticPayment'
import ManualCommissionPayment from './ManualCommissionPayment'
import '../styles/commission-payments.css'

export default function SubmitCommissionPayment(props: {
  orderId: string
  orderNumber: string
  bank: CommissionBank
  outstanding: number
  vi: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const [manual, setManual] = useState(props.bank.currency !== 'VND')
  return manual ? (
    <ManualCommissionPayment {...props} />
  ) : (
    <CommissionAutomaticPayment
      orderId={props.orderId}
      vi={props.vi}
      onClose={props.onClose}
      onSaved={props.onSaved}
      onManual={() => setManual(true)}
    />
  )
}
