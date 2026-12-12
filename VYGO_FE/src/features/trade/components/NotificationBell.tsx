import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { localWall } from '../../calendar/calendarDates'
import { useSupplierChat } from '../providers/SupplierChatProvider'
import { useChatRealtime } from './SupplierChatRealtime'
import { notificationDetails, notificationText } from '../model/notificationText'
import type { MarketplaceNotice } from '../model/notificationText'
import { marketplaceApi } from '../api/marketplaceApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import '../styles/notification-bell.css'

export default function NotificationBell() {
  const { openChat } = useSupplierChat()
  const { user } = useAuth()
  const { revision: chatRevision } = useChatRealtime()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const location = useLocation()
  const navigate = useNavigate()
  const id = useId()
  const panel = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const [notices, setNotices] = useState<MarketplaceNotice[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [position, setPosition] = useState({ top: 0, right: 16 })
  const revision = useRef(0)
  const active = useRef(true)
  const fetching = useRef(false)
  const mutating = useRef(false)
  const unread = notices.filter((n) => !n.readAt).length
  const visible = unreadOnly ? notices.filter((n) => !n.readAt) : notices

  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (fetching.current || mutating.current) return
    fetching.current = true
    const version = ++revision.current
    try {
      const rows = await marketplaceApi.notices(signal)
      if (active.current && version === revision.current) {
        setNotices(rows)
        setLoaded(true)
        setError(false)
      }
    } catch {
      if (active.current && !signal?.aborted && version === revision.current) setError(true)
    } finally {
      if (version === revision.current) fetching.current = false
    }
  }, [])

  useEffect(() => {
    active.current = true
    const c = new AbortController()
    void refresh(c.signal)
    const onFocus = () => {
      if (document.visibilityState === 'visible') void refresh(c.signal)
    }
    const timer = window.setInterval(onFocus, 15000)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      active.current = false
      revision.current++
      fetching.current = false
      c.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [refresh])

  useEffect(() => {
    if (chatRevision) void refresh()
  }, [chatRevision, refresh])

  const placePanel = useCallback(() => {
    const rect = button.current?.getBoundingClientRect()
    if (rect) setPosition({ top: rect.bottom + 12, right: Math.max(16, window.innerWidth - rect.right) })
  }, [])
  useEffect(() => {
    panel.current?.hidePopover()
    if (new URLSearchParams(location.search).get('notifications') === '1') {
      placePanel()
      panel.current?.showPopover()
      void refresh()
    }
  }, [location.pathname, location.search, placePanel, refresh])
  useEffect(() => {
    if (!open) return
    window.addEventListener('resize', placePanel)
    window.addEventListener('scroll', placePanel, true)
    return () => {
      window.removeEventListener('resize', placePanel)
      window.removeEventListener('scroll', placePanel, true)
    }
  }, [open, placePanel])

  async function update(call: () => Promise<MarketplaceNotice[]>): Promise<boolean> {
    if (mutating.current) return false
    mutating.current = true
    revision.current++
    fetching.current = false
    setBusy(true)
    setError(false)
    try {
      const rows = await call()
      if (active.current) {
        setNotices(rows)
        setLoaded(true)
      }
      return active.current
    } catch {
      if (active.current) setError(true)
      return false
    } finally {
      mutating.current = false
      if (active.current) setBusy(false)
    }
  }
  async function openNotice(n: MarketplaceNotice) {
    if (!n.readAt && !(await update(() => marketplaceApi.markNoticeRead(n.id)))) return
    if (n.calendarEventId && n.calendarOn) {
      const current = location.pathname.split('/')[1]
      const role = user?.roles.find((value) => value.toLowerCase() === current) ?? user?.roles[0]
      const workspace = role?.toLowerCase() ?? 'buyer'
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
      const date = n.calendarStartsAt ? localWall(n.calendarStartsAt, zone).slice(0, 10) : n.calendarOn
      panel.current?.hidePopover()
      void navigate(
        `/${workspace}/calendar?${new URLSearchParams({ event: n.calendarEventId, on: n.calendarOn, date })}`,
      )
      return
    }
    if (n.conversationId) {
      panel.current?.hidePopover()
      openChat({ conversationId: n.conversationId })
      return
    }
    if (n.title.startsWith('L3Approved · ') || n.title.startsWith('L3 · Gia hạn phạm vi / Renew scope')) {
      panel.current?.hidePopover()
      void navigate('/seller/verification?tab=l3')
      return
    }
    if (n.title.startsWith('L3Submitted · ')) {
      panel.current?.hidePopover()
      void navigate('/admin/verification?tab=l3')
      return
    }
    const workspace =
      n.isBuyer === true
        ? 'buyer'
        : n.isBuyer === false
          ? 'seller'
          : user?.roles.includes('Seller')
            ? 'seller'
            : 'buyer'
    const target = n.sourcingRequestId
      ? `${workspace === 'buyer' ? '/buyer/sourcing-requests' : '/seller/opportunities'}?request=${n.sourcingRequestId}`
      : user?.roles.includes('Admin') && !n.rfqId
        ? n.documentId
          ? `/admin/orders/${n.documentId}`
          : n.title.includes('Overdue debt escalated')
            ? '/admin/commissions?tab=debts'
            : '/admin/commissions'
        : n.conversationId
          ? `/${workspace}/messages/${n.conversationId}`
          : n.rfqId
            ? `/${workspace}/requests/${n.rfqId}`
            : n.documentId
              ? `/${workspace}/sales/${n.documentId}`
              : '/seller/commissions'
    panel.current?.hidePopover()
    void navigate(target)
  }

  return (
    <div className="notification-center">
      <button
        ref={button}
        type="button"
        className="notification-bell"
        popoverTarget={id}
        aria-expanded={open}
        aria-label={`${vi ? 'Thông báo' : 'Notifications'}${unread ? `, ${unread} ${vi ? 'chưa đọc' : 'unread'}` : ''}`}
        title={vi ? 'Thông báo' : 'Notifications'}
        onClick={() => {
          placePanel()
          void refresh()
        }}
      >
        <OverviewIcon name="bell" size={23} />
        {unread > 0 && (
          <span className="notification-badge" aria-hidden="true">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      <div
        ref={panel}
        id={id}
        className="notification-popover"
        popover="auto"
        role="region"
        aria-label={vi ? 'Thông báo' : 'Notifications'}
        style={position}
        onToggle={(event) => setOpen(event.currentTarget.matches(':popover-open'))}
      >
        <div className="notification-heading">
          <div>
            <strong>{vi ? 'Thông báo' : 'Notifications'}</strong>
            <span>{vi ? `Bạn có ${unread} thông báo chưa đọc` : `You have ${unread} unread notifications`}</span>
          </div>
          <button
            type="button"
            className="notification-icon"
            aria-label={vi ? 'Đóng thông báo' : 'Close notifications'}
            onClick={() => {
              panel.current?.hidePopover()
              button.current?.focus()
            }}
          >
            <OverviewIcon name="close" size={18} />
          </button>
        </div>
        <div className="notification-tools">
          <div role="group" aria-label={vi ? 'Lọc thông báo' : 'Filter notifications'}>
            <button type="button" aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>
              {vi ? 'Tất cả' : 'All'}
            </button>
            <button type="button" aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>
              {vi ? 'Chưa đọc' : 'Unread'}
              {unread > 0 && <span className="notification-filter-count">{unread}</span>}
            </button>
          </div>
          <button
            type="button"
            disabled={!unread || busy}
            onClick={() => void update(marketplaceApi.markAllNoticesRead)}
          >
            {vi ? 'Đọc tất cả' : 'Mark all read'}
          </button>
        </div>
        {error && (
          <div className="notification-error" role="alert">
            {vi ? 'Chưa thể cập nhật thông báo.' : 'Could not update notifications.'}{' '}
            <button type="button" onClick={() => void refresh()}>
              {vi ? 'Thử lại' : 'Retry'}
            </button>
          </div>
        )}
        <div className="notification-items" aria-busy={busy}>
          {!loaded && !error ? (
            <p className="notification-empty" role="status">
              {vi ? 'Đang tải thông báo…' : 'Loading notifications…'}
            </p>
          ) : visible.length === 0 && !error ? (
            <div className="notification-empty">
              <OverviewIcon name="bell" size={30} />
              <p>
                {unreadOnly
                  ? vi
                    ? 'Bạn đã đọc hết thông báo.'
                    : 'You’re all caught up.'
                  : vi
                    ? 'Chưa có thông báo.'
                    : 'No notifications yet.'}
              </p>
            </div>
          ) : null}
          {visible.map((n) => {
            const { heading, description } = n.calendarEventId
              ? { heading: n.title, description: vi ? 'Nhắc lịch cá nhân.' : 'Personal calendar reminder.' }
              : notificationDetails(n.title, vi)
            return (
              <article key={n.id} className={`notification-item${n.readAt ? '' : ' is-unread'}`}>
                <span
                  className="notification-dot"
                  aria-label={n.readAt ? (vi ? 'Đã đọc' : 'Read') : vi ? 'Chưa đọc' : 'Unread'}
                />
                <div className="notification-content">
                  <button
                    type="button"
                    className="notification-message"
                    disabled={busy}
                    onClick={() => void openNotice(n)}
                  >
                    <span className="notification-title">{heading}</span>
                    <span className="notification-description">{description}</span>
                  </button>
                  <time dateTime={n.createdAt}>
                    {new Date(n.createdAt).toLocaleString(vi ? 'vi-VN' : 'en-GB', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                </div>
                <button
                  type="button"
                  className="notification-icon"
                  disabled={busy}
                  aria-label={`${vi ? 'Xóa thông báo' : 'Delete notification'}: ${n.calendarEventId ? n.title : notificationText(n.title, vi)}`}
                  onClick={() => void update(() => marketplaceApi.deleteNotice(n.id))}
                >
                  <OverviewIcon name="trash" size={17} />
                </button>
              </article>
            )
          })}
        </div>
        <div className="notification-footer">
          {vi ? 'Thông báo được tự động xóa sau 30 ngày.' : 'Notifications are automatically deleted after 30 days.'}
        </div>
      </div>
    </div>
  )
}
