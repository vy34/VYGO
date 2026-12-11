import type { SalesInput } from '../api/salesTypes'

const currencyDigits = (currency: string) => (currency === 'VND' ? 0 : 2)
const round = (n: bigint, d: bigint) => (n + d / 2n) / d

export function lateShipmentDiscountPreview(total: number, currency: string, percent: number) {
  const scale = 10 ** currencyDigits(currency)
  const totalMinor = BigInt(Math.round(total * scale))
  const discountMinor = round(totalMinor * BigInt(percent), 100n)
  return { discount: Number(discountMinor) / scale, payable: Number(totalMinor - discountMinor) / scale }
}

// Currency rounding and document-discount allocation follow SalesService.Calculate.
// Keep decimal arithmetic in integers; the saved server response remains authoritative.
export function quotationPreview(
  input: Pick<SalesInput, 'currency' | 'lines' | 'documentDiscount' | 'fee' | 'feeTaxRate'>,
) {
  const values = [
    input.documentDiscount,
    input.fee,
    input.feeTaxRate,
    ...input.lines.flatMap((l) => [l.quantity ?? 0, l.unitPrice ?? 0, l.discountRate ?? 0, l.taxRate ?? 0]),
  ]
  if (values.some((n) => !Number.isFinite(n) || n < 0 || n > 1e15)) return null
  const scale = 1_000_000n
  const currencyScale = 10n ** BigInt(currencyDigits(input.currency))
  const decimal = (n: number) => BigInt(n.toFixed(6).replace('.', ''))
  const cash = (n: number) => round(decimal(n) * currencyScale, scale)
  const gross = input.lines.map((l) =>
    round(decimal(l.quantity ?? 0) * decimal(l.unitPrice ?? 0) * currencyScale, scale * scale),
  )
  const bases = gross.map(
    (amount, i) => amount - round(amount * decimal(input.lines[i].discountRate ?? 0), 100n * scale),
  )
  const sum = bases.reduce((a, b) => a + b, 0n)
  let remaining = cash(input.documentDiscount)
  if (remaining > sum || bases.some((n) => n < 0n)) return null
  const last = bases.reduce((last, n, i) => (n > 0n ? i : last), -1)
  const lines = bases.map((base, i) => {
    const share = i === last ? remaining : sum === 0n ? 0n : round(cash(input.documentDiscount) * base, sum)
    const allocated = share < remaining ? share : remaining
    remaining -= allocated
    const net = base - allocated
    const tax =
      input.lines[i].taxTreatment === 'Rate' ? round(net * decimal(input.lines[i].taxRate ?? 0), 100n * scale) : 0n
    return { discount: gross[i] - net, tax, total: net + tax }
  })
  const fee = cash(input.fee)
  const feeTax = round(fee * decimal(input.feeTaxRate), 100n * scale)
  const number = (n: bigint) => Number(n) / Number(currencyScale)
  return {
    gross: number(gross.reduce((a, b) => a + b, 0n)),
    discount: number(lines.reduce((sum, l) => sum + l.discount, 0n)),
    fee: number(fee),
    tax: number(lines.reduce((sum, l) => sum + l.tax, feeTax)),
    total: number(lines.reduce((sum, l) => sum + l.total, fee + feeTax)),
    lines: lines.map((l) => ({ total: number(l.total) })),
  }
}
