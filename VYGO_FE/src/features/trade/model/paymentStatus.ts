import { stateLabel } from '../api/salesApi'

export function paymentStatusLabel(state: string, vi: boolean) {
  if (['Confirmed', 'Closed'].includes(state)) return vi ? 'Đã xác nhận nhận tiền' : 'Receipt of funds confirmed'
  if (state === 'Approved') return vi ? 'Chờ người bán xác nhận nhận tiền' : 'Awaiting seller confirmation of funds'
  if (state === 'Draft') return vi ? 'Chưa gửi minh chứng thanh toán' : 'Payment proof not submitted'
  return stateLabel(state, vi)
}
