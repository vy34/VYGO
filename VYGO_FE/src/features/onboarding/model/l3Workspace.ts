import { l3Error } from '../api/l3Api'
import type { L3Detail, L3Draft, L3Eligibility } from '../api/l3Api'
import type { ApiError } from '../../../shared/api/client'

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

const l3SubmissionMessages: Partial<Record<keyof L3Draft, [string, string]>> = {
  category: ['Chọn nhóm hàng đề nghị.', 'Select the requested category.'],
  tradeType: ['Chọn loại giao dịch.', 'Select the trade type.'],
  source: ['Chọn nguồn giao dịch.', 'Select the trade source.'],
  orderId: ['Chọn đơn VYGO đã hoàn tất.', 'Select a completed VYGO order.'],
  country: ['Chọn quốc gia phù hợp với loại giao dịch.', 'Select a country that matches the trade type.'],
  tradeReference: [
    'Nhập số tham chiếu giao dịch, tối thiểu 2 ký tự.',
    'Enter at least 2 characters for the trade reference.',
  ],
  tradeDate: [
    'Chọn ngày giao dịch hợp lệ trong thời hạn tiếp nhận L3.',
    'Select a valid trade date within the L3 eligibility period.',
  ],
  scope: [
    'Nhập ngành hàng hoặc phạm vi đề nghị, tối thiểu 10 ký tự.',
    'Enter at least 10 characters for the product or requested scope.',
  ],
  partnerCompany: [
    'Nhập tên pháp nhân đối tác, tối thiểu 2 ký tự.',
    'Enter at least 2 characters for the partner’s legal name.',
  ],
  contactName: ['Nhập tên người liên hệ, tối thiểu 2 ký tự.', 'Enter at least 2 characters for the contact name.'],
  contactRole: [
    'Nhập chức vụ hoặc vai trò của người liên hệ, tối thiểu 2 ký tự.',
    'Enter at least 2 characters for the contact’s role.',
  ],
  contactEmail: ['Nhập email công việc hợp lệ.', 'Enter a valid business email.'],
  agreementId: ['Chọn hoặc tải lên hợp đồng / đơn mua hàng.', 'Select or upload an agreement / purchase order.'],
  deliveryProofId: ['Chọn hoặc tải lên bằng chứng giao nhận.', 'Select or upload delivery evidence.'],
  billOfLadingId: ['Chọn hoặc tải lên vận đơn (Bill of Lading).', 'Select or upload the bill of lading.'],
  certificateOfOriginId: ['Chọn hoặc tải lên chứng nhận xuất xứ (C/O).', 'Select or upload the certificate of origin.'],
  consent: [
    'Xác nhận bạn có quyền cung cấp chứng từ và thông tin liên hệ.',
    'Confirm you are authorized to provide the evidence and contact information.',
  ],
}

export function l3SubmissionIssue(error: ApiError, vi: boolean) {
  const field = Object.keys(error.errors).find((key) => Object.hasOwn(l3SubmissionMessages, key)) as
    keyof L3Draft | undefined
  if (!field) return null
  const fieldMessage = ['L3_SUBMISSION_INCOMPLETE', 'L3_EVIDENCE_REQUIRED'].includes(error.code)
    ? l3SubmissionMessages[field]?.[vi ? 0 : 1]
    : undefined
  return { field, message: fieldMessage ?? l3Error(error.code, vi) }
}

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
      ? 'Hồ sơ nhà cung cấp chưa đủ điều kiện gửi L3. Hãy kiểm tra trạng thái hồ sơ.'
      : 'Your supplier profile is not eligible for L3 submission. Check its status.'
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
