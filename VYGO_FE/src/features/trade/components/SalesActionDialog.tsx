import { useLayoutEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import '../styles/sales-action-dialog.css'

export default function SalesActionDialog({
  modal,
  label,
  busy,
  onClose,
  children,
  compact = false,
  className = '',
  headingIcon = 'document',
}: {
  modal: boolean
  label: string
  busy: boolean
  onClose: () => void
  children: ReactNode
  compact?: boolean
  className?: string
  headingIcon?: OverviewIconName
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const { locale } = useLocale()
  useLayoutEffect(() => {
    if (!modal) return
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [modal])
  if (!modal) return <>{children}</>
  return createPortal(
    <dialog
      ref={dialog}
      className={`sales-page sales-action-dialog${compact ? ' is-compact' : ''}${className ? ` ${className}` : ''}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        if (!busy) onClose()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          if (!busy) onClose()
        }
      }}
    >
      <header className="sales-action-heading">
        <OverviewIcon name={headingIcon} size={23} />
        <h2 id={titleId}>{label}</h2>
        <button
          type="button"
          disabled={busy}
          aria-label={locale === 'vi' ? 'Đóng form' : 'Close form'}
          onClick={onClose}
        >
          <OverviewIcon name="close" size={20} />
        </button>
      </header>
      {children}
    </dialog>,
    document.body,
  )
}
