import { useEffect, useState } from 'react'
import { ApiError, request } from '../../../shared/api/client'
import type { AuthUser } from '../../auth/api/authApi'
import { buyerCategories, emptyBuyerProfile, readBuyerOnboarding, saveBuyerOnboarding } from '../model/buyerOnboarding'
import type { BuyerOnboarding } from '../model/buyerOnboarding'
import { emptySellerOnboarding, readSellerOnboarding, saveSellerOnboarding } from '../model/sellerOnboarding'
import type { SellerOnboarding } from '../model/sellerOnboarding'
import type { CertificateReview, CertificateStatus } from '../model/certificateVerification'

export type OnboardingRole = 'Buyer' | 'Seller'
export type RemoteOnboarding = {
  role: OnboardingRole
  draft: BuyerOnboarding | SellerOnboarding
  completed: boolean
  updatedAt: string
  version: string
}
export type VerificationCase = {
  id: string
  sellerProfileId: string
  companyName: string
  requestedLevel: number
  status: string
  snapshot: SellerOnboarding
  createdAt: string
  validUntil: string | null
  version: string
  certificateReviews?: CertificateReview[]
  certificateStatuses?: CertificateStatus[]
  decisions: {
    actorType: string
    action: string
    reason: string
    sourceNotes: string
    previousLevel: number
    resultingLevel: number
    createdAt: string
  }[]
}
export type Completion = { onboarding: RemoteOnboarding; trustLevel: number; verification: VerificationCase | null }
const versions = new Map<string, string>()
const queues = new Map<string, Promise<unknown>>()
let activeOwner: string | null = null
export function setOnboardingAccount(owner: string | null) {
  activeOwner = owner
}
function requireOwner(owner: string) {
  if (owner !== activeOwner) throw new DOMException('Account changed', 'AbortError')
}
const key = (owner: string, role: OnboardingRole) => `${owner}/${role}`
const pendingKey = (owner: string, role: OnboardingRole) => `vygo.onboarding.pending.${key(owner, role)}`
type PendingDraft = { draft: BuyerOnboarding | SellerOnboarding; version?: string }
function pendingDraft(owner: string, role: OnboardingRole): PendingDraft | null {
  try {
    return JSON.parse(localStorage.getItem(pendingKey(owner, role)) ?? 'null') as PendingDraft | null
  } catch {
    return null
  }
}
function markPending(owner: string, role: OnboardingRole, draft: unknown) {
  try {
    localStorage.setItem(pendingKey(owner, role), JSON.stringify({ draft, version: versions.get(key(owner, role)) }))
  } catch {
    /* In-memory form remains usable. */
  }
}
function acknowledge(owner: string, role: OnboardingRole, draft: unknown, version: string) {
  try {
    const pending = pendingDraft(owner, role)
    if (JSON.stringify(pending?.draft) === JSON.stringify(draft)) localStorage.removeItem(pendingKey(owner, role))
    else if (pending) localStorage.setItem(pendingKey(owner, role), JSON.stringify({ ...pending, version }))
  } catch {
    /* Do not turn a successful server save into an error. */
  }
}
export function reloadServerDraft(owner: string, role: OnboardingRole) {
  try {
    localStorage.removeItem(pendingKey(owner, role))
  } catch {
    /* Reload still retries the server read. */
  }
  location.reload()
}

export async function hydrateOnboarding(user: AuthUser) {
  requireOwner(user.id)
  const records = await request<RemoteOnboarding[]>('/api/v1/onboarding')
  requireOwner(user.id)
  for (const role of ['Buyer', 'Seller'] as const) {
    const record = records.find((r) => r.role === role)
    const pending = pendingDraft(user.id, role)
    if (pending) {
      if (pending.version) versions.set(key(user.id, role), pending.version)
      else versions.delete(key(user.id, role))
    } else if (record) versions.set(key(user.id, role), record.version)
    else versions.delete(key(user.id, role))
    if (role === 'Buyer') {
      const draft = (pending?.draft ?? record?.draft ?? readBuyerOnboarding(user)) as BuyerOnboarding
      saveBuyerOnboarding(user, {
        profile: { ...emptyBuyerProfile(user), ...draft?.profile, categories: buyerCategories(draft.profile) },
        step: draft?.step ?? 0,
        completed: record?.completed ?? false,
      })
    } else {
      const fallback = emptySellerOnboarding(user)
      const draft = (pending?.draft ?? record?.draft ?? readSellerOnboarding(user)) as SellerOnboarding
      saveSellerOnboarding(user, {
        ...fallback,
        ...draft,
        company: { ...fallback.company, ...draft.company },
        completed: record?.completed ?? false,
      })
    }
  }
}

function enqueue<T>(owner: string, role: OnboardingRole, task: () => Promise<T>): Promise<T> {
  const id = key(owner, role)
  const next = (queues.get(id) ?? Promise.resolve()).catch(() => undefined).then(task)
  queues.set(id, next)
  return next
}

export function saveRemoteDraft(owner: string, role: OnboardingRole, draft: unknown) {
  return enqueue(owner, role, async () => {
    requireOwner(owner)
    const response = await request<RemoteOnboarding>(`/api/v1/onboarding/${role}`, {
      method: 'PUT',
      body: { draft, expectedVersion: versions.get(key(owner, role)) },
    })
    versions.set(key(owner, role), response.version)
    acknowledge(owner, role, draft, response.version)
    return response
  })
}

export function completeOnboarding(
  owner: string,
  role: OnboardingRole,
  draft: unknown,
  selectedCertificateIds?: string[],
  productEmails?: { enabled: boolean; locale: 'vi' | 'en' },
) {
  return enqueue(owner, role, async () => {
    requireOwner(owner)
    const response = await request<Completion>(`/api/v1/onboarding/${role}/complete`, {
      method: 'POST',
      body: {
        draft,
        confirmed: true,
        expectedVersion: versions.get(key(owner, role)),
        selectedCertificateIds,
        productEmailEnabled: productEmails?.enabled,
        productEmailLocale: productEmails?.locale,
      },
      signal: AbortSignal.timeout(60_000),
    })
    versions.set(key(owner, role), response.onboarding.version)
    try {
      localStorage.removeItem(pendingKey(owner, role))
    } catch {
      /* Completion is persisted by the server. */
    }
    return response
  })
}

export function useOnboardingSave(owner: string, role: OnboardingRole, draft: unknown, enabled: boolean) {
  const [status, setStatus] = useState<'saving' | 'saved' | 'error' | 'conflict'>('saving')
  const [attempt, setAttempt] = useState(0)
  const serialized = JSON.stringify(draft)
  useEffect(() => {
    if (!enabled) return
    let active = true
    markPending(owner, role, JSON.parse(serialized))
    setStatus('saving')
    const timer = setTimeout(() => {
      void saveRemoteDraft(owner, role, JSON.parse(serialized))
        .then(() => {
          if (active) setStatus('saved')
        })
        .catch((error) => {
          if (active) setStatus(error instanceof ApiError && error.status === 409 ? 'conflict' : 'error')
        })
    }, 800)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [owner, role, serialized, enabled, attempt])
  return { status, retry: () => setAttempt((value) => value + 1), reload: () => reloadServerDraft(owner, role) }
}

export function onboardingError(error: unknown, vi: boolean) {
  const code = error instanceof ApiError ? error.code : ''
  const messages: Record<string, [string, string]> = {
    BUYER_PURCHASING_DETAILS_INVALID: [
      'Kiểm tra thông tin mua hàng bổ sung: tối đa 200 ký tự mỗi trường và chọn tiền tệ trong danh sách.',
      'Check additional purchasing details: up to 200 characters per field and a currency from the list.',
    ],
    CERTIFICATE_SELECTION_INVALID: [
      'Vui lòng chọn ít nhất một chứng nhận có trong danh sách để gửi thẩm định.',
      'Select at least one certificate from your list to submit for review.',
    ],
    CERTIFICATE_ALREADY_SUBMITTED: [
      'Chứng nhận đang chờ thẩm định hoặc đã được duyệt. Làm mới trạng thái; hãy tạo bản mới nếu cần cập nhật.',
      'A certificate is pending or approved. Refresh statuses; create a new version to update it.',
    ],
    PROFILE_CHANGED: [
      'Hồ sơ đã thay đổi ở phiên khác. Kiểm tra trạng thái lưu và chọn “Dùng bản trên hệ thống” để lấy bản mới.',
      'This profile changed in another session. Check the save status and choose “Use server version” to load the latest draft.',
    ],
    IDENTITY_DOCUMENT_REQUIRED: [
      'Tên hoặc mã số thuế đã thay đổi. Vui lòng tải giấy tờ mới phù hợp trước khi gửi.',
      'Your legal identity changed. Upload updated legal documents before submitting.',
    ],
    FILE_MISSING: [
      'Một tệp không còn trên hệ thống. Vui lòng chọn lại tệp ở bước tài liệu.',
      'A file is unavailable. Choose it again in the documents step.',
    ],
    CERTIFICATE_REQUIRED: [
      'Bổ sung tên, số, đơn vị cấp, phạm vi, tệp và ngày hết hạn hoặc khai báo không có ngày hết hạn cho từng chứng nhận.',
      'Complete each certificate’s name, number, issuer, scope, file and expiry date, or declare that it has no expiry date.',
    ],
    CERTIFICATE_EXPIRED: [
      'Chứng nhận đã hết hạn. Vui lòng cập nhật trước khi gửi.',
      'A certificate expired. Update it before submitting.',
    ],
    LEGAL_DOCUMENT_REQUIRED: [
      'Vui lòng bổ sung giấy tờ pháp lý phù hợp với loại hình người bán trước khi gửi hồ sơ thẩm định.',
      'Add the legal documents appropriate for your seller type before submitting for verification.',
    ],
    FILE_INVALID: [
      'Nội dung tệp không đúng định dạng hoặc vượt giới hạn. Vui lòng chọn bản PDF/ảnh hợp lệ.',
      'File contents or size are invalid. Choose a valid PDF or image.',
    ],
    FILE_QUOTA_EXCEEDED: [
      'Tài khoản đã đạt giới hạn lưu tệp. Vui lòng liên hệ hỗ trợ.',
      'Your account reached its file storage limit. Contact support.',
    ],
    DOCUMENT_REVOKED: [
      'Giấy tờ này đã bị thu hồi. Vui lòng nộp bằng chứng thay thế hợp lệ.',
      'These documents were revoked. Submit valid replacement evidence.',
    ],
  }
  return (
    messages[code]?.[vi ? 0 : 1] ??
    (vi
      ? 'Chưa lưu được lên hệ thống. Dữ liệu trên trang vẫn được giữ; vui lòng thử lại.'
      : 'Could not save to the server. Your form is preserved; please try again.')
  )
}
