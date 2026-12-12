import type { OwnProfile, SaveProfile } from '../api/suppliersApi'
import type { supplierMessages } from '../i18n/supplierMessages'
import { defaultSupportedLanguages } from '../components/StorefrontLanguageLookup'
import { emptyStorefront } from './storefrontContent'
import type { StorefrontContent } from './storefrontContent'
import { youtubeVideoId } from './youtubeUrl'

type SupplierMessages = (typeof supplierMessages)['vi']

export const PROFILE_PANEL = { general: 0, contact: 1, markets: 2, media: 3, supply: 4 } as const

const MAX_TONS = 1_000_000_000
const DESCRIPTION_MIN = 20
const DESCRIPTION_MAX = 2000

/** Editable form values from a saved profile. `prefillLanguages` fills supported languages when none were saved. */
export const valuesFrom = (saved: OwnProfile, prefillLanguages = false): SaveProfile => ({
  avatarDataUrl: saved.profile.avatarDataUrl ?? null,
  storefront: {
    ...emptyStorefront(),
    ...saved.profile.storefront,
    languages: saved.profile.storefront?.languages?.trim() || (prefillLanguages ? defaultSupportedLanguages : ''),
  },
  displayName: saved.profile.displayName,
  sellerType: saved.profile.sellerType,
  province: saved.profile.province,
  descriptionVi: saved.profile.descriptionVi,
  descriptionEn: saved.profile.descriptionEn,
  monthlyCapacityTons: saved.profile.monthlyCapacityTons,
  categories: saved.profile.categories.map((x) => x.code),
  markets: saved.profile.markets.map((x) => x.code),
  isPublished: saved.status === 'Published',
  expectedVersion: saved.version,
})

export type ProfileValidation = {
  /** Field errors keyed by form field, shown next to the inputs. */
  fieldErrors: Record<string, string>
  /** First problem found: the panel to open and, for storefront content, the error code to announce. */
  issue: { panel: number; failure?: string } | null
}

function basicFieldErrors(form: SaveProfile) {
  const errors: Record<string, string> = {}
  if (form.displayName.trim().length < 2) errors.displayName = 'NAME_LENGTH'
  if (form.province.trim().length < 2) errors.province = 'PROVINCE_REQUIRED'
  if (
    form.descriptionVi.trim().length < DESCRIPTION_MIN ||
    form.descriptionVi.length > DESCRIPTION_MAX ||
    (form.descriptionEn?.length ?? 0) > DESCRIPTION_MAX
  )
    errors.descriptionVi = 'DESCRIPTION_LENGTH'
  if (!form.categories.length) errors.categories = 'CATEGORY_REQUIRED'
  if (
    form.monthlyCapacityTons !== null &&
    (!Number.isFinite(form.monthlyCapacityTons) || form.monthlyCapacityTons <= 0 || form.monthlyCapacityTons > MAX_TONS)
  )
    errors.monthlyCapacityTons = 'CAPACITY_INVALID'
  return errors
}

function hasInvalidWebsite(website: string) {
  if (!website.trim()) return false
  try {
    const url = new URL(website)
    return !['https:', 'http:'].includes(url.protocol) || !!url.username || !!url.password
  } catch {
    return true
  }
}

function invalidDetailsPanel(content: StorefrontContent, today: string): number | null {
  const { email, foundedYear, gallery, growingAreaHectares, website } = content
  if (foundedYear !== null && (!Number.isInteger(foundedYear) || foundedYear < 1800 || foundedYear > 2100))
    return PROFILE_PANEL.general
  if ((email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || hasInvalidWebsite(website))
    return PROFILE_PANEL.contact
  if (
    growingAreaHectares !== null &&
    (!Number.isFinite(growingAreaHectares) || growingAreaHectares <= 0 || growingAreaHectares > MAX_TONS)
  )
    return PROFILE_PANEL.supply
  if (gallery.some((row) => row.takenOn && row.takenOn > today)) return PROFILE_PANEL.media
  return null
}

/** Validates the seller profile before saving, in the order the editor reports problems. */
export function validateSellerProfile(form: SaveProfile, content: StorefrontContent, today: string): ProfileValidation {
  const fieldErrors = basicFieldErrors(form)
  if (/[^0-9-]/.test(content.taxId.trim())) fieldErrors.taxId = 'TAX_ID_INVALID'
  if (content.youtubeUrl?.trim() && !youtubeVideoId(content.youtubeUrl))
    return { fieldErrors, issue: { panel: PROFILE_PANEL.media, failure: 'STOREFRONT_YOUTUBE_INVALID' } }
  if (fieldErrors.displayName || fieldErrors.province || fieldErrors.descriptionVi || fieldErrors.taxId)
    return { fieldErrors, issue: { panel: PROFILE_PANEL.general } }
  if (fieldErrors.categories || fieldErrors.monthlyCapacityTons)
    return { fieldErrors, issue: { panel: PROFILE_PANEL.supply } }
  const detailsPanel = invalidDetailsPanel(content, today)
  return { fieldErrors, issue: detailsPanel === null ? null : { panel: detailsPanel, failure: 'STOREFRONT_INVALID' } }
}

export function profileErrorText(code: string, vi: boolean, t: SupplierMessages) {
  if (code === 'STOREFRONT_YOUTUBE_INVALID')
    return vi ? 'Nhập link video YouTube hợp lệ.' : 'Enter a valid YouTube video link.'
  if (code.startsWith('STOREFRONT'))
    return vi
      ? 'Kiểm tra các mục bắt buộc, công suất và ngày chứng từ (không ở tương lai). Website và liên kết bằng chứng cần bắt đầu bằng https:// hoặc http://, không kèm tài khoản/mật khẩu.'
      : 'Check required entries, capacity and evidence dates (not in the future). Websites and evidence links must use https:// or http:// without embedded credentials.'
  if (code === 'AVATAR_INVALID')
    return vi ? 'Ảnh đại diện không hợp lệ. Hãy chọn lại ảnh.' : 'Invalid company photo. Please choose another image.'
  if (code === 'AVATAR_UNAVAILABLE')
    return vi
      ? 'Chưa xử lý được ảnh đại diện. Vui lòng thử lại.'
      : 'Unable to process the company photo. Please try again.'
  return t[code as keyof SupplierMessages] ?? t.profileError
}

export function completionPercent(form: SaveProfile, content: StorefrontContent) {
  const milestones = [
    form.displayName.trim().length >= 2 && form.province.trim().length >= 2,
    form.descriptionVi.trim().length >= DESCRIPTION_MIN && form.descriptionVi.length <= DESCRIPTION_MAX,
    form.categories.length > 0,
    !!content.coverDataUrl && !!content.tagline.trim(),
    !!content.address.trim() && !!(content.email?.trim() || content.phone.trim()),
    !!content.growingRegions.trim() && !!content.leadTime.trim(),
    !!content.payment.trim() && !!content.delivery.trim(),
    !!content.taxId && !!content.legalForm && !!content.businessRole,
    !!content.exportMarkets.trim(),
  ]
  return Math.round((milestones.filter(Boolean).length / milestones.length) * 100)
}
