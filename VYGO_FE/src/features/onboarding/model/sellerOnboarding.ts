import type { AuthUser } from '../../auth/api/authApi'
import { safeReturnPath } from '../../auth/model/authNavigation'
import { request } from '../../../shared/api/client'
import { onboardingMessages } from '../../../shared/i18n/onboardingMessages'

const categoryImages: Record<string, string> = { coffee: 'coffee', cashew: 'cashew', rice: 'rice', fruit: 'fruit' }
export const sellerCategories: ReadonlyArray<readonly [string, string, string, string]> = [
  ...onboardingMessages.vi.choices.category
    .filter(([code]) => code)
    .map(
      ([code, vi]) =>
        [
          code,
          vi,
          onboardingMessages.en.choices.category.find(([value]) => value === code)?.[1] ?? vi,
          categoryImages[code] ?? 'vietnam-terraces',
        ] as const,
    ),
  ['other', 'Nông sản khác', 'Other agricultural products', 'vietnam-terraces'],
]
export const sellerMarkets = [
  ['EU', 'EU', 'EU'],
  ['US', 'Hoa Kỳ', 'United States'],
  ['JP', 'Nhật Bản', 'Japan'],
  ['CN', 'Trung Quốc', 'China'],
  ['KR', 'Hàn Quốc', 'South Korea'],
  ['AU', 'Úc', 'Australia'],
  ['VN', 'Việt Nam', 'Vietnam'],
] as const
export const sellerBusinessTypes = [
  ['limited', 'Công ty TNHH', 'Limited liability company'],
  ['joint-stock', 'Công ty cổ phần', 'Joint stock company'],
  ['cooperative', 'Hợp tác xã', 'Cooperative'],
  ['household', 'Hộ kinh doanh', 'Household business'],
  ['farmer', 'Nông dân / Nông hộ', 'Farmer / Farm'],
  ['other', 'Loại hình khác', 'Other'],
] as const
export const popularCertificates = [
  'GlobalG.A.P.',
  'VietGAP',
  'USDA Organic',
  'EU Organic',
  'FDA Food Facility',
  'HACCP',
  'ISO 22000',
  'BRCGS',
  'Halal',
]
export type SellerAttachment = { id: string; name: string; size: number; type: string }
export type SellerProduct = {
  id: string
  name: string
  category: string
  markets: string[]
  packaging: string
  moq: string
  capacity: string
  description: string
  image: SellerAttachment | null
  primary: boolean
}
export type SellerCertificate = {
  id: string
  name: string
  number: string
  issuer: string
  scope: string
  expiry: string
  noExpiry?: boolean
  file: SellerAttachment | null
}
export type SellerCompany = {
  companyName: string
  taxId: string
  businessType: string
  foundedYear: string
  province: string
  address: string
  website: string
  contactEmail: string
}
export type SellerOnboarding = {
  company: SellerCompany
  products: SellerProduct[]
  license: SellerAttachment | null
  certificates: SellerCertificate[]
  requestedLevel: string
  puc: string
  phc: string
  declaration: boolean
  step: number
  completed: boolean
}
export function sellerVerificationLevel(
  draft: Pick<SellerOnboarding, 'company' | 'license' | 'certificates'>,
): '0' | '1' | '2' {
  if (!draft.license || draft.company.businessType === 'farmer') return '0'
  return draft.certificates.some((certificate) => certificate.file) ? '2' : '1'
}
const memory = new Map<string, SellerOnboarding>()
const fileMemory = new Map<string, File>()
const key = (id: string) => `vygo.seller-onboarding.v1.${id}`

// getRandomValues is also available on HTTP LAN development origins.
export function sellerDraftId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function emptySellerOnboarding(user: AuthUser): SellerOnboarding {
  return {
    company: {
      companyName: user.companyName ?? '',
      taxId: '',
      businessType: '',
      foundedYear: '',
      province: '',
      address: '',
      website: '',
      contactEmail: user.email,
    },
    products: [],
    license: null,
    certificates: [],
    requestedLevel: '0',
    puc: '',
    phc: '',
    declaration: false,
    step: 0,
    completed: false,
  }
}
export function emptySellerProduct(): SellerProduct {
  return {
    id: sellerDraftId(),
    name: '',
    category: 'rice',
    markets: [],
    packaging: '',
    moq: '',
    capacity: '',
    description: '',
    image: null,
    primary: false,
  }
}
export function validSellerProduct(product: SellerProduct) {
  return (
    product.name.trim().length >= 2 &&
    sellerCategories.some((c) => c[0] === product.category) &&
    Number.isFinite(Number(product.moq)) &&
    Number(product.moq) > 0 &&
    Number(product.moq) <= 1_000_000_000 &&
    Number.isFinite(Number(product.capacity)) &&
    Number(product.capacity) >= Number(product.moq) &&
    Number(product.capacity) <= 1_000_000_000
  )
}
function strings<T extends object>(defaults: T, raw: unknown): T {
  if (!raw || typeof raw !== 'object') return defaults
  for (const name of Object.keys(defaults) as (keyof T)[]) {
    const value = (raw as Record<keyof T, unknown>)[name]
    if (typeof defaults[name] === 'string' && typeof value === 'string')
      defaults[name] = value.slice(0, 2000) as T[keyof T]
  }
  return defaults
}
function attachment(raw: unknown): SellerAttachment | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as SellerAttachment
  return typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.size === 'number' &&
    typeof value.type === 'string'
    ? { id: value.id, name: value.name, size: value.size, type: value.type }
    : null
}
export function readSellerOnboarding(user: AuthUser): SellerOnboarding {
  const current = memory.get(user.id)
  if (current) return current
  const fallback = emptySellerOnboarding(user)
  try {
    const raw = JSON.parse(localStorage.getItem(key(user.id)) ?? 'null') as SellerOnboarding | null
    if (!raw || typeof raw !== 'object') return fallback
    const result: SellerOnboarding = {
      ...fallback,
      company: strings(fallback.company, raw.company),
      products: Array.isArray(raw.products)
        ? raw.products
            .filter((p) => p && typeof p === 'object')
            .slice(0, 30)
            .map((p) => ({
              ...strings(emptySellerProduct(), p),
              image: attachment(p.image),
              primary: p.primary === true,
              markets: Array.isArray(p.markets)
                ? sellerMarkets.map((m) => m[0]).filter((m) => p.markets.includes(m))
                : [],
            }))
        : [],
      license: attachment(raw.license),
      requestedLevel: ['0', '1', '2'].includes(raw.requestedLevel) ? raw.requestedLevel : '1',
      certificates: Array.isArray(raw.certificates)
        ? raw.certificates
            .filter((c) => c && typeof c === 'object')
            .slice(0, 30)
            .map((c) => ({
              ...strings({ id: sellerDraftId(), name: '', number: '', issuer: '', scope: '', expiry: '' }, c),
              noExpiry: c.noExpiry === true,
              file: attachment(c.file),
            }))
        : [],
      puc: typeof raw.puc === 'string' ? raw.puc.slice(0, 200) : '',
      phc: typeof raw.phc === 'string' ? raw.phc.slice(0, 200) : '',
      declaration: raw.declaration === true,
      step: Number.isInteger(raw.step) ? Math.max(0, Math.min(3, raw.step)) : 0,
      completed: raw.completed === true,
    }
    return result
  } catch {
    return fallback
  }
}
export function saveSellerOnboarding(user: AuthUser, draft: SellerOnboarding) {
  memory.set(user.id, draft)
  try {
    localStorage.setItem(key(user.id), JSON.stringify(draft))
    return true
  } catch {
    return false
  }
}
export function needsSellerOnboarding(user: AuthUser) {
  return user.roles.includes('Seller') && !user.roles.includes('Admin') && !readSellerOnboarding(user).completed
}
export function sellerReturnPath(value: unknown) {
  const path = safeReturnPath(value)
  return path &&
    !/^\/(?:buyer|seller)\/onboarding(?:\/|$)/i.test(decodeURIComponent(new URL(path, 'https://vygo.local').pathname))
    ? path
    : null
}
export function sellerOnboardingDestination(value?: string) {
  const next = sellerReturnPath(value)
  return `/seller/onboarding${next ? `?next=${encodeURIComponent(next)}` : ''}`
}

// Server keeps private originals. IndexedDB is a cache for local previews.
function openFiles(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('vygo.seller-files.v1', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('files')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('File storage is blocked'))
  })
}
export async function storeSellerFile(
  userId: string,
  file: File,
): Promise<{ attachment: SellerAttachment; persisted: boolean }> {
  const body = new FormData()
  body.append('file', file)
  const uploaded = await request<SellerAttachment>('/api/v1/onboarding/files', {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(90_000),
  })
  if (!uploaded.id.startsWith(`${userId}/`)) throw new Error('Unexpected attachment owner')
  const id = uploaded.id
  fileMemory.set(id, file)
  const persisted = true
  try {
    const db = await openFiles()
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('files', 'readwrite')
        tx.objectStore('files').put(file, id)
        tx.oncomplete = () => resolve()
        tx.onerror = tx.onabort = () => reject(tx.error)
      })
    } finally {
      db.close()
    }
  } catch {
    /* Memory preserves the current session when storage is unavailable. */
  }
  return { attachment: { id, name: file.name, size: file.size, type: file.type }, persisted }
}
export async function getSellerFile(userId: string, value: SellerAttachment): Promise<File | null> {
  if (!value.id.startsWith(`${userId}/`)) return null
  const current = fileMemory.get(value.id)
  if (current) return current
  try {
    const db = await openFiles()
    try {
      const cached = await new Promise<File | null>((resolve, reject) => {
        const request = db.transaction('files').objectStore('files').get(value.id)
        request.onsuccess = () => resolve(request.result instanceof Blob ? (request.result as File) : null)
        request.onerror = () => reject(request.error)
      })
      if (cached) return cached
    } finally {
      db.close()
    }
  } catch {
    /* Read the private original when the local cache is unavailable. */
  }
  try {
    const blob = await request<Blob>(
      `/api/v1/onboarding/files/${encodeURIComponent(value.id.split('/').pop() ?? '')}`,
      { responseType: 'blob' },
    )
    const file = new File([blob], value.name, { type: value.type })
    fileMemory.set(value.id, file)
    return file
  } catch {
    return null
  }
}
export async function removeSellerFile(userId: string, value: SellerAttachment) {
  if (!value.id.startsWith(`${userId}/`)) return
  fileMemory.delete(value.id)
  try {
    const db = await openFiles()
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('files', 'readwrite')
        tx.objectStore('files').delete(value.id)
        tx.oncomplete = () => resolve()
        tx.onerror = tx.onabort = () => reject(tx.error)
      })
    } finally {
      db.close()
    }
  } catch {
    /* A failed cleanup does not block editing the draft. */
  }
}
