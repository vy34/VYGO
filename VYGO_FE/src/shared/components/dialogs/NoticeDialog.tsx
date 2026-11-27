import { useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { useLocale } from '../../i18n/LocaleProvider'
import OverviewIcon from '../icons/OverviewIcon'
import './notice-dialog.css'

export default function NoticeDialog({
  message,
  title,
  variant = 'info',
  onAcknowledge,
}: {
  message: ReactNode
  title?: string
  variant?: 'info' | 'warning' | 'error'
  onAcknowledge: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const messageId = useId()
  const { locale } = useLocale()
  const vi = locale === 'vi'

  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  function acknowledge() {
    // Release the modal before the caller focuses the field that needs attention.
    dialog.current?.close()
    onAcknowledge()
  }

  return (
    <dialog
      ref={dialog}
      className={`sales-page vygo-notice-dialog vygo-notice-${variant}`}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          acknowledge()
        }
      }}
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        acknowledge()
      }}
    >
      <header id={titleId}>{title ?? (vi ? 'Thông báo' : 'Notification')}</header>
      <div className="vygo-notice-message">
        <OverviewIcon name="info" size={24} />
        <div id={messageId} className="vygo-notice-body">
          {message}
        </div>
      </div>
      <footer>
        <button type="button" autoFocus onClick={acknowledge}>
          {vi ? 'Đã hiểu' : 'OK'}
        </button>
      </footer>
    </dialog>
  )
}
