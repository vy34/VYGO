export type StorefrontPhoto = { dataUrl: string; caption: string; location?: string; takenOn?: string | null }
export type StorefrontCapacity = { productGroup: string; monthlyTons: number; season: string; leadTime: string }
export type StorefrontExperience = {
  title: string
  description: string
  market: string
  deliveredOn: string | null
  evidenceUrl: string
}
export type StorefrontQualityReport = {
  name: string
  laboratory: string
  scope: string
  testedOn: string | null
  reportUrl: string
  assetId?: string | null
  fileName?: string
}
export type StorefrontContent = {
  onboardingContactPrefilled?: boolean
  onboardingLegalPrefilled?: boolean
  tagline: string
  theme: 'forest' | 'harvest' | 'sage'
  coverDataUrl: string | null
  gallery: StorefrontPhoto[]
  videoAssetId: string | null
  youtubeUrl: string | null
  foundedYear: number | null
  address: string
  contactName: string
  phone: string
  email: string | null
  website: string
  workingHours: string
  growingAreaHectares: number | null
  growingRegions: string
  harvestCalendar: string
  facilities: string
  packaging: string
  leadTime: string
  delivery: string
  payment: string
  returns: string
  samples: string
  offersInvoice: boolean
  offersContract: boolean
  taxId: string
  legalForm: string
  businessRole: '' | 'producer' | 'cooperative' | 'trader' | 'producer-trader'
  contactTitle: string
  languages: string
  exportMarkets: string
  customerSegments: string
  minimumOrder: string
  videoContext: string
  capacities: StorefrontCapacity[]
  experiences: StorefrontExperience[]
  qualityReports: StorefrontQualityReport[]
}
export type StorefrontCertificate = {
  name: string
  number: string
  issuer: string
  scope: string
  expiry: string
  noExpiry: boolean
  checkedAt?: string | null
  validUntil?: string | null
}
export const emptyStorefront = (): StorefrontContent => ({
  tagline: '',
  theme: 'harvest',
  coverDataUrl: null,
  gallery: [],
  videoAssetId: null,
  youtubeUrl: null,
  foundedYear: null,
  address: '',
  contactName: '',
  phone: '',
  email: null,
  website: '',
  workingHours: '',
  growingAreaHectares: null,
  growingRegions: '',
  harvestCalendar: '',
  facilities: '',
  packaging: '',
  leadTime: '',
  delivery: '',
  payment: '',
  returns: '',
  samples: '',
  offersInvoice: false,
  offersContract: false,
  taxId: '',
  legalForm: '',
  businessRole: '',
  contactTitle: '',
  languages: '',
  exportMarkets: '',
  customerSegments: '',
  minimumOrder: '',
  videoContext: '',
  capacities: [],
  experiences: [],
  qualityReports: [],
})

export const businessRoles = [
  ['producer', 'Trực tiếp sản xuất', 'Producer'],
  ['cooperative', 'Hợp tác xã / liên kết vùng trồng', 'Cooperative / grower network'],
  ['trader', 'Thương mại / phân phối', 'Trader / distributor'],
  ['producer-trader', 'Sản xuất & thương mại', 'Producer & trader'],
] as const
export function publicWebUrl(value: string) {
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')
export const storefrontReportUrl = (supplier: string, asset: string) =>
  `${apiBase}/api/v1/suppliers/${encodeURIComponent(supplier)}/reports/${encodeURIComponent(asset)}`

export async function storefrontImage(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024)
    throw new Error('IMAGE_INVALID')
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    if (bitmap.width * bitmap.height > 25_000_000) throw new Error('IMAGE_INVALID')
    const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('IMAGE_INVALID')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.85, 0.7, 0.5, 0.3]) {
      const result = canvas.toDataURL('image/jpeg', quality)
      if (result.length <= 500_000) return result
    }
    throw new Error('IMAGE_INVALID')
  } finally {
    bitmap.close()
  }
}
