/** Short money for the ledger: "1,25 tỷ ₫", "480 triệu ₫", "$12.4K". */
export function ledgerMoney(amount: number, currency: string, locale: string) {
  if (currency === 'VND' && locale === 'vi') {
    const short = (value: number, digits: number) =>
      new Intl.NumberFormat('vi', { maximumFractionDigits: digits }).format(value)
    if (Math.abs(amount) >= 1e9) return `${short(amount / 1e9, 2)} tỷ ₫`
    if (Math.abs(amount) >= 1e6) return `${short(amount / 1e6, 1)} triệu ₫`
  }
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    notation: Math.abs(amount) >= 1e6 ? 'compact' : 'standard',
    maximumFractionDigits: currency === 'VND' ? 0 : 1,
  }).format(amount)
}

export function responseTime(hours: number, vi: boolean) {
  if (hours < 1) return vi ? 'dưới 1 giờ' : 'under 1 hour'
  if (hours < 48) {
    const value = Math.round(hours)
    return vi ? `${value} giờ` : `${value} ${value === 1 ? 'hour' : 'hours'}`
  }
  const days = Math.round(hours / 24)
  return vi ? `${days} ngày` : `${days} days`
}
