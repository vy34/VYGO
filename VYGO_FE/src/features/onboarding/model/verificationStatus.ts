import { l3States } from '../api/l3Api'

export const statusText: Record<string, [string, string]> = {
  Submitted: ['Chờ Admin thẩm định', 'Awaiting Admin review'],
  Approved: ['Đã cấp', 'Granted'],
  Rejected: ['Đã từ chối', 'Rejected'],
  ChangesRequested: ['Cần bổ sung hồ sơ', 'Changes requested'],
  Superseded: ['Đã có hồ sơ thay thế', 'Replaced by a new submission'],
  Withdrawn: ['Đã rút', 'Withdrawn'],
  Revoked: ['Đã thu hồi', 'Revoked'],
  Expired: ['Đã hết hiệu lực', 'Expired'],
}

/** Localized label for a base (L1/L2) or L3 verification status. */
export const verificationStatusLabel = (status: string, vi: boolean) =>
  statusText[status]?.[vi ? 0 : 1] ?? l3States[status]?.[vi ? 0 : 1] ?? status
