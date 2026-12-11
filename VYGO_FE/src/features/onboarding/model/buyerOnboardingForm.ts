import { findCountry } from '../../../shared/data/countries'
import type { Locale } from '../../../shared/i18n/messages'
import type { onboardingMessages } from '../../../shared/i18n/onboardingMessages'
import { buyerCategories } from './buyerOnboarding'
import type { BuyerProfile } from './buyerOnboarding'

export type OnboardingCopy = (typeof onboardingMessages)['vi']

export const companyFields = [
  'companyName',
  'country',
  'region',
  'companySize',
  'businessType',
  'website',
  'contactName',
  'contactEmail',
  'phone',
  'taxId',
  'registrationNumber',
  'businessAddress',
] as const
export const sourcingFields = [
  'category',
  'productEmailOptIn',
  'specifications',
  'quantity',
  'frequency',
  'destination',
  'incoterm',
  'budget',
  'currency',
  'paymentTerms',
  'packaging',
  'sampleRequirements',
  'recipientName',
  'recipientPhone',
  'deliveryAddress',
  'postalCode',
] as const
export const criteriaFields = [
  'verificationLevel',
  'requireVerifiedL3Scope',
  'certificates',
  'factoryAudit',
  'traceability',
  'otherCriteria',
] as const
export const requiredFields = ['companyName', 'country', 'contactName', 'contactEmail', 'category', 'verificationLevel']
export type StringField = Exclude<
  keyof BuyerProfile,
  'categories' | 'certificates' | 'factoryAudit' | 'traceability' | 'productEmailOptIn' | 'requireVerifiedL3Scope'
>
export type ChoiceField = keyof typeof onboardingMessages.vi.choices

/** Field errors for one onboarding step (0 company, 1 sourcing, 2 criteria). */
export function validateBuyerStep(profile: BuyerProfile, index: number, copy: OnboardingCopy) {
  const invalid: Record<string, string> = {}
  const fields = index === 0 ? companyFields : index === 1 ? sourcingFields : criteriaFields
  for (const key of fields) {
    const value = profile[key]
    if (key === 'category') {
      const categories = buyerCategories(profile)
      if (
        !categories.length ||
        categories.some((value) => !copy.choices.category.some(([code]) => code && code === value))
      )
        invalid.category = 'required'
    } else {
      if (requiredFields.includes(key) && (typeof value !== 'string' || !value.trim())) invalid[key] = 'required'
      if (
        key in copy.choices &&
        typeof value === 'string' &&
        value !== '' &&
        !copy.choices[key as ChoiceField].some(([code]) => code === value)
      )
        invalid[key] = 'required'
    }
  }
  if (index === 0) {
    if (!findCountry(profile.country)) invalid.country = 'invalidCountry'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.contactEmail.trim())) invalid.contactEmail = 'invalidEmail'
    if (profile.website.trim()) {
      try {
        const url = new URL(profile.website.trim())
        if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.')) invalid.website = 'invalidUrl'
      } catch {
        invalid.website = 'invalidUrl'
      }
    }
  }
  if (
    index === 1 &&
    profile.quantity.trim() &&
    (!Number.isFinite(Number(profile.quantity)) ||
      Number(profile.quantity) <= 0 ||
      Number(profile.quantity) > 1_000_000_000)
  )
    invalid.quantity = 'invalidQuantity'
  if (index === 1 && !copy.choices.unit.some(([value]) => value === profile.unit)) invalid.unit = 'required'
  if (index === 2 && !['0', '1', '2', '3'].includes(profile.verificationLevel)) invalid.verificationLevel = 'required'
  return invalid
}

/** Read-only text for a profile field on the review step. */
export function buyerDisplayValue(
  profile: BuyerProfile,
  key: keyof BuyerProfile,
  copy: OnboardingCopy,
  locale: Locale,
): string {
  if (key === 'category')
    return (
      buyerCategories(profile)
        .map((value) => copy.choices.category.find(([code]) => code === value)?.[1] ?? value)
        .join(', ') || copy.empty
    )
  const value = profile[key]
  if (typeof value === 'boolean') return value ? copy.yes : copy.no
  if (Array.isArray(value)) return value.length ? value.join(', ') : copy.noCertificates
  if (key === 'country') return findCountry(value)?.[locale] ?? copy.empty
  if (key === 'verificationLevel')
    return value === '0'
      ? locale === 'vi'
        ? 'Không yêu cầu cấp tối thiểu'
        : 'No minimum level'
      : copy.levels[Number(value) - 1]
        ? `L${value} · ${copy.levels[Number(value) - 1][0]}`
        : copy.empty
  if (key === 'quantity')
    return `${value} ${copy.choices.unit.find(([code]) => code === profile.unit)?.[1] ?? profile.unit}`
  if (key in copy.choices)
    return value ? (copy.choices[key as ChoiceField].find(([code]) => code === value)?.[1] ?? copy.empty) : copy.empty
  return value.trim() || copy.empty
}
