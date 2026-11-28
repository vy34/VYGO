import type { AuthUser } from '../../auth/api/authApi'
import { safeReturnPath } from '../../auth/model/authNavigation'
import { countryRegion, findCountry } from '../../../shared/data/countries'

export const onboardingPath = '/buyer/onboarding'

export const certificates = [
  'ISO 22000',
  'HACCP',
  'GlobalG.A.P.',
  'USDA Organic',
  'EU Organic',
  'Halal',
  'BRCGS',
  'ASC / BAP',
]

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type BuyerProfile = {
  // Company
  companyName: string
  country: string
  region: string
  companySize: string
  businessType: string
  website: string

  // Contact
  contactName: string
  contactEmail: string
  phone: string

  // Legal
  taxId: string
  registrationNumber: string
  businessAddress: string

  // Delivery
  recipientName: string
  recipientPhone: string
  deliveryAddress: string
  postalCode: string

  // Trade terms
  currency: string
  paymentTerms: string
  packaging: string
  sampleRequirements: string

  // Product needs
  category: string
  categories: string[]
  specifications: string
  quantity: string
  unit: string
  frequency: string
  destination: string
  incoterm: string
  budget: string

  // Preferences
  productEmailOptIn: boolean

  // Verification
  verificationLevel: string
  requireVerifiedL3Scope: boolean
  certificates: string[]
  factoryAudit: boolean
  traceability: boolean
  otherCriteria: string
}

export type BuyerOnboarding = {
  profile: BuyerProfile
  step: number
  completed: boolean
}

// ---------------------------------------------------------------------------
// Module state
// ---------------------------------------------------------------------------

const memory = new Map<string, BuyerOnboarding>()

const storageKey = (id: string) => `vygo.buyer-onboarding.v1.${id}`

// ---------------------------------------------------------------------------
// Profile helpers
// ---------------------------------------------------------------------------

export function buyerCategories(
  profile: Pick<BuyerProfile, 'category'> & Partial<Pick<BuyerProfile, 'categories'>>,
): string[] {
  const list = Array.isArray(profile.categories)
    ? profile.categories.filter((value): value is string => typeof value === 'string' && !!value.trim())
    : profile.category
      ? [profile.category]
      : []

  return [...new Set(list)]
}

export function emptyBuyerProfile(user: AuthUser): BuyerProfile {
  return {
    companyName: user.companyName ?? '',
    country: '',
    region: '',
    companySize: '',
    businessType: '',
    website: '',

    contactName: user.displayName,
    contactEmail: user.email,
    phone: '',

    taxId: '',
    registrationNumber: '',
    businessAddress: '',

    recipientName: '',
    recipientPhone: '',
    deliveryAddress: '',
    postalCode: '',

    currency: '',
    paymentTerms: '',
    packaging: '',
    sampleRequirements: '',

    category: '',
    categories: [],
    specifications: '',
    quantity: '',
    unit: 'tons',
    frequency: '',
    destination: '',
    incoterm: 'negotiated',
    budget: '',

    productEmailOptIn: false,

    verificationLevel: '0',
    requireVerifiedL3Scope: false,
    certificates: [],
    factoryAudit: false,
    traceability: false,
    otherCriteria: '',
  }
}

// ---------------------------------------------------------------------------
// Persistence (localStorage, with in-memory fallback)
// ---------------------------------------------------------------------------

export function readBuyerOnboarding(user: AuthUser): BuyerOnboarding {
  const current = memory.get(user.id)
  if (current) return current

  const fallback: BuyerOnboarding = { profile: emptyBuyerProfile(user), step: 0, completed: false }

  try {
    const raw = localStorage.getItem(storageKey(user.id))
    if (!raw) return fallback

    const saved: unknown = JSON.parse(raw)
    if (!saved || typeof saved !== 'object') return fallback

    const { profile, step, completed } = saved as Record<string, unknown>
    if (!profile || typeof profile !== 'object') return fallback

    const clean = emptyBuyerProfile(user)
    const fields = profile as Record<string, unknown>

    for (const key of Object.keys(clean) as (keyof BuyerProfile)[]) {
      const value = fields[key]

      if (key === 'certificates') {
        clean.certificates = Array.isArray(value)
          ? value.filter((item): item is string => typeof item === 'string' && certificates.includes(item))
          : []
      } else if (key === 'categories') {
        clean.categories = buyerCategories({
          category: typeof fields.category === 'string' ? fields.category : '',
          categories: Array.isArray(value) ? value : undefined,
        })
      } else if (
        key === 'factoryAudit' ||
        key === 'traceability' ||
        key === 'productEmailOptIn' ||
        key === 'requireVerifiedL3Scope'
      ) {
        clean[key] = value === true
      } else if (typeof value === 'string') {
        clean[key] = value
      }
    }

    clean.country = findCountry(clean.country)?.code ?? clean.country
    if (!clean.region) clean.region = countryRegion(clean.country)

    return {
      profile: clean,
      step: typeof step === 'number' && Number.isInteger(step) ? Math.max(0, Math.min(3, step)) : 0,
      completed: completed === true,
    }
  } catch {
    return fallback
  }
}

// Keep the current session usable when browser storage is unavailable.
export function saveBuyerOnboarding(user: AuthUser, value: BuyerOnboarding): boolean {
  const categories = buyerCategories(value.profile)
  value = { ...value, profile: { ...value.profile, categories, category: categories[0] ?? '' } }
  memory.set(user.id, value)

  try {
    localStorage.setItem(storageKey(user.id), JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function needsBuyerOnboarding(user: AuthUser): boolean {
  return (
    user.roles.includes('Buyer') &&
    !user.roles.includes('Admin') &&
    !user.roles.includes('Seller') &&
    !readBuyerOnboarding(user).completed
  )
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------

export function buyerReturnPath(value: unknown): string | null {
  const path = safeReturnPath(value)
  if (!path) return null

  const pathname = decodeURIComponent(new URL(path, 'https://vygo.local').pathname)
  return /^\/buyer\/onboarding(?:\/|$)/i.test(pathname) ? null : path
}

export function onboardingDestination(destination?: string): string {
  const next = buyerReturnPath(destination)
  return next ? `${onboardingPath}?next=${encodeURIComponent(next)}` : onboardingPath
}
