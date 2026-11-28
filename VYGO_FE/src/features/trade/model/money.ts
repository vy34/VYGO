/** Formats an amount as currency using the `vi-VN` / `en-GB` locale convention. */
export const formatMoney = (value: number, currency: string, vi: boolean) =>
  new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency }).format(value)
