import { request } from '../../../shared/api/client'

export type L3Draft = {
  category: string
  tradeType: string
  source: string
  orderId: string | null
  agreementId: string | null
  deliveryProofId: string | null
  partnerCompany: string
  country: string
  contactName: string
  contactRole: string
  contactEmail: string
  partnerWebsite: string
  tradeReference: string
  tradeDate: string | null
  scope: string
  billOfLadingId: string | null
  certificateOfOriginId: string | null
  consent: boolean
}
export type L3Policy = { version: string; tradeAgeMonths: number; referenceAgeDays: number; grantMonths: number }
export type L3Eligibility = {
  enabled: boolean
  policyApproved: boolean
  issuanceReady: boolean
  blockers: string[]
  policy: L3Policy
  activeApplication?: Pick<L3Row, 'id' | 'state'> | null
}
export type L3Review = {
  identityResult?: string
  tradeResult?: string
  scopeResult?: string
  discrepancyNotes?: string
  verifiedCategory: string
  verifiedCountry: string
  verifiedScope: string
  independentSource: string
  contactChannel: string
  confirmedBy: string
  method: string
  findings: string
  checkedOn: string | null
  evidenceId: string | null
  identityChecked: boolean
  tradeChecked: boolean
  scopeChecked: boolean
}
export type L3Evidence = { id: string; kind: string; name: string; type: string; size: number; scanState: string }
export type L3Row = {
  id: string
  companyName: string
  revision: number
  state: string
  updatedAt: string
  version: string
  validUntil?: string | null
}
export type L3Page = { items: L3Row[]; totalCount: number; page: number; pageSize: number }
export type L3Detail = L3Row & {
  draft: L3Draft
  policy: L3Policy | null
  review: L3Review | null
  reviewerId: string | null
  approverId: string | null
  validUntil: string | null
  evidence: L3Evidence[]
  events: { action: string; details: string; createdAt: string }[]
  allowedActions: string[]
  grantedScope?: string | null
  maximumValidUntil?: string | null
  legalIdentity?: { companyName: string; taxId: string; address: string } | null
  orderEvidence?: {
    number: string
    buyerName: string
    destination: string
    completedAt: string
    items: string[]
    confirmedDeliveries: number
  } | null
  issuanceReady: boolean
}
export type L3MfaStatus = { enabled: boolean; recent: boolean; reviewer: boolean; approver: boolean }
const base = '/api/v1/verification/l3'
export type L3OrderPage = {
  items: { id: string; number: string; buyerName: string; destination: string; completedAt: string }[]
  totalCount: number
  page: number
  pageSize: number
}
export const l3Api = {
  orders: (page: number, signal?: AbortSignal) => request<L3OrderPage>(`${base}/orders?page=${page}`, { signal }),
  eligibility: (signal?: AbortSignal) => request<L3Eligibility>(`${base}/eligibility`, { signal }),
  list: (page: number, signal?: AbortSignal) => request<L3Page>(`${base}/applications?page=${page}`, { signal }),
  pendingCount: (signal?: AbortSignal) => request<number>(`${base}/applications/pending-count`, { signal }),
  detail: (id: string) => request<L3Detail>(`${base}/applications/${id}`),
  act: (id: string | null, action: string, body: unknown) =>
    request<L3Detail>(id ? `${base}/applications/${id}/${action}` : `${base}/applications`, { method: 'POST', body }),
  upload: (id: string, kind: string, file: File) => {
    const body = new FormData()
    body.append('kind', kind)
    body.append('file', file)
    return request<L3Evidence>(`${base}/applications/${id}/evidence`, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(90_000),
    })
  },
  file: (id: string) => request<Blob>(`${base}/evidence/${id}`, { responseType: 'blob' }),
  rescan: (id: string) =>
    request<L3Evidence>(`${base}/evidence/${id}/rescan`, { method: 'POST', signal: AbortSignal.timeout(90_000) }),
  mfa: () => request<L3MfaStatus>('/api/v1/auth/l3-mfa'),
  setup: (password: string) =>
    request<{ key: string; uri: string }>('/api/v1/auth/l3-mfa/setup', { method: 'POST', body: { password } }),
  rotate: (password: string, code: string, recoveryCode: boolean) =>
    request<{ key: string; uri: string }>('/api/v1/auth/l3-mfa/rotate', {
      method: 'POST',
      body: { password, code, recoveryCode },
    }),
  verify: (action: string, password: string, code: string, recoveryCode: boolean) =>
    request<string[]>(`/api/v1/auth/l3-mfa/${action}`, { method: 'POST', body: { password, code, recoveryCode } }),
}

const errors: Record<string, [string, string]> = {
  L3_RENEWAL_SCOPE_CHANGED: [
    'Gia hạn phải giữ nhóm hàng và quốc gia của phạm vi cũ. Tạo hồ sơ mới để đề nghị phạm vi khác.',
    'Renewals must keep the original category and country. Create a new application for a different scope.',
  ],
  L3_ORDER_CHANGED: [
    'Thông tin đơn đã đổi từ lúc nộp. Tạo bản bổ sung để thẩm định lại.',
    'Order evidence changed after submission. Create a revision for a new review.',
  ],
  L3_SCOPE_REQUIRED: [
    'Chọn nhóm hàng và quốc gia đã xác minh khớp hồ sơ đề nghị.',
    'Select the verified category and country matching the application.',
  ],
  L3_ORDER_INVALID: [
    'Chọn đơn VYGO đã hoàn tất của bạn và đúng loại giao dịch.',
    'Select your completed VYGO order with the matching trade type.',
  ],
  L3_ORDER_ON_HOLD: [
    'Đơn có vụ việc hoặc đang bị tạm giữ; cần xử lý trước khi xét L3.',
    'Resolve the order dispute or hold before L3 review.',
  ],
  L3_DISABLED: ['Luồng L3 đang tắt.', 'L3 applications are disabled.'],
  L3_SELLER_PROFILE_REQUIRED: ['Hoàn tất hồ sơ Seller trước khi gửi L3.', 'Complete your seller profile first.'],
  L3_SELLER_SUSPENDED: ['Hồ sơ nhà cung cấp đang bị đình chỉ.', 'The supplier profile is suspended.'],
  L3_VALID_L1_L2_REQUIRED: [
    'Cần L1 và L2 còn hiệu lực của cùng chủ thể.',
    'Valid L1 and L2 approvals for the same entity are required.',
  ],
  L3_POLICY_NOT_APPROVED: [
    'Chính sách L3 chưa được bật để tiếp nhận hồ sơ.',
    'The L3 policy is not enabled for submissions.',
  ],
  L3_SCANNER_UNAVAILABLE: [
    'Chưa cấu hình dịch vụ quét tệp. Tệp chờ quét chưa dùng để xét duyệt.',
    'File scanning is not configured. Pending files cannot support verification.',
  ],
  L3_PRODUCTION_STORAGE_REQUIRED: [
    'Kho bằng chứng hiện chưa sẵn sàng cho cấp L3 thật.',
    'Evidence storage is not ready for real L3 issuance.',
  ],
  L3_STORAGE_NOT_PRIVATE: [
    'Kho bằng chứng chưa ở chế độ riêng tư. Cần quản trị hệ thống kiểm tra cấu hình.',
    'Evidence storage is not private. Contact the system administrator.',
  ],
  L3_STORAGE_UNAVAILABLE: [
    'Chưa kết nối được kho bằng chứng. Giữ nội dung và thử lại sau.',
    'Evidence storage is unavailable. Keep your entries and retry later.',
  ],
  L3_ISSUANCE_NOT_READY: ['Hệ thống chưa sẵn sàng cấp L3.', 'L3 issuance is unavailable.'],
  L3_PERMISSION_REQUIRED: [
    'Tài khoản chưa được cấp quyền thẩm định/phê duyệt L3.',
    'L3 review or approval permission has not been assigned to this account.',
  ],
  L3_MFA_REQUIRED: [
    'Xác thực bằng mật khẩu và mã bảo mật trước khi tiếp tục.',
    'Verify your password and security code to continue.',
  ],
  L3_MFA_INVALID: [
    'Mật khẩu hoặc mã bảo mật chưa đúng; tài khoản có thể tạm bị khóa sau nhiều lần sai.',
    'Invalid password or security code. Repeated failures may temporarily lock the account.',
  ],
  L3_MFA_CODE_USED: [
    'Mã này vừa được dùng. Chờ mã mới hoặc dùng mã khôi phục khác.',
    'This code was just used. Wait for a new code or use another recovery code.',
  ],
  L3_MFA_STATE_CHANGED: [
    'Trạng thái xác thực đã thay đổi. Tải lại trang.',
    'Security settings changed. Reload the page.',
  ],
  L3_CASE_CHANGED: [
    'Hồ sơ đã thay đổi. Giữ nội dung đang nhập, tải lại hồ sơ để đối chiếu trước khi thử lại.',
    'The application changed. Keep your entries and reload to compare before retrying.',
  ],
  L3_ACTIVE_APPLICATION_EXISTS: [
    'Bạn đã có hồ sơ L3 đang xử lý. Làm mới hồ sơ để mở lại.',
    'An active L3 application already exists. Refresh submissions to open it.',
  ],
  L3_SUBMISSION_INCOMPLETE: [
    'Điền đủ nhóm hàng, giao dịch, quốc gia, đối tác, người tham chiếu và xác nhận quyền cung cấp dữ liệu.',
    'Complete the category, trade, country, partner, reference contact and data permission confirmation.',
  ],
  L3_EVIDENCE_REQUIRED: [
    'Chọn đủ bằng chứng đúng loại cho hồ sơ này.',
    'Select the required evidence of the correct type for this application.',
  ],
  L3_DISTINCT_DOCUMENTS_REQUIRED: [
    'Hai bằng chứng giao dịch phải có nội dung khác nhau.',
    'The two trade evidence documents must have different contents.',
  ],
  L3_FILE_LIMIT: [
    'Đã đạt giới hạn 30 tệp/hồ sơ hoặc 300 tệp/tài khoản. Liên hệ quản trị để xử lý dung lượng.',
    'The limit of 30 files per application or 300 files per account was reached. Contact an administrator.',
  ],
  L3_EVIDENCE_NOT_CLEAN: [
    'Tệp chưa quét sạch hoặc không an toàn. Chờ quét hoặc nộp tệp khác.',
    'The file has not passed scanning. Retry scanning or provide another file.',
  ],
  L3_FILE_INVALID: ['Chọn PDF, PNG hoặc JPEG, tối đa 15 MB.', 'Choose a PDF, PNG or JPEG file up to 15 MB.'],
  L3_FILE_INTEGRITY_FAILED: [
    'Nội dung tệp không khớp bằng chứng đã lưu. Cần kiểm tra lại.',
    'File contents do not match the recorded evidence. Review is required.',
  ],
  L3_REFERENCE_CHECK_REQUIRED: [
    'Hoàn tất xác minh tham chiếu, checklist và bằng chứng kết quả.',
    'Complete the reference check, checklist and supporting evidence.',
  ],
  L3_REFERENCE_EXPIRED: [
    'Kết quả xác minh tham chiếu đã quá hạn; cần thẩm định lại.',
    'The reference check is too old and must be repeated.',
  ],
  L3_REVIEW_REQUIRED: ['Hoàn tất bước thẩm định trước khi phê duyệt L3.', 'Complete the review before approving L3.'],
  L3_VALIDITY_INVALID: [
    'Hạn L3 phải trong giới hạn chính sách và không vượt hạn L1/L2.',
    'L3 validity must fit the policy and its L1/L2 dependencies.',
  ],
  L3_REASON_REQUIRED: [
    'Nhập lý do tối thiểu 10 ký tự và ngày hết hạn nếu phê duyệt.',
    'Enter at least 10 characters of reasoning and an expiry date when approving.',
  ],
  L3_STATE_INVALID: [
    'Thao tác không còn phù hợp với trạng thái hồ sơ. Tải lại để kiểm tra.',
    'This action is no longer available. Reload the application.',
  ],
  L3_NOT_FOUND: [
    'Không tìm thấy hồ sơ hoặc bạn chưa được phân công truy cập.',
    'Application not found or access has not been assigned.',
  ],
  L3_POLICY_CHANGED: [
    'Chính sách đã đổi. Hồ sơ cần gửi lại theo chính sách hiện hành.',
    'The policy changed. Resubmit under the current policy.',
  ],
}
export function l3Error(code: string, vi: boolean) {
  return (
    errors[code]?.[vi ? 0 : 1] ??
    (vi
      ? 'Chưa thực hiện được. Kiểm tra kết nối và thử lại; nội dung đang nhập được giữ nguyên.'
      : 'Could not complete the request. Check your connection and retry; your entries have been kept.')
  )
}
export const l3States: Record<string, [string, string]> = {
  Draft: ['Bản nháp', 'Draft'],
  Submitted: ['Chờ thẩm định', 'Submitted'],
  UnderReview: ['Đang thẩm định', 'Under review'],
  ReadyForApproval: ['Chờ phê duyệt', 'Awaiting approval'],
  Approved: ['Đã cấp L3', 'L3 granted'],
  ChangesRequested: ['Cần bổ sung', 'Changes requested'],
  Rejected: ['Từ chối', 'Rejected'],
  Withdrawn: ['Đã rút', 'Withdrawn'],
  Superseded: ['Đã có bản thay thế', 'Superseded'],
  Revoked: ['Đã thu hồi', 'Revoked'],
  Expired: ['Hết hiệu lực', 'Expired'],
}
