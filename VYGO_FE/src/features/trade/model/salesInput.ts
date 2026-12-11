import type { SalesInput } from '../api/salesTypes'

export function prepareSalesInput(input: SalesInput): SalesInput {
  return {
    ...input,
    effectiveFrom: input.effectiveFrom || null,
    effectiveUntil: input.effectiveUntil || null,
    neededOn: input.neededOn || null,
    exchangeRateDate: input.exchangeRateDate || null,
  }
}
