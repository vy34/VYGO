import { request } from '../../../shared/api/client'
import type { CertificateSource } from '../model/certificateVerification'
import type { VerificationCase } from './onboardingApi'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type BusinessCheckReport = {
  status: string
  taxId: string | null
  matchPercent: number | null
  checkedAt: string
  sourceUrl: string | null
  fields: { field: string; documentValue: string | null; registryValue: string | null; matches: boolean | null }[]
  identity?: {
    status: string
    fields: { field: string; declaredValue: string | null; documentValue: string | null; matches: boolean | null }[]
  } | null
}

export type VerificationSource = { host: string; name: string; enabled: boolean; version: string | null }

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
const sources = '/api/v1/admin/verification-sources'
// OCR and registry lookups can take a while; match the server-side budget.
const slowCall = () => AbortSignal.timeout(90_000)

export const verificationApi = {
  /** The signed-in seller's own cases, or every case when `admin` is true. */
  cases: (admin: boolean, signal?: AbortSignal) =>
    request<VerificationCase[]>(`/api/v1/onboarding/${admin ? 'admin/' : ''}verification`, { signal }),
  decide: (caseId: string, body: VerificationDecisionInput) =>
    request(`/api/v1/onboarding/admin/verification/${caseId}/decisions`, { method: 'POST', body }),
  reviewCertificate: (caseId: string, body: object) =>
    request<VerificationCase>(`/api/v1/onboarding/admin/verification/${caseId}/certificates`, {
      method: 'POST',
      signal: slowCall(),
      body,
    }),
  certificateSource: (name: string, signal?: AbortSignal) =>
    request<CertificateSource>(`/api/v1/onboarding/certificate-sources?name=${encodeURIComponent(name)}`, { signal }),

  businessCheck: (fileId: string, identity: unknown) =>
    request<BusinessCheckReport>(`/api/v1/onboarding/files/${fileSegment(fileId)}/business-check`, {
      method: 'POST',
      body: identity,
      signal: slowCall(),
    }),
  businessCheckProgress: (fileId: string, signal?: AbortSignal) =>
    request<{ stage: string }>(`/api/v1/onboarding/files/${fileSegment(fileId)}/business-check/progress`, { signal }),

  sources: (signal?: AbortSignal) => request<VerificationSource[]>(sources, { signal }),
  saveSource: (host: string, body: { name: string; enabled: boolean; expectedVersion: string | null }) =>
    request<VerificationSource>(`${sources}/${encodeURIComponent(host)}`, { method: 'PUT', body }),
}
