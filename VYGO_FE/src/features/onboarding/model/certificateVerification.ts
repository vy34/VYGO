import { ApiError, request } from '../../../shared/api/client'
import type { SellerAttachment } from './sellerOnboarding'
import type { VerificationCase } from '../api/onboardingApi'

export type CertificateOcrReport = {
  status: string
  fileSha256: string
  checkedAt: string
  fields: Record<string, string>
  text: string
}
export type CertificateSource = { name: string; lookupUrl: string | null; registrationOnly: boolean }
export type CertificateStatus = { certificateId: string; outcome: string; checkedAt: string; validUntil: string | null }
export type CertificateReview = CertificateStatus & {
  id: string
  fileId: string
  fileSha256: string
  method: string
  sourceUrl: string
  recordId: string
  number: string
  issuer: string
  companyName: string
  address: string
  scope: string
  registryStatus: string
  evidenceFile: SellerAttachment | null
  evidenceSha256: string | null
  notes: string
  reviewerId: string
  sourceChecked: boolean
  identityChecked: boolean
  scopeChecked: boolean
  sourceHasNoExpiry: boolean
  ocr: CertificateOcrReport
}

export function readyForL2(current: VerificationCase, now: number) {
  return (
    current.snapshot.certificates.length > 0 &&
    current.snapshot.certificates.every((c) => {
      const r = current.certificateReviews?.filter((r) => r.certificateId === c.id).at(-1)
      return (
        r?.outcome === 'Verified' &&
        r.registryStatus === 'Active' &&
        r.fileId === c.file?.id &&
        r.sourceChecked &&
        r.identityChecked &&
        r.scopeChecked &&
        ((r.sourceHasNoExpiry && !r.validUntil) || (!!r.validUntil && Date.parse(r.validUntil) >= now)) &&
        Date.parse(r.checkedAt) <= now &&
        Date.parse(r.checkedAt) >= now - 30 * 86400_000
      )
    })
  )
}

const pending = new Map<string, Promise<CertificateOcrReport>>()
export function readCertificate(fileId: string) {
  const existing = pending.get(fileId)
  if (existing) return existing
  const result = request<CertificateOcrReport>(
    `/api/v1/onboarding/files/${encodeURIComponent(fileId.split('/').pop() ?? '')}/certificate-ocr`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(90_000),
    },
  )
  pending.set(fileId, result)
  void result
    .finally(() => {
      if (pending.get(fileId) === result) pending.delete(fileId)
    })
    .catch(() => {})
  return result
}

export function certificateOutcome(outcome: string | undefined, vi: boolean) {
  const labels: Record<string, [string, string]> = {
    Pending: ['Chờ xác minh', 'Awaiting verification'],
    Verified: ['Đã đối chiếu nguồn cấp', 'Source verified'],
    Mismatch: ['Thông tin không khớp', 'Information mismatch'],
    NotFound: ['Chưa tìm thấy trên nguồn tra cứu', 'Not found in source'],
    LookupUnavailable: ['Chưa tra cứu được', 'Lookup unavailable'],
  }
  return labels[outcome ?? '']?.[vi ? 0 : 1] ?? (vi ? 'Chờ đối chiếu nguồn cấp' : 'Awaiting source verification')
}

export function certificateError(error: unknown, vi: boolean) {
  const messages: Record<string, [string, string]> = {
    BASIC_VERIFICATION_REQUIRED: [
      'Duyệt L1 của cùng chủ thể và bộ giấy tờ pháp lý trước khi duyệt L2.',
      'Approve L1 for the same identity and legal documents before approving L2.',
    ],
    REVIEW_CHECKLIST_REQUIRED: [
      'Hoàn thành đủ kiểm tra và ghi nguồn đối chiếu trước khi duyệt hồ sơ.',
      'Complete every check and record verification sources before approval.',
    ],
    CASE_CHANGED: [
      'Hồ sơ đã thay đổi. Làm mới trước khi tiếp tục.',
      'The submission changed. Refresh before continuing.',
    ],
    CERTIFICATE_SOURCE_INVALID: [
      'Dùng đường dẫn HTTPS từ tên miền được chấp nhận cho chứng nhận này.',
      'Use an HTTPS link from an approved domain for this certificate.',
    ],
    CERTIFICATE_NUMBER_MISMATCH: [
      'Số trên nguồn không khớp số đã nộp. Ghi kết quả “Không khớp” hoặc yêu cầu người bán bổ sung.',
      'The source number differs from the submission. Record a mismatch or request changes.',
    ],
    CERTIFICATE_NOT_ACTIVE: [
      'Chọn trạng thái “Đang có hiệu lực” và nhập ngày hết hạn còn hiệu lực, hoặc xác nhận nguồn không quy định ngày hết hạn.',
      'Select Active and enter a current expiry date, or confirm that the source specifies no expiry.',
    ],
    CERTIFICATE_CHECKLIST_REQUIRED: [
      'Bổ sung thông tin đối chiếu và hoàn thành cả ba mục kiểm tra.',
      'Complete the source review details and all three checks.',
    ],
    CERTIFICATE_SOURCE_EVIDENCE_REQUIRED: [
      'Tệp bằng chứng phải hợp lệ và khác tệp chứng chỉ người bán đã nộp.',
      'The evidence file must be valid and distinct from the seller’s original certificate.',
    ],
    CERTIFICATE_VERIFICATION_REQUIRED: [
      'Mỗi chứng chỉ cần được xác minh riêng trong 30 ngày gần nhất và còn hiệu lực trước khi duyệt L2.',
      'Every certificate needs a current source review within the last 30 days before L2 approval.',
    ],
    REGISTRATION_NOT_CERTIFICATION: [
      'Đăng ký cơ sở FDA không được dùng làm chứng nhận để cấp L2.',
      'FDA facility registration cannot be used as certification for L2.',
    ],
    FILE_INTEGRITY_FAILED: [
      'Nội dung file không khớp bản đã lưu. Cần kiểm tra lại bằng chứng.',
      'The file no longer matches its saved hash. Review the evidence.',
    ],
    FILE_NOT_FOUND: ['Không tìm thấy tệp chứng chỉ gốc.', 'The original certificate file could not be found.'],
    FILE_MISSING: [
      'Không tìm thấy tệp chứng chỉ gốc hoặc tệp bằng chứng đã chọn.',
      'The original certificate or the selected evidence file could not be found.',
    ],
  }
  return (
    messages[error instanceof ApiError ? error.code : '']?.[vi ? 0 : 1] ??
    (vi
      ? 'Chưa lưu được kết quả xác minh. Kiểm tra thông tin và thử lại.'
      : 'Could not save the verification. Check the details and retry.')
  )
}
