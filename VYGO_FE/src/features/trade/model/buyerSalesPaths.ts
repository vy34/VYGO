export const buyerSalesPaths = {
  Order: '/buyer/sales',
  Contract: '/buyer/contracts',
  Quotation: '/buyer/quotations',
} as const

export type BuyerSalesRegister = keyof typeof buyerSalesPaths
