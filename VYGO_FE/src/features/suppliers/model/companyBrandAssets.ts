const brandAvatars: { terms: string[]; src: string }[] = [
  { terms: ['acecook'], src: '/images/companies/acecook.png' },
  { terms: ['chuoi thuc pham th', 'th true milk'], src: '/images/companies/th.png' },
]

export function companyBrandAvatar(name: string) {
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('vi')
  return brandAvatars.find((brand) => brand.terms.some((term) => normalized.includes(term)))?.src ?? null
}
