import { request } from '../../../shared/api/client'
import type { StorefrontContent, StorefrontCertificate } from '../model/storefrontContent'

export type SupplierTag = { code: string; nameVi: string; nameEn: string }
export type SellerType = 'Farmer' | 'Cooperative' | 'Company'
export type PublicVerificationCheck = {
  kind: 'LegalIdentity' | 'Certificate' | 'TradeReference'
  name: string
  level: number
  subjectName: string
  scope: string | null
  reviewedAt: string | null
  validUntil: string | null
  method: 'AdminReview' | 'SourceCrossCheck' | 'TwoPersonReview' | 'AdminTradeReview'
  issuer: string | null
  certificateNumber: string | null
  facilityAddress: string | null
}
export type PublicL3Scope = {
  category: string
  country: string
  scope: string
  reviewedAt: string
  validUntil: string | null
  status: string
}
export type SupplierTrustReport = {
  l3Scopes?: PublicL3Scope[]
  supplierId: string
  supplierName: string
  level: number
  generatedAt: string
  checks: PublicVerificationCheck[]
  selfDeclaredFields: string[]
}
export type Supplier = {
  activeL3ScopeCount?: number
  trustReport?: SupplierTrustReport | null
  activity?: {
    recentInquiryCount: number
    completedCount: number
    recentCompletions: string[]
    customers?: { name: string; avatarDataUrl?: string | null; completedCount: number; lastCompletedAt: string }[]
  } | null
  storefront?: StorefrontContent | null
  certificates?: StorefrontCertificate[] | null
  avatarDataUrl?: string | null
  id: string
  displayName: string
  sellerType: SellerType
  province: string
  descriptionVi: string
  descriptionEn: string | null
  monthlyCapacityTons: number | null
  trustLevel: number
  verifiedAt: string | null
  categories: SupplierTag[]
  markets: SupplierTag[]
  createdAt: string
  updatedAt: string
  verificationScope?: string | null
  verificationValidUntil?: string | null
}
export type SupplierPage = { items: Supplier[]; totalCount: number; page: number; pageSize: number; totalPages: number }
export type FilterOption = SupplierTag & { count: number }
export type CountOption = { value: string; count: number }
export type CategoryGroupOption = SupplierTag & { categoryCodes: string[]; count?: number }
export type SupplierFilters = {
  categories: FilterOption[]
  categoryGroups?: CategoryGroupOption[]
  markets: FilterOption[]
  provinces: CountOption[]
  sellerTypes: CountOption[]
  trustLevels: CountOption[]
}
export type OwnProfile = { profile: Supplier; status: 'Draft' | 'Published' | 'Suspended'; version: string }
export type SaveProfile = {
  storefront?: StorefrontContent
  avatarDataUrl?: string | null
  displayName: string
  sellerType: SellerType
  province: string
  descriptionVi: string
  descriptionEn: string | null
  monthlyCapacityTons: number | null
  categories: string[]
  markets: string[]
  isPublished: boolean
  expectedVersion?: string
}

export const suppliersApi = {
  list: (query: string, signal?: AbortSignal) =>
    request<SupplierPage>(`/api/v1/suppliers?${query}`, { auth: false, signal }),
  filters: (signal?: AbortSignal) => request<SupplierFilters>('/api/v1/suppliers/filters', { auth: false, signal }),
  detail: (id: string, signal?: AbortSignal) =>
    request<Supplier>(`/api/v1/suppliers/${encodeURIComponent(id)}`, { auth: false, signal }),
  trustReport: (id: string, signal?: AbortSignal) =>
    request<SupplierTrustReport>(`/api/v1/suppliers/${encodeURIComponent(id)}/trust-report`, { auth: false, signal }),
  translate: (id: string, signal: AbortSignal) =>
    request<Supplier>(`/api/v1/suppliers/${encodeURIComponent(id)}/translation`, { auth: false, signal }),
  own: (signal?: AbortSignal) => request<OwnProfile>('/api/v1/seller/profile', { signal }),
  save: (body: SaveProfile, exists: boolean) =>
    request<OwnProfile>('/api/v1/seller/profile', {
      method: exists ? 'PUT' : 'POST',
      body,
      signal: AbortSignal.timeout(120_000),
    }),
}

export const tagName = (tag: SupplierTag, locale: 'vi' | 'en') => (locale === 'en' ? tag.nameEn : tag.nameVi)
export const fold = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
