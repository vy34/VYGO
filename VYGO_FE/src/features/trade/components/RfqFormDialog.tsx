import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'

export default function RfqFormDialog({
  title,
  children,
  onClose,
  headerAction,
  className = '',
}: {
  title: string
  children: ReactNode
  onClose: () => void
  headerAction?: ReactNode
  className?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { locale } = useLocale()
  useLayoutEffect(() => {
    const element = dialog.current!
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    element.showModal()
    return () => {
      element.close()
      document.body.style.overflow = previousOverflow
    }
  }, [])
  function close() {
    if (dialog.current?.dispatchEvent(new Event('rfq-request-close', { cancelable: true }))) onClose()
  }
  return (
    <dialog
      ref={dialog}
      className={`sales-page rfq-form-dialog ${className}`}
      aria-labelledby="rfq-form-title"
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <header className="rfq-form-dialog-heading">
        <OverviewIcon name="document" size={23} />
        <h2 id="rfq-form-title">{title}</h2>
        <div className="rfq-form-dialog-actions">
          {headerAction}
          <button type="button" onClick={close} aria-label={locale === 'vi' ? 'Đóng form' : 'Close form'}>
            <OverviewIcon name="close" size={20} />
          </button>
        </div>
      </header>
      <div className="rfq-form-dialog-content">{children}</div>
    </dialog>
  )
}
