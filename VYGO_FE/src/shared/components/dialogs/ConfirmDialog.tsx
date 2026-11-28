import { useLayoutEffect, useId, useRef } from 'react'
import { useLocale } from '../../i18n/LocaleProvider'
import './confirm-dialog.css'

export default function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: {
  title: string
  message: string
  confirmLabel: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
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
  return (
    <dialog
      ref={dialog}
      className="vygo-confirm-dialog"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          onCancel()
        }
      }}
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onCancel()
      }}
    >
      <div className="vygo-confirm-content">
        <h2 id={titleId}>{title}</h2>
        <p id={messageId}>{message}</p>
      </div>
      <footer>
        <button type="button" autoFocus onClick={onCancel}>
          {cancelLabel ?? (vi ? 'Tiếp tục chỉnh sửa' : 'Keep editing')}
        </button>
        <button type="button" data-tone="primary" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </footer>
    </dialog>
  )
}
