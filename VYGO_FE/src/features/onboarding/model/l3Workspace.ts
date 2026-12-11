import type { L3Detail, L3Eligibility } from '../api/l3Api'

/** Maximum size of one L3 evidence file. */
export const L3_MAX_FILE_BYTES = 15 * 1024 * 1024
const RENEWAL_WINDOW_MS = 60 * 86400000

/** Draft property that stores the selected evidence of each seller-uploaded document kind. */
export const l3DraftEvidenceField = {
  BillOfLading: 'billOfLadingId',
  CertificateOfOrigin: 'certificateOfOriginId',
  Agreement: 'agreementId',
  DeliveryProof: 'deliveryProofId',
} as const

export function l3ScanText(state: string, vi: boolean) {
  if (state === 'Clean') return vi ? 'Đã quét sạch' : 'Scan passed'
  if (state === 'Skipped') return vi ? 'Chưa quét' : 'Not scanned'
  if (state === 'Pending') return vi ? 'Chờ quét' : 'Pending scan'
  return vi ? 'Không an toàn' : 'Unsafe'
}

/** Titles of the actions that ask for confirmation first. */
export const l3ConfirmationLabels = (vi: boolean): Record<string, string> => ({
  Approve: vi ? 'Phê duyệt L3' : 'Approve L3',
  PreviewApproval: vi ? 'Phê duyệt L3 (thử)' : 'Approve L3 (test)',
  Reject: vi ? 'Từ chối hồ sơ' : 'Reject application',
  Revoke: vi ? 'Thu hồi L3' : 'Revoke L3',
  Withdraw: vi ? 'Rút hồ sơ' : 'Withdraw application',
  RequestChanges: vi ? 'Yêu cầu bổ sung' : 'Request changes',
})

/** Button labels of the application actions. */
export const l3ActionLabels = (vi: boolean): Record<string, string> => ({
  SaveReview: vi ? 'Lưu tiến độ' : 'Save progress',
  Save: vi ? 'Lưu nháp' : 'Save draft',
  Submit: vi ? 'Gửi thẩm định' : 'Submit for review',
  Revise: vi ? 'Tạo bản bổ sung / gia hạn' : 'Create revision / renewal',
  Withdraw: vi ? 'Rút hồ sơ' : 'Withdraw',
  Review: vi ? 'Chuyển phê duyệt' : 'Request approval',
  Approve: vi ? 'Phê duyệt L3' : 'Approve L3',
  RequestChanges: vi ? 'Yêu cầu bổ sung' : 'Request changes',
  Reject: vi ? 'Từ chối' : 'Reject',
  Revoke: vi ? 'Thu hồi L3' : 'Revoke L3',
})

/** Explains why the seller cannot submit an L3 application yet, or null when nothing blocks it. */
export function l3EligibilityNotice(eligibility: L3Eligibility | null, vi: boolean) {
  if (!eligibility || (eligibility.enabled && !eligibility.blockers.length && eligibility.issuanceReady)) return null
  if (!eligibility.enabled) return vi ? 'L3 hiện chưa mở tiếp nhận hồ sơ.' : 'L3 applications are currently closed.'
  if (eligibility.blockers.includes('L3_VALID_L1_L2_REQUIRED'))
    return vi
      ? 'Hoàn tất xác minh L1/L2 còn hiệu lực trước khi gửi hồ sơ L3.'
      : 'Complete valid L1/L2 verification before submitting L3.'
  if (
    eligibility.blockers.includes('L3_SELLER_PROFILE_REQUIRED') ||
    eligibility.blockers.includes('L3_SELLER_SUSPENDED')
  )
    return vi
      ? 'Hồ sơ người bán chưa đủ điều kiện gửi L3. Kiểm tra trạng thái gian hàng của bạn.'
      : 'Your seller profile is not eligible for L3 submission. Check your storefront status.'
  return vi
    ? 'L3 chưa sẵn sàng thẩm định. Bạn có thể chuẩn bị và lưu hồ sơ nháp.'
    : 'L3 review is not yet available. You can prepare and save a draft.'
}

/** True when an approved scope expires within the renewal window (60 days) after `observedAt`. */
export function l3RenewalDue(detail: L3Detail, observedAt: number) {
  if (detail.state !== 'Approved' || !detail.validUntil) return false
  const expiresAt = Date.parse(detail.validUntil)
  return expiresAt > observedAt && expiresAt - observedAt <= RENEWAL_WINDOW_MS
}
