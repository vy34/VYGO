import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import { tradeWorkspaceLabels } from '../i18n/workspaceMessages'
import '../styles/seller-navigation.css'

const sellerSections: { path: string; icon: OverviewIconName; vi: string; en: string }[] = [
  { path: '/seller', icon: 'grid', vi: 'Tổng quan', en: 'Overview' },
  { path: '/seller/calendar', icon: 'calendar', vi: 'Lịch thông minh', en: 'Smart Calendar' },
  { path: '/seller/products', icon: 'box', vi: 'Sản phẩm', en: 'Products' },
  { path: '/seller/profile', icon: 'briefcase', vi: 'Gian hàng', en: 'Storefront' },
  { path: '/seller/verification', icon: 'shield', vi: 'Xác minh', en: 'Verification' },
  { path: '/seller/requests', icon: 'handshake', ...tradeWorkspaceLabels.sellerQuoteRequests },
  { path: '/seller/opportunities', icon: 'handshake', ...tradeWorkspaceLabels.sellerOpportunities },
  { path: '/seller/sales', icon: 'list', ...tradeWorkspaceLabels.sellerTransactions },
  { path: '/seller/messages', icon: 'chat', vi: 'Trao đổi', en: 'Messages' },
  { path: '/seller/commissions', icon: 'list', vi: 'Hoa hồng & đối soát', en: 'Commission & statements' },
  { path: '/seller/account', icon: 'list', vi: 'Tài khoản', en: 'Account' },
]

const buyerSections: typeof sellerSections = [
  { path: '/buyer', icon: 'grid', vi: 'Tổng quan', en: 'Overview' },
  { path: '/buyer/calendar', icon: 'calendar', vi: 'Lịch thông minh', en: 'Smart Calendar' },
  { path: '/buyer/profile', icon: 'briefcase', vi: 'Công ty', en: 'Company' },
  { path: '/buyer/needs', icon: 'request', ...tradeWorkspaceLabels.buyerNeeds },
  { path: '/buyer/sourcing-requests', icon: 'request', ...tradeWorkspaceLabels.buyerSourcingPosts },
  { path: '/buyer/matching', icon: 'search', ...tradeWorkspaceLabels.buyerMatching },
  { path: '/buyer/requests', icon: 'handshake', ...tradeWorkspaceLabels.buyerQuoteRequests },
  { path: '/buyer/sales', icon: 'list', ...tradeWorkspaceLabels.buyerTransactions },
  { path: '/buyer/quote-comparison', icon: 'list', vi: 'So sánh báo giá', en: 'Compare quotations' },
  { path: '/buyer/messages', icon: 'chat', vi: 'Trao đổi', en: 'Messages' },
  { path: '/buyer/account', icon: 'list', vi: 'Tài khoản', en: 'Account' },
]

const adminSections: typeof sellerSections = [
  { path: '/admin', icon: 'grid', vi: 'Tổng quan', en: 'Overview' },
  { path: '/admin/calendar', icon: 'calendar', vi: 'Lịch thông minh', en: 'Smart Calendar' },
  { path: '/admin/businesses', icon: 'briefcase', vi: 'Doanh nghiệp', en: 'Businesses' },
  { path: '/admin/verification', icon: 'shield', vi: 'Thẩm định hồ sơ', en: 'Verification reviews' },
  { path: '/admin/verification-sources', icon: 'globe', vi: 'Nguồn xác minh', en: 'Verification sources' },
  { path: '/admin/orders', icon: 'request', vi: 'Đơn hàng trên sàn', en: 'Marketplace orders' },
  { path: '/admin/commissions', icon: 'list', vi: 'Hoa hồng & đối soát', en: 'Commission & statements' },
  { path: '/admin/account', icon: 'briefcase', vi: 'Tài khoản', en: 'Account' },
]

export default function WorkspaceNavigation({ role }: { role: 'Buyer' | 'Seller' | 'Admin' }) {
  const { user } = useAuth()
  const { locale } = useLocale()
  const { pathname } = useLocation()
  const [openPath, setOpenPath] = useState<string | null>(null)
  const root = useRef<HTMLElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLElement>(null)
  const visible = !!user?.roles.includes(role)
  const open = visible && openPath === pathname
  const vi = locale === 'vi'
  const seller = role === 'Seller'
  const sections = role === 'Admin' ? adminSections : seller ? sellerSections : buyerSections
  const navigationId = `ss-${role.toLowerCase()}-navigation`
  const roleName =
    role === 'Admin'
      ? vi
        ? 'quản trị'
        : 'admin'
      : vi
        ? seller
          ? 'người bán'
          : 'người mua'
        : seller
          ? 'seller'
          : 'buyer'

  useLayoutEffect(() => {
    if (!open) return
    const element = menu.current
    const trigger = button.current
    if (!element || !trigger) return
    const position = () => {
      const viewport = window.visualViewport
      const viewportTop = viewport?.offsetTop ?? 0
      const viewportLeft = viewport?.offsetLeft ?? 0
      const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight)
      const viewportRight = viewportLeft + (viewport?.width ?? window.innerWidth)
      const rect = trigger.getBoundingClientRect()
      if (rect.bottom <= viewportTop || rect.top >= viewportBottom) {
        setOpenPath(null)
        return
      }
      const gap = 8,
        inset = 12
      const below = Math.max(0, viewportBottom - rect.bottom - gap - inset)
      const above = Math.max(0, rect.top - viewportTop - gap - inset)
      const fullHeight = element.scrollHeight + element.offsetHeight - element.clientHeight
      const openBelow = below >= Math.min(fullHeight, 240) || below >= above
      const available = openBelow ? below : above
      const height = Math.min(fullHeight, available)
      Object.assign(element.style, {
        position: 'fixed',
        top: `${openBelow ? rect.bottom + gap : rect.top - gap - height}px`,
        left: `${Math.max(viewportLeft + inset, Math.min(rect.right - element.offsetWidth, viewportRight - element.offsetWidth - inset))}px`,
        right: 'auto',
        bottom: 'auto',
        maxHeight: `${available}px`,
      })
    }
    position()
    const onScroll = (event: Event) => {
      if (!(event.target instanceof Node) || !element.contains(event.target)) position()
    }
    const observer = new ResizeObserver(position)
    observer.observe(trigger)
    const header = document.querySelector('.app-header')
    if (header) observer.observe(header)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', onScroll, true)
    window.visualViewport?.addEventListener('resize', position)
    window.visualViewport?.addEventListener('scroll', position)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', onScroll, true)
      window.visualViewport?.removeEventListener('resize', position)
      window.visualViewport?.removeEventListener('scroll', position)
      for (const property of ['position', 'top', 'left', 'right', 'bottom', 'max-height'])
        element.style.removeProperty(property)
    }
  }, [open, vi])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenPath(null)
        button.current?.focus()
      }
    }
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpenPath(null)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open])

  if (!visible) return null
  return (
    <aside ref={root} className="seller-navigation">
      <button
        ref={button}
        type="button"
        className="ss-menu-toggle"
        aria-expanded={open}
        aria-controls={navigationId}
        aria-label={
          open
            ? vi
              ? `Thu gọn menu ${roleName}`
              : `Collapse ${roleName} menu`
            : vi
              ? `Mở menu ${roleName}`
              : `Open ${roleName} menu`
        }
        title={open ? (vi ? 'Thu gọn menu' : 'Collapse menu') : vi ? 'Mở menu' : 'Open menu'}
        onClick={() => setOpenPath(open ? null : pathname)}
      >
        <span className="ss-menu-sprout">
          <OverviewIcon name="sprout" size={28} />
        </span>
      </button>
      <nav
        ref={menu}
        id={navigationId}
        className="ss-tabs"
        hidden={!open}
        aria-label={vi ? `Chức năng ${roleName}` : `${roleName} navigation`}
      >
        {sections.map((section) => (
          <NavLink
            key={section.path}
            to={section.path}
            end={section.path === `/${role.toLowerCase()}`}
            onClick={() => setOpenPath(null)}
          >
            <OverviewIcon name={section.icon} size={18} />
            <span>{vi ? section.vi : section.en}</span>
          </NavLink>
        ))}
      </nav>
    </aside>
  )
}
