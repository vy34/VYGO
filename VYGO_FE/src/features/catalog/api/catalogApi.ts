import { request } from '../../../shared/api/client'
import type { SupplierTag } from '../../suppliers/api/suppliersApi'
import type { ProductContent } from '../model/productContent'

export type Product = {
  id: string
  nameVi: string
  nameEn: string | null
  descriptionVi: string
  descriptionEn: string | null
  category: SupplierTag
  unit: string
  referencePrice: number | null
  currency: string
  minQuantity: number
  monthlyCapacity: number | null
  packaging: string
  markets: SupplierTag[]
  hasImage: boolean
  seller: {
    id: string
    displayName: string
    province: string
    trustLevel: number
    verificationScope: string | null
    verificationValidUntil: string | null
  }
  createdAt: string
  updatedAt: string
  content?: ProductContent
  /** nameEn / descriptionEn include a stored machine translation (the seller entered no English). */
  machineTranslated?: boolean
  /** Machine translation of packaging (sellers enter packaging in one language only). */
  packagingEn?: string | null
}
export type OwnProduct = {
  product: Product
  status: 'Draft' | 'Published'
  visibility: 'Public' | 'Hidden' | 'Unpublished'
  version: string
  imageId: string | null
  imported: boolean
}
export type ProductPage = { items: Product[]; totalCount: number; page: number; pageSize: number; totalPages: number }
export type OwnProductPage = {
  items: OwnProduct[]
  totalCount: number
  page: number
  totalPages: number
  sellerStatus: 'Draft' | 'Published' | 'Suspended'
}
export type SaveProduct = {
  nameVi: string
  nameEn: string
  descriptionVi: string
  descriptionEn: string
  categoryCode: string
  unit: string
  referencePrice: number | null
  currency: string
  minQuantity: number
  monthlyCapacity: number | null
  packaging: string
  markets: string[]
  imageId: string | null
  expectedVersion?: string
  content?: ProductContent
}
export const catalogApi = {
  list: (query: string, signal?: AbortSignal) =>
    request<ProductPage>(`/api/v1/products?${query}`, { auth: false, signal }),
  detail: (id: string, signal?: AbortSignal) =>
    request<Product>(`/api/v1/products/${encodeURIComponent(id)}`, { auth: false, signal }),
  own: (query: string, signal?: AbortSignal) => request<OwnProductPage>(`/api/v1/seller/products?${query}`, { signal }),
  save: (body: SaveProduct, id?: string) =>
    request<OwnProduct>(`/api/v1/seller/products${id ? `/${encodeURIComponent(id)}` : ''}`, {
      method: id ? 'PUT' : 'POST',
      body,
    }),
  publish: (item: OwnProduct) =>
    request<OwnProduct>(`/api/v1/seller/products/${item.product.id}/publication`, {
      method: 'POST',
      body: { published: item.status !== 'Published', expectedVersion: item.version },
    }),
  import: () =>
    request<{ createdCount: number; skippedCount: number; imagesSkipped: number }>(
      '/api/v1/seller/products/import-onboarding',
      { method: 'POST', signal: AbortSignal.timeout(120_000) },
    ),
  upload: (file: File) => {
    const body = new FormData()
    body.append('file', file)
    return request<{ id: string }>('/api/v1/seller/products/images', {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(45_000),
    })
  },
  image: (id: string, signal: AbortSignal) =>
    request<Blob>(`/api/v1/seller/products/images/${encodeURIComponent(id)}`, { responseType: 'blob', signal }),
}
const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')
export const productImageUrl = (product: Product) =>
  `${apiBase}/api/v1/products/${product.id}/image?v=${encodeURIComponent(product.updatedAt)}`
export const productName = (product: Product, locale: 'vi' | 'en') =>
  locale === 'en' && product.nameEn ? product.nameEn : product.nameVi
export const productPackaging = (product: Product, locale: 'vi' | 'en') =>
  ((locale === 'en' && product.packagingEn) || product.packaging)?.trim() || ''
