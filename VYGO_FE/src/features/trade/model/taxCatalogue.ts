export type TaxChoice = { code: string; treatment: string; rate: number; vi: string; en: string }
export const taxCatalogue: TaxChoice[] = [
  ...[0, 5, 8, 10].map((rate) => ({
    code: String(rate).padStart(2, '0'),
    treatment: 'Rate',
    rate,
    vi: `Hàng hóa, dịch vụ chịu thuế suất GTGT ${rate}%`,
    en: `Goods and services with ${rate}% VAT`,
  })),
  {
    code: 'KT',
    treatment: 'Exempt',
    rate: 0,
    vi: 'Hàng hóa, dịch vụ không chịu thuế GTGT',
    en: 'Goods and services exempt from VAT',
  },
  ...[5, 8, 10].map((rate) => ({
    code: `NK${String(rate).padStart(2, '0')}`,
    treatment: 'NotDeclared',
    rate: 0,
    vi: `Hàng hóa, dịch vụ không kê khai GTGT (nhóm ${rate}%)`,
    en: `VAT not declared (${rate}% group)`,
  })),
  { code: 'NK', treatment: 'NotDeclared', rate: 0, vi: 'Không kê khai thuế GTGT', en: 'VAT not declared' },
]

export function selectedTax(code: string | undefined, treatment: string | undefined, rate = 0) {
  return taxCatalogue.find((choice) =>
    code
      ? choice.code === code && choice.treatment === treatment && choice.rate === rate
      : choice.treatment === treatment && choice.rate === rate && (treatment !== 'NotDeclared' || choice.code === 'NK'),
  )
}
