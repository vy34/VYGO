import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { workspacePath } from '../../auth/api/authApi'
import { useAuth } from '../../auth/providers/AuthProvider'
import { localWall } from '../../calendar/calendarDates'
import type { MarketplaceNotice } from '../model/notificationText'
import { useSupplierChat } from '../providers/SupplierChatProvider'

export function useOpenMarketplaceNotice() {
  const { openChat } = useSupplierChat()
  const { user } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()

  return useCallback(
    (notice: MarketplaceNotice, replace = false) => {
      const go = (target: string) => void navigate(target, { replace })
      if (notice.calendarEventId && notice.calendarOn) {
        const current = pathname.split('/')[1]
        const role = user?.roles.find((value) => value.toLowerCase() === current) ?? user?.roles[0]
        const workspace = role?.toLowerCase() ?? 'buyer'
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
        const date = notice.calendarStartsAt ? localWall(notice.calendarStartsAt, zone).slice(0, 10) : notice.calendarOn
        go(
          `/${workspace}/calendar?${new URLSearchParams({ event: notice.calendarEventId, on: notice.calendarOn, date })}`,
        )
        return
      }
      if (notice.conversationId) {
        if (replace && user) go(workspacePath(user))
        openChat({ conversationId: notice.conversationId })
        return
      }
      if (notice.title.startsWith('L3Approved · ') || notice.title.startsWith('L3 · Gia hạn phạm vi / Renew scope')) {
        go('/seller/verification?tab=l3')
        return
      }
      if (notice.title.startsWith('L3Submitted · ')) {
        go('/admin/verification?tab=l3')
        return
      }
      const workspace =
        notice.isBuyer === true
          ? 'buyer'
          : notice.isBuyer === false
            ? 'seller'
            : user?.roles.includes('Seller')
              ? 'seller'
              : 'buyer'
      const target = notice.sourcingRequestId
        ? `${workspace === 'buyer' ? '/buyer/sourcing-requests' : '/seller/opportunities'}?request=${notice.sourcingRequestId}`
        : user?.roles.includes('Admin') && !notice.rfqId
          ? notice.documentId
            ? `/admin/orders/${notice.documentId}`
            : notice.title.includes('Overdue debt escalated')
              ? '/admin/commissions?tab=debts'
              : '/admin/commissions'
          : notice.rfqId
            ? `/${workspace}/requests/${notice.rfqId}`
            : notice.documentId
              ? `/${workspace}/sales/${notice.documentId}`
              : '/seller/commissions'
      go(target)
    },
    [navigate, openChat, pathname, user],
  )
}
