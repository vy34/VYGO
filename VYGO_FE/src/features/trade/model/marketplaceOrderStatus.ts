import type { MarketplaceOrder } from '../api/marketplaceApi'
import { orderStatusLabel } from './orderStatus'
import { stateLabel } from './salesLabels'

export const marketplaceOrderStatuses = {
  PendingConfirmation: ['Chờ xác nhận', 'Awaiting confirmation'],
  InProgress: ['Đang thực hiện', 'In progress'],
  OnHold: ['Đang tạm dừng', 'On hold'],
  TransactionCompleted: ['Đã hoàn thành giao dịch', 'Trade completed'],
  Cancelled: ['Đã hủy', 'Cancelled'],
  Declined: ['Đã từ chối', 'Declined'],
} as const

export type MarketplaceOrderStatus = keyof typeof marketplaceOrderStatuses

export function marketplaceOrderStatus(order: MarketplaceOrder): MarketplaceOrderStatus | undefined {
  if (order.completedAt) return 'TransactionCompleted'
  switch (order.state) {
    case 'AwaitingSeller':
    case 'Approved':
    case 'Draft':
    case 'PendingApproval':
    case 'ChangesRequested':
      return 'PendingConfirmation'
    case 'Accepted':
    case 'Closed':
      return order.onHold || order.workflowStatus === 'OnHold' ? 'OnHold' : 'InProgress'
    case 'Cancelled':
    case 'Declined':
      return order.state
  }
}

export function marketplaceOrderStatusLabel(order: MarketplaceOrder, vi: boolean) {
  const status = marketplaceOrderStatus(order)
  return status ? marketplaceOrderStatuses[status][vi ? 0 : 1] : stateLabel(order.state, vi)
}

export function marketplaceOrderProgressLabel(order: MarketplaceOrder, vi: boolean) {
  if (order.shipmentCancellationNeedsSupport)
    return vi ? 'Chờ VYGO nhắc bên bán' : 'Awaiting VYGO’s reminder to the seller'

  const status = marketplaceOrderStatus(order)
  if (status === 'PendingConfirmation') {
    if (order.state === 'AwaitingSeller') return vi ? 'Chờ người bán xác nhận' : 'Awaiting seller confirmation'
    if (order.state === 'Approved') return vi ? 'Chờ người mua chấp nhận điều kiện' : 'Awaiting buyer acceptance'
    return vi ? 'Chờ người bán gửi lại điều kiện' : 'Awaiting revised terms from seller'
  }
  if (status === 'InProgress' || order.workflowStatus === 'CancelledAwaitingSettlement')
    return orderStatusLabel({ kind: 'Order', workflowStatus: order.workflowStatus }, vi)
}
