import { ApiError, request } from '../../../shared/api/client'

export type Membership = {
  plan: 'Free' | 'MemberDemo'
  demo: boolean
  validUntil: string | null
  rfqUsed: number
  rfqLimit: number
  matchingLimit: number
  advancedMatching: boolean
  period: string
}
export type RfqItem = {
  productId?: string | null
  name: string
  quantity: number
  unit: string
  specifications: string
}
export type RfqTerms = {
  deliveryMethod?: string
  market: string
  currency: string
  destination: string
  neededOn: string | null
  responseDeadline: string | null
  paymentTerms: string
  packaging: string
  sampleRequirements: string
  incoterm?: string
  incotermPlace?: string
  contactName?: string
  contactEmail?: string
}
export type RfqSnapshot = {
  revision: number
  subject: string
  message: string
  items: RfqItem[]
  terms: RfqTerms | null
  publishedAt: string
}
export type Rfq = {
  id: string
  number?: string
  revision?: number
  submittedAt?: string | null
  allowedActions?: string[]
  versions?: RfqSnapshot[]
  files?: { id: string; name: string }[]
  sellerId: string
  buyerName: string
  sellerName: string
  subject: string
  message: string
  items: RfqItem[]
  status: string
  version: string
  createdAt: string
  updatedAt: string
  isBuyer: boolean
  terms?: RfqTerms | null
  hasCommercialDocuments?: boolean
  hasSentQuotation?: boolean
  quotationId?: string | null
  kind: 'Quotation' | 'Sample'
  events: { actorRole: string; action: string; message: string; createdAt: string }[]
}
export type RfqDraft = {
  requestKey: string
  expectedVersion: string
  sellerId: string
  subject: string
  message: string
  items: RfqItem[]
  terms: RfqTerms
  kind: 'Quotation' | 'Sample'
  publishRevision: boolean
}
export type RfqPage = { items: Rfq[]; page: number; totalPages: number; totalCount: number }
export type Matching = {
  requireVerifiedL3Scope?: boolean
  items: {
    l3Match?: 'Full' | 'Category' | 'None'
    activeL3ScopeCount?: number
    sellerId: string
    name: string
    avatarDataUrl?: string | null
    province: string
    trustLevel: number
    score: number
    reviewedScope: string | null
    validUntil: string | null
    reasons: { code: string; value: string; reviewed: boolean }[]
    warnings: string[]
  }[]
  totalCount: number
  savedCriteriaTotalCount?: number
  limit: number
  advanced: boolean
  policyVersion: string
  category: string
  categories?: string[]
  minimumLevel: number
}
export const tradeApi = {
  membership: (signal?: AbortSignal) => request<Membership>('/api/v1/membership', { signal }),
  activate: () => request<Membership>('/api/v1/membership/demo', { method: 'POST', body: { confirmDemo: true } }),
  matching: (signal?: AbortSignal, requireVerifiedL3Scope?: boolean) =>
    request<Matching>(
      `/api/v1/matching${requireVerifiedL3Scope === undefined ? '' : `?requireVerifiedL3Scope=${requireVerifiedL3Scope}`}`,
      { signal },
    ),
  overviewMatching: (signal?: AbortSignal) => request<Matching>('/api/v1/matching/overview', { signal }),
  list: (
    page = 1,
    signal?: AbortSignal,
    filters: {
      kind?: string
      status?: string
      search?: string
      number?: string
      partner?: string
      subject?: string
      item?: string
      currency?: string
      createdFrom?: string
      createdBefore?: string
    } = {},
  ) => {
    const query = new URLSearchParams({ page: String(page) })
    if (filters.kind) query.set('kind', filters.kind)
    if (filters.status) query.set('status', filters.status)
    if (filters.search) query.set('search', filters.search)
    for (const key of ['number', 'partner', 'subject', 'item', 'currency', 'createdFrom', 'createdBefore'] as const) {
      if (filters[key]?.trim()) query.set(key, filters[key].trim())
    }
    return request<RfqPage>(`/api/v1/rfqs?${query}`, { signal })
  },
  detail: (id: string, signal?: AbortSignal) => request<Rfq>(`/api/v1/rfqs/${encodeURIComponent(id)}`, { signal }),
  create: (body: {
    sellerId: string
    requestKey: string
    subject: string
    message: string
    items: RfqItem[]
    kind?: 'Quotation' | 'Sample'
    terms?: RfqTerms
  }) => request<Rfq>('/api/v1/rfqs', { method: 'POST', body }),
  act: (id: string, expectedVersion: string, action: string, message: string, requestKey?: string) =>
    request<Rfq>(`/api/v1/rfqs/${encodeURIComponent(id)}/actions`, {
      method: 'POST',
      body: { expectedVersion, action, message, requestKey },
    }),
  saveDraft: (id: string | null, body: RfqDraft) =>
    request<Rfq>(id ? `/api/v1/rfqs/${id}/draft` : '/api/v1/rfqs/drafts', { method: id ? 'PUT' : 'POST', body }),
  upload: (id: string, file: File) => {
    const body = new FormData()
    body.append('file', file)
    return request(`/api/v1/rfqs/${id}/files`, { method: 'POST', body })
  },
  download: (id: string, file: string) => request<Blob>(`/api/v1/rfqs/${id}/files/${file}`, { responseType: 'blob' }),
}
export function quotationProgress(rfq: Rfq, vi: boolean) {
  if (rfq.hasSentQuotation)
    return vi
      ? rfq.isBuyer
        ? 'Đã nhận báo giá'
        : 'Đã gửi báo giá'
      : rfq.isBuyer
        ? 'Quotation received'
        : 'Quotation sent'
  if (!rfq.isBuyer && rfq.quotationId) return vi ? 'Đang lập báo giá' : 'Preparing quotation'
  return vi
    ? rfq.isBuyer
      ? 'Chưa nhận báo giá'
      : 'Chưa gửi báo giá'
    : rfq.isBuyer
      ? 'No quotation received'
      : 'No quotation sent'
}
export function tradeError(error: unknown, vi: boolean) {
  const code = error instanceof ApiError ? error.code : ''
  if (code === 'SAMPLE_WORKFLOW_RETIRED')
    return vi
      ? 'VYGO đã ngừng tạo yêu cầu mẫu. Lập RFQ và nêu yêu cầu chất lượng/kiểm nghiệm.'
      : 'New sample requests are retired. Use RFQs for quality and testing requirements.'
  if (code === 'SAMPLES_UNAVAILABLE')
    return vi ? 'Sản phẩm này hiện không cung cấp mẫu.' : 'Samples are currently unavailable for this product.'
  if (code === 'FULFILLMENT_ALREADY_CONFIRMED')
    return vi ? 'Bạn đã xác nhận hoàn tất. Vui lòng tải lại.' : 'You have already confirmed completion. Please reload.'
  const messages: Record<string, [string, string]> = {
    USE_ORDER_FULFILLMENT: [
      'RFQ không xác nhận hoàn tất mua bán. Giao nhận xử lý trong đơn hàng; yêu cầu mẫu chỉ đóng trao đổi.',
      'RFQs do not confirm a completed purchase. Record fulfillment through the order; sample requests only close their conversation.',
    ],
    RFQ_TERMS_REQUIRED: [
      'Nhập nơi giao/nhận trước khi gửi yêu cầu.',
      'Enter the delivery destination before submitting.',
    ],
    RFQ_ITEMS_INVALID: [
      'Kiểm tra tên hàng, lượng dương và tối đa 3 số lẻ.',
      'Check item names and positive quantities with up to 3 decimal places.',
    ],
    RFQ_DEADLINE_INVALID: [
      'Hạn nhận báo giá phải nằm trong tương lai.',
      'The response deadline must be in the future.',
    ],
    RFQ_HAS_COMMITMENT: [
      'Đã có điều kiện mua được chấp nhận. Điều chỉnh qua báo giá/đơn hàng, không sửa yêu cầu gốc.',
      'A commercial commitment exists. Amend the quotation/order rather than the original RFQ.',
    ],
    RFQ_PARTNER_IMMUTABLE: [
      'Đối tác và loại phiếu đã lưu không được đổi. Chép sang phiếu mới nếu cần.',
      'The partner and document type are locked. Copy to a new request if needed.',
    ],
    RFQ_FILE_LOCKED: ['Chỉ tải tệp vào bản nháp chưa gửi.', 'Files can only be added to an unsent draft.'],
    FILE_INVALID: ['Chỉ nhận PDF, PNG, JPEG hợp lệ, tối đa 5 MB.', 'Use a valid PDF, PNG or JPEG, up to 5 MB.'],
    INCOTERM_INVALID: ['Chọn Incoterm hợp lệ và nhập địa điểm cụ thể.', 'Choose a valid Incoterm and its named place.'],
    RFQ_LIMIT_REACHED: [
      'Bạn đã dùng hết lượt RFQ trong tháng. Có thể kích hoạt Member mô phỏng tại trang gói tài khoản.',
      'You reached your monthly RFQ limit. You can activate demo Member on the plans page.',
    ],
    REQUEST_CHANGED: [
      'Dữ liệu vừa thay đổi. Tải lại để xem trạng thái mới; nếu đang gửi RFQ, thử lại với cùng nội dung.',
      'The data changed. Reload the latest status; if sending an RFQ, retry with the same contents.',
    ],
    REQUEST_KEY_REUSED: [
      'Mã gửi này đã được dùng với nội dung khác. Kiểm tra danh sách RFQ trước khi tạo yêu cầu mới.',
      'This request key was used with different contents. Check your RFQ list before creating a new request.',
    ],
    SELLER_UNAVAILABLE: ['Nhà cung cấp hiện không nhận yêu cầu mới.', 'This supplier is not accepting new requests.'],
    PRODUCT_UNAVAILABLE: [
      'Sản phẩm hiện không công khai hoặc không thuộc nhà cung cấp đã chọn.',
      'This product is unavailable or belongs to another supplier.',
    ],
    SELF_RFQ_FORBIDDEN: [
      'Bạn không thể gửi yêu cầu báo giá cho chính mình.',
      'You cannot send an RFQ to yourself.',
    ],
    RFQ_CLOSED: [
      'Yêu cầu này đã kết thúc. Tải lại để xem trạng thái mới.',
      'This request has ended. Reload its latest status.',
    ],
    RFQ_NOT_FOUND: ['Không tìm thấy RFQ hoặc bạn không có quyền xem.', 'RFQ not found or you do not have access.'],
    BUYER_ONBOARDING_REQUIRED: [
      'Hoàn tất thông tin và nhu cầu Buyer trước khi tiếp tục.',
      'Complete your Buyer profile and sourcing needs first.',
    ],
  }
  return (
    messages[code]?.[vi ? 0 : 1] ??
    (vi
      ? 'Chưa thực hiện được. Dữ liệu đã nhập được giữ lại; vui lòng thử lại.'
      : 'Could not complete the request. Your input is preserved; please retry.')
  )
}
export const rfqStatus = (status: string, vi: boolean) =>
  ({
    Draft: ['Lập chứng từ', 'Draft'],
    Open: ['Đang nhận báo giá', 'Open for quotations'],
    Submitted: ['Đã gửi (lịch sử)', 'Submitted (legacy)'],
    Responded: ['Đã phản hồi (lịch sử)', 'Responded (legacy)'],
    Declined: ['Đã từ chối', 'Declined'],
    Cancelled: ['Đã hủy', 'Cancelled'],
    Closed: ['Đã đóng yêu cầu', 'Closed'],
    Completed: ['Hoàn tất theo luồng cũ', 'Legacy completion'],
  })[status]?.[vi ? 0 : 1] ?? status
