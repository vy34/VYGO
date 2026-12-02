import { request } from '../../../shared/api/client'

export type ProductText = { vi: string; en: string }
export type ProductSpecification = { nameVi: string; nameEn: string; valueVi: string; valueEn: string }
export type ProductMedia = {
  assetId: string
  kind: 'image' | 'video'
  captionVi: string
  captionEn: string
  lotCode: string
}
export type ProductCertificate = {
  assetId: string
  name: string
  issuer: string
  number: string
  issuedOn: string | null
  expiresOn: string | null
  scope: string
  /** Public responses only: machine translation when the seller wrote the scope in Vietnamese. */
  scopeEn?: string
}
export type ProductContent = {
  highlights: ProductText[]
  specifications: ProductSpecification[]
  media: ProductMedia[]
  certificates: ProductCertificate[]
  leadTime: ProductText
  delivery: ProductText
  shippingFee: ProductText
  payment: ProductText
  claims: ProductText
  samplesAvailable: boolean | null
  samplePolicy: ProductText
}
export const emptyProductContent = (): ProductContent => ({
  highlights: [],
  specifications: [],
  media: [],
  certificates: [],
  leadTime: { vi: '', en: '' },
  delivery: { vi: '', en: '' },
  shippingFee: { vi: '', en: '' },
  payment: { vi: '', en: '' },
  claims: { vi: '', en: '' },
  samplesAvailable: null,
  samplePolicy: { vi: '', en: '' },
})
export const contentText = (text: ProductText | undefined, locale: 'vi' | 'en') =>
  (locale === 'en' && text?.en ? text.en : text?.vi) || ''
export type ProductReview = {
  id: string
  buyerName: string
  quality: number
  delivery: number
  communication: number
  comment: string
  photos: string[]
  createdAt: string
  sellerReply: string | null
  repliedAt: string | null
}
export type ProductReviewPage = {
  items: ProductReview[]
  totalCount: number
  page: number
  totalPages: number
  average: number | null
  quality: number | null
  delivery: number | null
  communication: number | null
}
export type ReviewEligibility = { rfqId: string; subject: string }
export type SaveReview = {
  rfqId: string
  quality: number
  delivery: number
  communication: number
  comment: string
  photos: string[]
}
const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')
export const productAssetUrl = (product: string, asset: string) =>
  `${apiBase}/api/v1/products/${encodeURIComponent(product)}/assets/${encodeURIComponent(asset)}`
export const productExperienceApi = {
  upload: (file: File, kind: string, reviewProduct?: string) => {
    const body = new FormData()
    body.append('file', file)
    body.append('kind', kind)
    return request<{ id: string; kind: string }>(
      reviewProduct
        ? `/api/v1/products/${encodeURIComponent(reviewProduct)}/review-images`
        : '/api/v1/seller/product-assets',
      { method: 'POST', body, signal: AbortSignal.timeout(120_000) },
    )
  },
  preview: (id: string, signal: AbortSignal) =>
    request<Blob>(`/api/v1/seller/product-assets/${encodeURIComponent(id)}`, { responseType: 'blob', signal }),
  reviews: (product: string, page: number, signal?: AbortSignal) =>
    request<ProductReviewPage>(`/api/v1/products/${encodeURIComponent(product)}/reviews?page=${page}`, {
      auth: false,
      signal,
    }),
  eligibility: (product: string, signal?: AbortSignal) =>
    request<ReviewEligibility[]>(`/api/v1/products/${encodeURIComponent(product)}/review-eligibility`, { signal }),
  canReply: (product: string, signal?: AbortSignal) =>
    request<boolean>(`/api/v1/products/${encodeURIComponent(product)}/review-permission`, { signal }),
  review: (product: string, body: SaveReview) =>
    request<ProductReview>(`/api/v1/products/${encodeURIComponent(product)}/reviews`, { method: 'POST', body }),
  reply: (product: string, review: string, message: string) =>
    request<ProductReview>(
      `/api/v1/products/${encodeURIComponent(product)}/reviews/${encodeURIComponent(review)}/reply`,
      { method: 'POST', body: { message } },
    ),
}
export const productContentMessages = {
  vi: {
    highlights: 'Đặc điểm nổi bật',
    specifications: 'Thông số sản phẩm',
    media: 'Ảnh & video thực tế',
    certificates: 'Chất lượng & chứng từ',
    terms: 'Đặt hàng & giao nhận',
    reviews: 'Đánh giá',
    add: 'Thêm',
    remove: 'Xóa',
    vi: 'Tiếng Việt',
    en: 'Tiếng Anh (không bắt buộc)',
    name: 'Tên thông số',
    value: 'Giá trị',
    caption: 'Chú thích',
    lot: 'Mã lô',
    certificate: 'Tên chứng từ',
    issuer: 'Đơn vị cấp',
    number: 'Số chứng từ',
    issuedOn: 'Ngày cấp',
    expiresOn: 'Ngày hết hạn',
    scope: 'Phạm vi áp dụng',
    leadTime: 'Thời gian chuẩn bị',
    delivery: 'Nơi giao / điều kiện giao',
    shippingFee: 'Phí vận chuyển',
    payment: 'Điều kiện thanh toán',
    claims: 'Xử lý hàng không đúng quy cách',
    samplesAvailable: 'Cung cấp mẫu',
    samplePolicy: 'Lượng mẫu, phí mẫu & vận chuyển',
    yes: 'Có cung cấp mẫu',
    no: 'Không cung cấp mẫu',
    unknown: 'Chưa khai báo',
    sample: 'Yêu cầu mẫu',
    uploadMedia: 'Thêm ảnh / video',
    uploadDocument: 'Thêm chứng từ PDF',
    uploading: 'Đang tải…',
    uploadHint: 'Ảnh JPG/PNG/WebP ≤ 5 MB · video MP4 ≤ 25 MB · chứng từ PDF ≤ 10 MB.',
    sellerDeclared: 'Chứng từ do người bán cung cấp; chưa được VYGO xác minh cho sản phẩm này.',
    expired: 'Đã hết hạn',
    viewDocument: 'Tải chứng từ',
    noCertificates: 'Chưa có chứng từ chất lượng được cung cấp.',
    noTerms: 'Liên hệ nhà cung cấp để thống nhất điều kiện.',
    noReviews: 'Chưa có đánh giá',
    noReviewsHint: 'Đánh giá sẽ xuất hiện sau khi người mua và người bán xác nhận giao dịch hoàn tất.',
    verifiedTrade: 'Giao dịch được hai bên xác nhận',
    quality: 'Chất lượng hàng',
    deliveryScore: 'Giao hàng',
    communication: 'Trao đổi',
    writeReview: 'Đánh giá sản phẩm',
    reviewHint:
      'Chỉ người mua có giao dịch mua hàng hoàn tất, được hai bên xác nhận, mới được đánh giá sản phẩm. Yêu cầu mẫu không tính là giao dịch mua hàng.',
    transaction: 'Giao dịch',
    comment: 'Chia sẻ trải nghiệm thực tế',
    send: 'Gửi đánh giá',
    reply: 'Phản hồi từ nhà cung cấp',
    replyAction: 'Gửi phản hồi',
    reviewPhotos: 'Thêm ảnh thực tế',
    overallRating: 'Đánh giá tổng quan',
    replyPlaceholder: 'Chia sẻ phản hồi của bạn với người mua…',
    reviewCommentHint: 'Tối thiểu 10 ký tự',
    reviewPhotoHint: 'Tối đa 4 ảnh JPG/PNG/WebP, mỗi ảnh ≤ 5 MB',
    retry: 'Thử lại',
    previous: 'Trước',
    next: 'Sau',
    saving: 'Đang lưu…',
    failed: 'Chưa thực hiện được. Vui lòng kiểm tra nội dung và thử lại.',
    detailHint:
      'Bổ sung thông tin thực tế để người mua đánh giá nguồn hàng. Các mục này không bắt buộc; chứng từ gắn với đúng phạm vi và lô hàng.',
    specHint:
      'Ví dụ với gạo: giống, vụ thu hoạch, tỷ lệ tấm, độ ẩm, hạn sử dụng, bảo quản. Với nhóm hàng khác, nhập thông số tương ứng.',
  },
  en: {
    highlights: 'Product highlights',
    specifications: 'Product specifications',
    media: 'Real photos & video',
    certificates: 'Quality & documents',
    terms: 'Ordering & delivery',
    reviews: 'Reviews',
    add: 'Add',
    remove: 'Remove',
    vi: 'Vietnamese',
    en: 'English (optional)',
    name: 'Specification',
    value: 'Value',
    caption: 'Caption',
    lot: 'Lot code',
    certificate: 'Document name',
    issuer: 'Issuer',
    number: 'Document number',
    issuedOn: 'Issued on',
    expiresOn: 'Expires on',
    scope: 'Scope',
    leadTime: 'Preparation time',
    delivery: 'Delivery location / terms',
    shippingFee: 'Shipping costs',
    payment: 'Payment terms',
    claims: 'Handling non-conforming goods',
    samplesAvailable: 'Samples',
    samplePolicy: 'Sample quantity, fees & delivery',
    yes: 'Samples available',
    no: 'Samples unavailable',
    unknown: 'Not declared',
    sample: 'Request a sample',
    uploadMedia: 'Add photo / video',
    uploadDocument: 'Add PDF document',
    uploading: 'Uploading…',
    uploadHint: 'JPG/PNG/WebP ≤ 5 MB · MP4 video ≤ 25 MB · PDF document ≤ 10 MB.',
    sellerDeclared: 'Documents are supplied by the seller; VYGO has not verified them for this product.',
    expired: 'Expired',
    viewDocument: 'Download document',
    noCertificates: 'No quality documents have been provided yet.',
    noTerms: 'Contact the supplier to agree on terms.',
    noReviews: 'No reviews yet',
    noReviewsHint: 'Reviews appear after the buyer and supplier confirm the transaction is complete.',
    verifiedTrade: 'Transaction confirmed by both parties',
    quality: 'Product quality',
    deliveryScore: 'Delivery',
    communication: 'Communication',
    writeReview: 'Review this product',
    reviewHint:
      'Only buyers with a completed purchase confirmed by both parties can review this product. Sample requests do not qualify.',
    transaction: 'Transaction',
    comment: 'Share your experience',
    send: 'Submit review',
    reply: 'Supplier response',
    replyAction: 'Send response',
    reviewPhotos: 'Add real photos',
    overallRating: 'Overall rating',
    replyPlaceholder: 'Share your response with the buyer…',
    reviewCommentHint: 'At least 10 characters',
    reviewPhotoHint: 'Up to 4 JPG/PNG/WebP photos, each ≤ 5 MB',
    retry: 'Retry',
    previous: 'Previous',
    next: 'Next',
    saving: 'Saving…',
    failed: 'Could not complete this action. Check your input and try again.',
    detailHint:
      'Add factual information to help buyers evaluate your supply. These fields are optional; documents should match the product scope and lot.',
    specHint:
      'For rice: variety, harvest season, broken-grain rate, moisture, shelf life and storage. Use relevant specifications for other categories.',
  },
}
