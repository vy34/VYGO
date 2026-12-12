import { request } from '../../../shared/api/client'
import type { CertificateSource } from '../model/certificateVerification'
import type { VerificationCase } from './onboardingApi'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type BusinessReadReport = {
  status: string
  taxId: string | null
  extractedText?: string | null
  documentIdentity?: { taxId: string; companyName: string; address: string } | null
}

export type VerificationDecisionInput = {
  action: string
  reason: string
  sourceNotes: string
  expectedVersion: string
  documentsChecked: boolean
  identityChecked: boolean
  scopeChecked: boolean
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

/** Uploaded file ids look like `<owner>/<file>`; endpoints take the file part only. */
const fileSegment = (fileId: string) => encodeURIComponent(fileId.split('/').pop() ?? '')
// OCR and registry lookups can take a while; match the server-side budget.
const slowCall = () => AbortSignal.timeout(90_000)

export const verificationApi = {
  /** The signed-in seller's own cases, or every case when `admin` is true. */
  cases: (admin: boolean, signal?: AbortSignal) =>
    request<VerificationCase[]>(`/api/v1/onboarding/${admin ? 'admin/' : ''}verification`, { signal }),
  decide: (caseId: string, body: VerificationDecisionInput) =>
    request(`/api/v1/onboarding/admin/verification/${caseId}/decisions`, {
      method: 'POST',
      body,
      signal: body.action === 'Approve' ? AbortSignal.timeout(120_000) : undefined,
    }),
  reviewCertificate: (caseId: string, body: object) =>
    request<VerificationCase>(`/api/v1/onboarding/admin/verification/${caseId}/certificates`, {
      method: 'POST',
      signal: slowCall(),
      body,
    }),
  certificateSource: (name: string, signal?: AbortSignal) =>
    request<CertificateSource>(`/api/v1/onboarding/certificate-sources?name=${encodeURIComponent(name)}`, { signal }),

  readBusinessDocument: (fileId: string, rescan: boolean) =>
    request<BusinessReadReport>(
      `/api/v1/onboarding/files/${fileSegment(fileId)}/business-check?extractOnly=true${rescan ? '&rescan=true' : ''}`,
      { method: 'POST', signal: AbortSignal.timeout(120_000) },
    ),
}
