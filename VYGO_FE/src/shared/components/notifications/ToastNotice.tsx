import { Children, createContext, isValidElement, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLocale } from '../../i18n/LocaleProvider'
import OverviewIcon from '../icons/OverviewIcon'
import NoticeDialog from '../dialogs/NoticeDialog'
import './toast-notice.css'

const Viewport = createContext<HTMLDivElement | null>(null)

function noticeText(content: ReactNode): string {
  return Children.toArray(content)
    .map((child) =>
      isValidElement<{ children?: ReactNode }>(child)
        ? noticeText(child.props.children)
        : typeof child === 'string' || typeof child === 'number'
          ? String(child)
          : '',
    )
    .join('')
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { locale } = useLocale()
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null)
  const [modal, setModal] = useState<HTMLDialogElement | null>(null)

  useEffect(() => {
    // A notice inside a modal stays interactive above that modal's backdrop.
    const sync = () => setModal([...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1) ?? null)
    const observer = new MutationObserver(sync)
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] })
    sync()
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!viewport) return
    const sync = () => {
      if (!viewport.isConnected) return
      if (viewport.childElementCount && !viewport.matches(':popover-open')) viewport.showPopover()
      else if (!viewport.childElementCount && viewport.matches(':popover-open')) viewport.hidePopover()
    }
    const observer = new MutationObserver(sync)
    observer.observe(viewport, { childList: true })
    sync()
    return () => observer.disconnect()
  }, [viewport])

  return (
    <Viewport.Provider value={viewport}>
      {children}
      {createPortal(
        <div
          ref={setViewport}
          className="vygo-toast-viewport"
          popover="manual"
          role="region"
          aria-label={locale === 'vi' ? 'Thông báo' : 'Notifications'}
        />,
        modal ?? document.body,
      )}
    </Viewport.Provider>
  )
}

export default function ToastNotice({
  children,
  variant = 'info',
  onDismiss,
  duration,
}: {
  children: ReactNode
  variant?: 'success' | 'info' | 'warning' | 'error'
  onDismiss?: () => void
  duration?: number
}) {
  const viewport = useContext(Viewport)
  const { locale } = useLocale()
  const [dismissedContent, setDismissedContent] = useState<string | null>(null)
  const [paused, setPaused] = useState(false)
  const timeout = variant === 'success' ? (duration ?? 6000) : 0
  const contentKey = noticeText(children)

  useEffect(() => {
    if (!viewport || !timeout || paused) return
    const timer = window.setTimeout(() => setDismissedContent(contentKey), timeout)
    return () => window.clearTimeout(timer)
  }, [viewport, timeout, paused, contentKey])

  if (!viewport || dismissedContent === contentKey) return null
  const titles =
    locale === 'vi'
      ? { success: 'Thành công', info: 'Thông báo', warning: 'Cần chú ý', error: 'Có lỗi xảy ra' }
      : { success: 'Success', info: 'Notification', warning: 'Attention', error: 'Something went wrong' }
  if (variant !== 'success')
    return createPortal(
      <NoticeDialog
        key={contentKey}
        message={children}
        title={titles[variant]}
        variant={variant}
        onAcknowledge={() => {
          setDismissedContent(contentKey)
          onDismiss?.()
        }}
      />,
      document.body,
    )
  return createPortal(
    <div
      className={`vygo-toast vygo-toast-${variant}`}
      role="status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false)
      }}
    >
      <span className="vygo-toast-icon" aria-hidden="true">
        <OverviewIcon name={variant === 'success' ? 'check' : 'info'} size={18} />
      </span>
      <div className="vygo-toast-body">
        <strong>{titles[variant]}</strong>
        <div>{children}</div>
      </div>
      <button
        className="vygo-toast-close"
        type="button"
        aria-label={locale === 'vi' ? 'Đóng thông báo' : 'Dismiss notification'}
        onClick={() => {
          setDismissedContent(contentKey)
          onDismiss?.()
        }}
      >
        <OverviewIcon name="close" size={17} />
      </button>
    </div>,
    viewport,
  )
}
