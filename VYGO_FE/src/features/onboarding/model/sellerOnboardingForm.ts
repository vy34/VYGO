import type { sellerOnboardingMessages } from '../i18n/sellerOnboardingMessages'
import { sellerBusinessTypes, validSellerProduct } from './sellerOnboarding'
import type { SellerCompany, SellerOnboarding, SellerProduct } from './sellerOnboarding'
import { validateSellerDocuments } from './validateSellerDocuments'

export type SellerOnboardingCopy = (typeof sellerOnboardingMessages)['vi']

export const MAX_SELLER_PRODUCTS = 30

export const companyFields = [
  'companyName',
  'businessType',
  'taxId',
  'foundedYear',
  'province',
  'address',
  'website',
  'contactEmail',
] as const

/** Field errors for one onboarding step (0 company, 1 products, 2 documents). */
export function validateSellerStep(
  draft: SellerOnboarding,
  index: number,
  currentYear: number,
): Record<string, string> {
  const farmer = draft.company.businessType === 'farmer'
  const invalid: Record<string, string> = {}
  if (index === 0) {
    const company = draft.company
    for (const field of companyFields)
      if (field !== 'website' && !(field === 'taxId' && farmer) && !company[field].trim()) invalid[field] = 'required'
    if (company.companyName.trim().length < 2) invalid.companyName = 'required'
    if (!farmer && !/^(?:\d{10}|\d{13}|\d{10}-\d{3})$/.test(company.taxId.trim())) invalid.taxId = 'invalidTax'
    if (!sellerBusinessTypes.some((type) => type[0] === company.businessType)) invalid.businessType = 'required'
    if (
      !/^\d{4}$/.test(company.foundedYear) ||
      Number(company.foundedYear) < 1800 ||
      Number(company.foundedYear) > currentYear
    )
      invalid.foundedYear = 'invalidYear'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(company.contactEmail.trim())) invalid.contactEmail = 'invalidEmail'
    if (company.website.trim()) {
      try {
        const url = new URL(company.website.trim())
        if (!['https:', 'http:'].includes(url.protocol) || !url.hostname.includes('.')) invalid.website = 'invalidUrl'
      } catch {
        invalid.website = 'invalidUrl'
      }
    }
  }
  if (index === 1 && (!draft.products.length || draft.products.some((p) => !validSellerProduct(p))))
    invalid.products = 'productRequired'
  if (index === 2) Object.assign(invalid, validateSellerDocuments(draft))
  return invalid
}

/** Product list after adding or replacing `product`; exactly one product stays primary. */
export function withSavedProduct(current: SellerProduct[], product: SellerProduct) {
  const exists = current.some((p) => p.id === product.id)
  let products = exists
    ? current.map((p) => (p.id === product.id ? product : product.primary ? { ...p, primary: false } : p))
    : [...current.map((p) => (product.primary ? { ...p, primary: false } : p)), product]
  if (!products.some((p) => p.primary) && products[0])
    products = products.map((p, index) => ({ ...p, primary: index === 0 }))
  return products
}

/** Product list without `product`; the first remaining product becomes primary if needed. */
export function withoutProduct(current: SellerProduct[], product: SellerProduct) {
  const products = current.filter((p) => p.id !== product.id)
  if (products.length && !products.some((p) => p.primary)) products[0] = { ...products[0], primary: true }
  return products
}

/** Display text for a company field on the review step. */
export function sellerCompanyValue(
  company: SellerCompany,
  key: keyof SellerCompany,
  copy: SellerOnboardingCopy,
  locale: string,
) {
  return key === 'businessType'
    ? (sellerBusinessTypes.find((type) => type[0] === company[key])?.[locale === 'vi' ? 1 : 2] ?? copy.empty)
    : company[key] || copy.empty
}
