import { stateLabel } from '../api/salesApi'

export function paymentStatusLabel(state: string, vi: boolean, sellerRecorded = false) {
  if (state === 'Draft' && sellerRecorded)
    return vi ? 'Chờ người bán xác nhận thực nhận' : 'Awaiting seller receipt confirmation'
  if (['Confirmed', 'Closed'].includes(state))
    return vi ? 'Người bán đã xác nhận nhận tiền' : 'Seller confirmed receipt of funds'
  if (state === 'Approved') return vi ? 'Chờ người bán xác nhận nhận tiền' : 'Awaiting seller confirmation of funds'
  if (state === 'Draft') return vi ? 'Chưa gửi minh chứng thanh toán' : 'Payment proof not submitted'
  return stateLabel(state, vi)
}
