import type { VerificationCase } from '../api/onboardingApi'
import type { SellerOnboarding, SellerCertificate } from './sellerOnboarding'
import { canSubmitCertificate, certificateState } from '../../suppliers/model/certificateRegister'

export function canSubmitDocumentCertificate(certificate: SellerCertificate, cases: VerificationCase[], now: number) {
  return (
    !cases.some(
      (record) =>
        record.requestedLevel === 2 &&
        ['Submitted', 'Approved'].includes(record.status) &&
        record.snapshot.certificates.some((item) => item.id === certificate.id),
    ) && canSubmitCertificate(certificateState(certificate, cases, now))
  )
}

export function needsLegalSubmission(draft: SellerOnboarding, cases: VerificationCase[]) {
  if (!draft.license) return false
  return !cases.some(
    (record) =>
      record.requestedLevel === 1 &&
      ['Submitted', 'Approved'].includes(record.status) &&
      record.snapshot.license?.id === draft.license?.id &&
      (['companyName', 'taxId', 'address', 'businessType'] as const).every(
        (field) => record.snapshot.company[field].trim() === draft.company[field].trim(),
      ),
  )
}
