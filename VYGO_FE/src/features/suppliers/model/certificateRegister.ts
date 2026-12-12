import type { VerificationCase } from '../../onboarding/api/onboardingApi'
import type { SellerCertificate } from '../../onboarding/model/sellerOnboarding'

export const certificateStates = {
  draft: ['Chưa gửi', 'Not submitted'],
  pending: ['Chờ thẩm định', 'Awaiting review'],
  changes: ['Cần bổ sung', 'Changes requested'],
  approved: ['Đã duyệt', 'Approved'],
  rejected: ['Bị từ chối', 'Rejected'],
  expired: ['Hết hiệu lực', 'Expired'],
  revoked: ['Đã thu hồi', 'Revoked'],
  superseded: ['Đã thay thế', 'Superseded'],
  withdrawn: ['Đã rút', 'Withdrawn'],
} as const
export type CertificateState = keyof typeof certificateStates
export function sameCertificate(a: SellerCertificate, b: SellerCertificate) {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.number === b.number &&
    a.issuer === b.issuer &&
    a.scope === b.scope &&
    a.expiry === b.expiry &&
    !!a.noExpiry === !!b.noExpiry &&
    a.file?.id === b.file?.id
  )
}
export function certificateHistory(certificate: SellerCertificate, cases: VerificationCase[]) {
  return cases
    .filter((c) => c.requestedLevel === 2 && c.snapshot.certificates.some((item) => item.id === certificate.id))
    .sort(
      (a, b) =>
        Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
        Number(a.status === 'Withdrawn') - Number(b.status === 'Withdrawn'),
    )
}
export function certificateState(
  certificate: SellerCertificate,
  cases: VerificationCase[],
  now: number,
): CertificateState {
  const history = certificateHistory(certificate, cases)
  const latest = history[0]
  // A submitted identity stays locked even if a local draft was subsequently changed.
  if (latest?.status === 'Submitted') return 'pending'
  if (latest?.status === 'Withdrawn') return 'withdrawn'
  if (latest?.status === 'Approved' && !latest.snapshot.certificates.some((c) => sameCertificate(c, certificate)))
    return 'approved'
  if (!latest || !latest.snapshot.certificates.some((c) => sameCertificate(c, certificate))) return 'draft'
  const outcome = latest.certificateStatuses?.find((c) => c.certificateId === certificate.id)
  if (latest.status === 'Revoked') return 'revoked'
  if (latest.status === 'Rejected') return 'rejected'
  if (latest.status === 'ChangesRequested') return 'changes'
  if (latest.status === 'Superseded') return 'superseded'
  if (
    latest.status === 'Expired' ||
    (!certificate.noExpiry && !!certificate.expiry && Date.parse(`${certificate.expiry}T23:59:59.999Z`) < now) ||
    (!!outcome?.validUntil && Date.parse(outcome.validUntil) <= now)
  )
    return 'expired'
  if (latest.status === 'Approved') return 'approved'
  return 'pending'
}
export function canSubmitCertificate(state: CertificateState) {
  return ['draft', 'changes', 'rejected', 'superseded'].includes(state)
}
