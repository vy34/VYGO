import { useId, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import '../styles/banking.css'

/** Modal shell for bank-transfer payment flows; closes on Escape or the close button. */
export default function BankPaymentModal({
  title,
  vi,
  onClose,
  children,
  className = '',
}: {
  title: string
  vi: boolean
  onClose: () => void
  children: ReactNode
  className?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return createPortal(
    <dialog
      ref={dialog}
      className={`sales-page bank-payment-dialog${className ? ` ${className}` : ''}`}
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          onClose()
        }
      }}
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }}
    >
      <header className="bank-payment-dialog-heading">
        <h2 id={titleId}>{title}</h2>
        <button type="button" autoFocus onClick={onClose} aria-label={vi ? 'Đóng thanh toán' : 'Close payment'}>
          <OverviewIcon name="close" size={20} />
        </button>
      </header>
      {children}
    </dialog>,
    document.body,
  )
}
