import type { SellerOnboarding } from './sellerOnboarding'

export function validateSellerDocuments(draft: SellerOnboarding): Record<string, string> {
  const invalid: Record<string, string> = {}
  const farmer = draft.company.businessType === 'farmer'
  if (!farmer && draft.certificates.length > 0 && !draft.license) invalid.license = 'fileRequired'
  const today = new Date()
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  if (
    draft.certificates.some(
      (c) =>
        !c.name.trim() ||
        !c.number.trim() ||
        !c.issuer.trim() ||
        !c.scope?.trim() ||
        !c.file ||
        (!c.noExpiry && (!/^\d{4}-\d{2}-\d{2}$/.test(c.expiry) || c.expiry < date)),
    )
  )
    invalid.certificates = 'certificateRequired'
  if (draft.requestedLevel === '2' && !draft.certificates.length) invalid.certificates = 'certificateRequired'
  if ((draft.license || draft.certificates.length) && !draft.declaration) invalid.declaration = 'confirmRequired'
  return invalid
}
