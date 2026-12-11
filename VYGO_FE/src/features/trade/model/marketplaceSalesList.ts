import type { SalesRegisterRow } from '../api/salesApi'
import type { SalesDoc, SalesKind } from '../api/salesTypes'
import { contractExpired } from './contractValidity'
import { orderStatusLabel } from './orderStatus'
import { quotationExpired } from './quotationValidity'
import { stateLabel } from './salesLabels'

export type SalesListDates = { from: string; to: string }
export type SalesListPage = { items: SalesRegisterRow[]; totalCount: number; totalPages: number }
export type DueState = 'overdue' | 'today' | 'soon'

const DUE_SOON_DAYS = 3

// Days from today (local time) until the next payment is due; negative when past.
function daysUntil(dueOn: string) {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return Math.round((new Date(`${dueOn}T00:00:00`).getTime() - today) / 86_400_000)
}

export function dueReminder(doc: SalesRegisterRow): { state: DueState; days: number } | null {
  const schedule = doc.kind === 'Order' ? doc.paymentSchedule : undefined
  if (!schedule) return null
  if (schedule.overdue > 0) return { state: 'overdue', days: schedule.nextDueOn ? daysUntil(schedule.nextDueOn) : 0 }
  if (!schedule.nextDueOn) return null
  const days = daysUntil(schedule.nextDueOn)
  if (days < 0) return { state: 'overdue', days }
  if (days === 0) return { state: 'today', days }
  return days <= DUE_SOON_DAYS ? { state: 'soon', days } : null
}

/** Workflow states offered in the status filters for each list. */
export function salesListStates(kind: SalesKind) {
  return kind === 'Quotation'
    ? ['Draft', 'Published', 'Accepted', 'Declined', 'Closed', 'Superseded', 'Cancelled']
    : kind === 'Contract'
      ? ['Draft', 'ChangesRequested', 'Approved', 'Accepted', 'Closed', 'Cancelled', 'Declined']
      : ['Draft', 'AwaitingSeller', 'ChangesRequested', 'Approved', 'Accepted', 'Closed', 'Cancelled', 'Declined']
}

export type SalesListStatusInput = Pick<SalesDoc, 'state' | 'completedAt'> &
  Partial<
    Pick<
      SalesDoc,
      'kind' | 'workflowStatus' | 'validUntil' | 'effectiveUntil' | 'currency' | 'commissionOutstanding' | 'isBuyer'
    >
  >

/** Status text shown in the list and its status filters. */
export function salesListStatus(doc: SalesListStatusInput, vi: boolean, quote: boolean) {
  if (quotationExpired(doc) || contractExpired(doc)) return vi ? 'Hết hiệu lực' : 'Expired'
  const progress = doc.kind && orderStatusLabel({ ...doc, kind: doc.kind }, vi)
  if (progress) return progress
  if (doc.completedAt) return vi ? 'Đã hoàn thành giao dịch' : 'Trade completed'
  if (doc.state === 'Draft') return vi ? 'Bản nháp' : 'Draft'
  if (doc.state === 'Approved') return vi ? 'Chờ đối tác xác nhận' : 'Awaiting counterparty'
  if (doc.state === 'AwaitingSeller') return vi ? 'Chờ người bán xác nhận' : 'Awaiting seller'
  if (doc.state === 'Accepted')
    return vi ? (quote ? 'Đã chấp nhận báo giá' : 'Đang thực hiện') : quote ? 'Quote accepted' : 'In progress'
  return stateLabel(doc.state, vi)
}
