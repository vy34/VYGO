import { useId, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { SalesDoc } from '../../trade/api/salesApi'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import BankPaymentPanel from './BankPaymentPanel'

export default function BankPaymentDialog({ doc, installmentKey, vi, onClose }: {
  doc: SalesDoc; installmentKey: string; vi: boolean; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return createPortal(<dialog ref={dialog} className="sales-page bank-payment-dialog" aria-labelledby={titleId}
    onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose() } }}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose() }}>
    <header className="bank-payment-dialog-heading">
      <h2 id={titleId}>{vi ? 'Thanh toán chuyển khoản' : 'Bank transfer payment'}</h2>
      <button type="button" autoFocus onClick={onClose} aria-label={vi ? 'Đóng thanh toán' : 'Close payment'}><OverviewIcon name="close" size={20} /></button>
    </header>
    <BankPaymentPanel doc={doc} installmentKey={installmentKey} vi={vi} />
  </dialog>, document.body)
}
