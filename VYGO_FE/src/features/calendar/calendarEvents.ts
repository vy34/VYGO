import type { CalendarWorkspace, PersonalInput, PersonalOccurrence, SystemEvent } from './calendarApi'
import { addDays, addWall, DAY_MINUTES, dateAtMinute, daysBetween, localWall, wallDifference } from './calendarDates'
import { randomUuid } from '../../shared/lib/randomUuid'

export type Entry = {
  key: string
  title: string
  start: string
  end: string
  allDay: boolean
  accent: string
  event: PersonalOccurrence | SystemEvent
}

const labels = {
  RfqResponse: ['Hạn phản hồi RFQ', 'RFQ response deadline', 'Hạn phản hồi', 'RFQ deadline', 'var(--sc-rfq)'],
  RfqNeeded: ['Ngày cần hàng theo RFQ', 'RFQ requested delivery', 'Ngày cần hàng', 'Required date', 'var(--sc-rfq)'],
  QuotationExpiry: [
    'Hết hiệu lực báo giá',
    'Quotation expiry',
    'Hết hạn báo giá',
    'Quote expiry',
    'var(--sc-document)',
  ],
  QuotationExpectedDelivery: [
    'Ngày giao dự kiến theo báo giá',
    'Estimated delivery on quotation',
    'Dự kiến giao',
    'Estimated delivery',
    'var(--sc-document)',
  ],
  ContractStart: [
    'Hợp đồng có hiệu lực',
    'Contract starts',
    'Hợp đồng có hiệu lực',
    'Contract starts',
    'var(--sc-document)',
  ],
  ContractEnd: ['Hợp đồng hết hiệu lực', 'Contract ends', 'Hợp đồng hết hạn', 'Contract expiry', 'var(--sc-document)'],
  OrderHandover: [
    'Hạn bàn giao đơn hàng',
    'Order handover deadline',
    'Hạn bàn giao',
    'Handover deadline',
    'var(--sc-order)',
  ],
  OrderExpectedDelivery: [
    'Dự kiến giao hàng',
    'Expected delivery',
    'Dự kiến giao',
    'Expected delivery',
    'var(--sc-order)',
  ],
  OrderNeeded: [
    'Ngày cần hàng theo đơn',
    'Required date on order',
    'Ngày cần hàng',
    'Required date',
    'var(--sc-order)',
  ],
  OrderRequestedDelivery: [
    'Ngày giao hàng đề nghị',
    'Requested delivery',
    'Ngày giao đề nghị',
    'Requested delivery',
    'var(--sc-order)',
  ],
  Shipment: ['Đợt bàn giao hàng', 'Shipment', 'Đợt bàn giao', 'Shipment', 'var(--sc-delivery)'],
  GoodsReceipt: ['Đợt nhận hàng', 'Goods receipt', 'Đợt nhận hàng', 'Goods receipt', 'var(--sc-delivery)'],
  PaymentDue: ['Hạn thanh toán', 'Payment due', 'Hạn thanh toán', 'Payment due', 'var(--sc-payment)'],
}

const statuses: Record<string, [string, string]> = {
  Open: ['Đang mở', 'Open'],
  Submitted: ['Đã gửi', 'Submitted'],
  Responded: ['Đã phản hồi', 'Responded'],
  Published: ['Đã phát hành', 'Published'],
  Accepted: ['Đã chấp thuận', 'Accepted'],
  Declined: ['Đã từ chối', 'Declined'],
  Closed: ['Đã đóng', 'Closed'],
  Expired: ['Hết hiệu lực', 'Expired'],
  Completed: ['Đã hoàn tất', 'Completed'],
  Overdue: ['Quá hạn', 'Overdue'],
  Pending: ['Chờ xác nhận', 'Pending confirmation'],
  Paid: ['Đã thanh toán', 'Paid'],
  Confirmed: ['Đã xác nhận', 'Confirmed'],
  AwaitingSeller: ['Chờ người bán', 'Awaiting seller'],
}

export const systemLabel = (kind: SystemEvent['kind'], vi: boolean) => labels[kind][vi ? 0 : 1]
export const systemCaption = (kind: SystemEvent['kind'], vi: boolean) => labels[kind][vi ? 2 : 3]
export const systemStatus = (status: string, vi: boolean) => statuses[status]?.[vi ? 0 : 1] ?? status
export const isPersonal = (event: Entry['event']): event is PersonalOccurrence => 'occurrenceOn' in event

export function isCompleted(event: Entry['event']): boolean {
  if (isPersonal(event)) return event.completed === true
  switch (event.kind) {
    case 'PaymentDue':
      return event.status === 'Paid'
    case 'Shipment':
    case 'GoodsReceipt':
      return event.status === 'Confirmed' || event.status === 'Closed'
    case 'RfqResponse':
      return event.status === 'Responded'
    default:
      return event.status === 'Completed'
  }
}

export const systemLink = (event: SystemEvent, workspace: CalendarWorkspace) =>
  `/${workspace}/${event.source === 'Rfq' ? 'requests' : 'sales'}/${event.sourceId}`

export function systemEntry(event: SystemEvent, zone: string, vi: boolean): Entry {
  const start = event.on ? `${event.on}T00:00` : localWall(event.at!, zone)
  return {
    key: event.id,
    title: [systemLabel(event.kind, vi), event.number].filter(Boolean).join(' · '),
    start,
    end: addWall(start, event.on ? DAY_MINUTES : 15),
    allDay: !!event.on,
    accent: labels[event.kind][4],
    event,
  }
}

export function personalEntry(event: PersonalOccurrence, zone: string, palette: CalendarPalette): Entry {
  const start = event.allDay ? event.startLocal.slice(0, 16) : localWall(event.startsAt, zone)
  const end = event.allDay ? event.endLocal.slice(0, 16) : localWall(event.endsAt, zone)
  const swatch = calendarSwatch(palette, event.color)
  return {
    key: `${event.id}:${event.occurrenceOn}`,
    title: event.title,
    accent: swatch.background,
    allDay: event.allDay,
    event,
    start,
    end: end > start ? end : addWall(start, (Date.parse(event.endsAt) - Date.parse(event.startsAt)) / 60_000),
  }
}

function personalTextColor(hex: string) {
  const [red, green, blue] = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  const luminance = red * 0.2126 + green * 0.7152 + blue * 0.0722
  return 1.05 / (luminance + 0.05) >= 4.5 ? 'var(--vygo-paper)' : 'var(--vygo-black)'
}

export const startsOn = (entry: Entry) => entry.start.slice(0, 10)
export const showsOn = (entry: Entry, day: string) =>
  entry.start < `${addDays(day, 1)}T00:00` && entry.end > `${day}T00:00`

const personalColors = [
  { token: '--vygo-brand', label: ['Xanh VYGO', 'VYGO green'], legacy: '#286b54' },
  { token: '--vygo-match', label: ['Xanh ngọc', 'Jade'], legacy: '#286697' },
  { token: '--vygo-sourcing-accent', label: ['Xanh ô liu', 'Olive'], legacy: '#7558a5' },
  { token: '--vygo-error', label: ['Đỏ gạch', 'Brick red'], legacy: '#9b4e68' },
  { token: '--vygo-yellow', label: ['Vàng VYGO', 'VYGO gold'], legacy: '#9a591f' },
  { token: '--vygo-muted', label: ['Xám xanh', 'Green gray'], legacy: '#536970' },
] as const

export function readCalendarPalette() {
  const theme = getComputedStyle(document.documentElement)
  return personalColors.map((swatch) => {
    // The calendar API stores hex colors. Render from the theme token and resolve its hex value when saving.
    const value = theme.getPropertyValue(swatch.token).trim().toLowerCase()
    return { ...swatch, value, background: `var(${swatch.token})`, textColor: personalTextColor(value) }
  })
}

export type CalendarPalette = ReturnType<typeof readCalendarPalette>

export function calendarSwatch(palette: CalendarPalette, savedColor: string) {
  const hex = savedColor.toLowerCase()
  return palette.find((swatch) => swatch.value === hex || swatch.legacy === hex) ?? palette[0]
}

export function newEvent(day: string, zone: string, color: string, minutes?: number): PersonalInput {
  const startLocal = dateAtMinute(day, minutes ?? 0)
  return {
    id: randomUuid(),
    title: '',
    description: '',
    location: '',
    color,
    allDay: minutes == null,
    timeZoneId: zone,
    repeat: 'None',
    reminderMinutes: null,
    startLocal,
    endLocal: addWall(startLocal, minutes == null ? DAY_MINUTES : 60),
  }
}

export function seriesInput(event: PersonalOccurrence): PersonalInput {
  const { id, version, title, description, location, color, allDay, repeat, reminderMinutes, timeZoneId } = event
  return {
    id,
    version,
    title,
    description,
    location,
    color,
    allDay,
    repeat,
    reminderMinutes,
    timeZoneId,
    startLocal: event.seriesStartLocal.slice(0, 16),
    endLocal: event.seriesEndLocal.slice(0, 16),
  }
}

export type CalendarTarget = { day: string; minutes?: number }
export type CalendarGesture = { entry: Entry; day: string; fromMinute?: number; resize: boolean }

export function reposition(gesture: CalendarGesture, target: CalendarTarget, viewZone: string): PersonalInput | null {
  const { entry, day, fromMinute, resize } = gesture
  if (!isPersonal(entry.event)) return null
  const body = seriesInput(entry.event)
  const event = entry.event
  const eventDelta = (displayed: string, original: string, offset: number) => {
    if (event.allDay || event.timeZoneId === viewZone) return offset
    const targetInstant = new Date(addWall(displayed, offset))
    return wallDifference(original.slice(0, 16), localWall(targetInstant, event.timeZoneId))
  }
  const timedGrid = !entry.allDay && target.minutes !== undefined && fromMinute !== undefined
  if (resize) {
    const endDay = entry.end.slice(0, 10)
    const delta = entry.allDay
      ? daysBetween(endDay, addDays(target.day, 1)) * DAY_MINUTES
      : timedGrid
        ? wallDifference(entry.end, dateAtMinute(target.day, target.minutes!))
        : daysBetween(addWall(entry.end, -1).slice(0, 10), target.day) * DAY_MINUTES
    if (!delta) return null
    body.endLocal = addWall(body.endLocal, eventDelta(entry.end, event.endLocal, delta))
    return body.endLocal > body.startLocal ? body : null
  }
  const clockDelta = timedGrid ? target.minutes! - fromMinute! : 0
  const delta = daysBetween(day, target.day) * DAY_MINUTES + clockDelta
  if (!delta) return null
  const offset = eventDelta(entry.start, event.startLocal, delta)
  body.startLocal = addWall(body.startLocal, offset)
  body.endLocal = addWall(body.endLocal, offset)
  return body
}
