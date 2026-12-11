import type { OwnProfile, SaveProfile } from '../api/suppliersApi'
import type { supplierMessages } from '../i18n/supplierMessages'
import { defaultSupportedLanguages } from '../components/StorefrontLanguageLookup'
import { emptyStorefront, publicWebUrl } from './storefrontContent'
import type { StorefrontContent } from './storefrontContent'
import { youtubeVideoId } from './youtubeUrl'

type SupplierMessages = (typeof supplierMessages)['vi']

/** Editor panels, in the order of their numeric ids. */
export const PROFILE_PANEL = { identity: 0, story: 1, markets: 2, design: 3, supply: 4, credentials: 5 } as const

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

function hasInvalidFacts(content: StorefrontContent) {
  return (
    (content.foundedYear !== null &&
      (!Number.isInteger(content.foundedYear) || content.foundedYear < 1800 || content.foundedYear > 2100)) ||
    (content.growingAreaHectares !== null &&
      (!Number.isFinite(content.growingAreaHectares) ||
        content.growingAreaHectares <= 0 ||
        content.growingAreaHectares > MAX_TONS)) ||
    (!!content.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(content.email))
  )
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

/** Panel holding the first invalid evidence row, or null when all storefront evidence is valid. */
function invalidEvidencePanel(content: StorefrontContent, today: string): number | null {
  if (!/^[0-9-]*$/.test(content.taxId)) return PROFILE_PANEL.identity
  if (
    content.capacities.some(
      (row) =>
        !row.productGroup.trim() ||
        !Number.isFinite(row.monthlyTons) ||
        row.monthlyTons < 0.001 ||
        row.monthlyTons > 1e9,
    )
  )
    return PROFILE_PANEL.supply
  if (
    content.experiences.some(
      (row) =>
        !row.title.trim() ||
        !row.description.trim() ||
        (row.evidenceUrl.trim() && !publicWebUrl(row.evidenceUrl)) ||
        (row.deliveredOn && row.deliveredOn > today),
    )
  )
    return PROFILE_PANEL.story
  if (
    content.qualityReports.some(
      (row) =>
        !row.name.trim() ||
        !row.laboratory.trim() ||
        !row.scope.trim() ||
        (!row.assetId && !publicWebUrl(row.reportUrl)) ||
        (row.reportUrl.trim() && !publicWebUrl(row.reportUrl)) ||
        (row.testedOn && row.testedOn > today),
    )
  )
    return PROFILE_PANEL.credentials
  if (content.gallery.some((row) => row.takenOn && row.takenOn > today)) return PROFILE_PANEL.design
  return null
}

/** Validates the seller profile before saving, in the order the editor reports problems. */
export function validateSellerProfile(form: SaveProfile, content: StorefrontContent, today: string): ProfileValidation {
  const fieldErrors = basicFieldErrors(form)
  if (content.youtubeUrl?.trim() && !youtubeVideoId(content.youtubeUrl))
    return { fieldErrors, issue: { panel: PROFILE_PANEL.identity, failure: 'STOREFRONT_YOUTUBE_INVALID' } }
  if (hasInvalidFacts(content) || hasInvalidWebsite(content.website)) {
    const panel =
      content.growingAreaHectares !== null && content.growingAreaHectares <= 0
        ? PROFILE_PANEL.supply
        : PROFILE_PANEL.identity
    return { fieldErrors, issue: { panel, failure: 'STOREFRONT_INVALID' } }
  }
  if (Object.keys(fieldErrors).length) {
    const panel =
      fieldErrors.displayName || fieldErrors.province || fieldErrors.monthlyCapacityTons
        ? PROFILE_PANEL.identity
        : fieldErrors.descriptionVi
          ? PROFILE_PANEL.story
          : PROFILE_PANEL.markets
    return { fieldErrors, issue: { panel } }
  }
  const evidencePanel = invalidEvidencePanel(content, today)
  return { fieldErrors, issue: evidencePanel === null ? null : { panel: evidencePanel, failure: 'STOREFRONT_INVALID' } }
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

export type ProfileMilestone = { label: string; complete: boolean; panel: number; target: string }

/** Checklist that drives the "ready to connect" completion percentage. */
export function profileMilestones(form: SaveProfile, content: StorefrontContent, vi: boolean): ProfileMilestone[] {
  return [
    {
      label: vi ? 'Thông tin gian hàng' : 'Storefront details',
      complete: form.displayName.trim().length >= 2 && form.province.trim().length >= 2,
      panel: PROFILE_PANEL.identity,
      target: 'profile-name',
    },
    {
      label: vi ? 'Câu chuyện của bạn' : 'Your story',
      complete: form.descriptionVi.trim().length >= DESCRIPTION_MIN && form.descriptionVi.length <= DESCRIPTION_MAX,
      panel: PROFILE_PANEL.story,
      target: 'profile-description',
    },
    {
      label: vi ? 'Nhóm nông sản' : 'Product categories',
      complete: form.categories.length > 0,
      panel: PROFILE_PANEL.markets,
      target: 'profile-categories',
    },
    {
      label: vi ? 'Ảnh bìa & dấu ấn riêng' : 'Cover & identity',
      complete: !!content.coverDataUrl && !!content.tagline.trim(),
      panel: PROFILE_PANEL.design,
      target: 'storefront-tagline',
    },
    {
      label: vi ? 'Thông tin liên hệ' : 'Business contacts',
      complete: !!content.address.trim() && !!(content.email?.trim() || content.phone.trim()),
      panel: PROFILE_PANEL.identity,
      target: 'storefront-address',
    },
    {
      label: vi ? 'Năng lực cung ứng' : 'Supply capabilities',
      complete: !!content.growingRegions.trim() && !!content.leadTime.trim(),
      panel: PROFILE_PANEL.supply,
      target: 'storefront-growingRegions',
    },
    {
      label: vi ? 'Chính sách hợp tác' : 'Trade policies',
      complete: !!content.payment.trim() && !!content.delivery.trim(),
      panel: PROFILE_PANEL.markets,
      target: 'storefront-payment',
    },
    {
      label: vi ? 'Vai trò & pháp nhân' : 'Role & legal identity',
      complete: !!content.taxId && !!content.legalForm && !!content.businessRole,
      panel: PROFILE_PANEL.identity,
      target: 'storefront-taxId',
    },
    {
      label: vi ? 'Công suất theo nhóm hàng' : 'Capacity by product group',
      complete:
        content.capacities.length > 0 &&
        content.capacities.every((row) => !!row.productGroup.trim() && row.monthlyTons > 0),
      panel: PROFILE_PANEL.supply,
      target: 'capacity-0-productGroup',
    },
    {
      label: vi ? 'Kinh nghiệm cung ứng' : 'Supply experience',
      complete:
        !!content.exportMarkets.trim() &&
        content.experiences.some((row) => !!row.title.trim() && !!row.evidenceUrl.trim()),
      panel: PROFILE_PANEL.supply,
      target: 'storefront-exportMarkets',
    },
  ]
}

export const completionPercent = (milestones: ProfileMilestone[]) =>
  Math.round((milestones.filter((item) => item.complete).length / milestones.length) * 100)
