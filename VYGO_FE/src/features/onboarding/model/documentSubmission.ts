import type { AuthUser } from '../../auth/api/authApi'
import { completeOnboarding } from '../api/onboardingApi'
import type { VerificationCase } from '../api/onboardingApi'
import { saveSellerOnboarding } from './sellerOnboarding'
import type { SellerOnboarding, SellerCertificate } from './sellerOnboarding'
import { canSubmitCertificate, certificateState } from '../../suppliers/model/certificateRegister'

export async function submitSellerDocuments(user: AuthUser, draft: SellerOnboarding, certificateIds: string[]) {
  const result = await completeOnboarding(user.id, 'Seller', { ...draft, declaration: true }, certificateIds)
  const saved = { ...(result.onboarding.draft as SellerOnboarding), completed: result.onboarding.completed }
  saveSellerOnboarding(user, saved)
  return saved
}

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
