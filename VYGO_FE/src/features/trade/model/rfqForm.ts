import { randomUuid } from '../../../shared/lib/randomUuid'
import type { RfqDraft, RfqItem } from '../api/tradeApi'

/** An RFQ item with a stable client-side key for list rendering. */
export type RfqRow = RfqItem & { lineKey: string }
export type RfqFormState = Omit<RfqDraft, 'requestKey' | 'expectedVersion' | 'items'> & { items: RfqRow[] }

export const MAX_RFQ_ITEMS = 20
export const rfqUnits = ['kg', 'tons', 'containers', 'pieces', 'boxes']
const viRfqUnits: Record<string, string> = { tons: 'Tấn', containers: 'Container', pieces: 'Cái', boxes: 'Thùng' }

export const rfqUnitLabel = (unit: string, vi: boolean) => (vi ? viRfqUnits[unit] || unit : unit)

export const rfqRow = (item?: RfqItem): RfqRow => ({
  name: '',
  quantity: 1,
  unit: 'kg',
  specifications: '',
  ...item,
  lineKey: randomUuid(),
})

/** ISO timestamp -> local `yyyy-MM-ddTHH:mm` for the deadline input. */
export const localDateTimeInput = (value?: string | null) => {
  if (!value) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
