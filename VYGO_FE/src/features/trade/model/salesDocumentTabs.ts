import { isCash } from '../api/salesTypes'
import type { SalesDoc, SalesKind } from '../api/salesTypes'

export type SalesTab = [key: string, title: string]

const commercialKinds = ['Quotation', 'Contract', 'Order']

function defaultTabs(kind: SalesKind, editing: boolean, vi: boolean): SalesTab[] {
  return [
    ['lines', vi ? 'Chi tiết' : 'Lines'],
    ...(kind === 'Contract' && !editing
      ? [['contract-orders', vi ? 'Theo dõi đặt hàng' : 'Order allocation'] as SalesTab]
      : []),
    ...(commercialKinds.includes(kind)
      ? [
          [
            'payment',
            kind === 'Order' && !editing
              ? vi
                ? 'Thanh toán'
                : 'Payment'
              : vi
                ? 'Lịch thanh toán'
                : 'Payment schedule',
          ] as SalesTab,
        ]
      : []),
    ['costs', vi ? 'Chi phí' : 'Costs'],
    ['delivery', vi ? 'Thông tin giao hàng' : 'Delivery'],
    ['files', vi ? 'Tệp đính kèm' : 'Attachments'],
    ['notes', vi ? 'Ghi chú' : 'Notes'],
    ['history', vi ? 'Lịch sử' : 'History'],
    ...(!commercialKinds.includes(kind) && !editing
      ? [['flow', vi ? 'Tổng quan & thực hiện' : 'Overview & actions'] as SalesTab]
      : []),
  ]
}

function paymentProofTitle(vi: boolean, editing: boolean) {
  if (vi) return editing ? 'Minh chứng thanh toán *' : 'Minh chứng thanh toán'
  return editing ? 'Payment proof *' : 'Payment proof'
}

/** Tabs shown on a sales document, depending on its kind, edit mode and whether the viewer owns the order. */
export function salesDocumentTabs(kind: SalesKind, editing: boolean, vi: boolean, ownsOrder: boolean): SalesTab[] {
  const all = defaultTabs(kind, editing, vi)
  const standard = (
    isCash(kind)
      ? all.filter((t) => ['files', 'notes', 'history'].includes(t[0]))
      : ['Delivery', 'Return', 'Inspection'].includes(kind)
        ? all.filter((t) => ['lines', 'files', 'notes', 'history'].includes(t[0]))
        : all
  ).map(([key, title]): SalesTab => [key, isCash(kind) && key === 'files' ? paymentProofTitle(vi, editing) : title])
  if (kind !== 'Order' || editing) return standard
  return [
    ...standard.filter(([key]) => !['history', 'flow'].includes(key)),
    ['process', vi ? 'Trao đổi & lịch sử' : 'Messages & history'],
    ...(ownsOrder ? [['commission', vi ? 'Hoa hồng VYGO' : 'VYGO commission'] as SalesTab] : []),
  ]
}

/** Tab opened first when an order is loaded, honouring the `?tab=` request when it applies. */
export function initialOrderTab(order: SalesDoc, requestedTab: string | null) {
  if (requestedTab === 'payment') return 'payment'
  if (!order.isBuyer && (requestedTab === 'commission' || order.workflowStatus?.startsWith('AwaitingCommission')))
    return 'commission'
  if (requestedTab === 'flow' || requestedTab === 'delivery') return 'delivery'
  if (requestedTab === 'process') return 'process'
  return order.allowedActions.includes('ConfirmOrder') ? 'delivery' : 'lines'
}
