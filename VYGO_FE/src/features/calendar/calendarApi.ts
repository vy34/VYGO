import { request } from '../../shared/api/client'

export type CalendarWorkspace = 'buyer' | 'seller' | 'admin'
export type CalendarRepeat = 'None' | 'Daily' | 'Weekly' | 'Monthly' | 'Yearly'

export type PersonalInput = {
  id: string
  version?: string
  title: string
  description: string
  location: string
  color: string
  startLocal: string
  endLocal: string
  timeZoneId: string
  allDay: boolean
  repeat: CalendarRepeat
  reminderMinutes: number | null
}

export type PersonalOccurrence = PersonalInput & {
  version: string
  occurrenceOn: string
  startsAt: string
  endsAt: string
  seriesStartLocal: string
  seriesEndLocal: string
  completed: boolean
}

export type SystemEventKind =
  | 'RfqResponse'
  | 'RfqNeeded'
  | 'QuotationExpiry'
  | 'QuotationExpectedDelivery'
  | 'ContractStart'
  | 'ContractEnd'
  | 'OrderHandover'
  | 'OrderExpectedDelivery'
  | 'OrderNeeded'
  | 'OrderRequestedDelivery'
  | 'Shipment'
  | 'GoodsReceipt'
  | 'PaymentDue'

export type SystemEvent = {
  id: string
  kind: SystemEventKind
  number: string
  subject: string
  status: string
  on: string | null
  at: string | null
  source: 'Rfq' | 'Sales'
  sourceId: string
}

type CalendarResponse = { system: SystemEvent[]; personal: PersonalOccurrence[] }
const path = '/api/v1/calendar'

export const calendarApi = {
  list: (workspace: CalendarWorkspace, from: string, to: string, timeZone: string, signal: AbortSignal) =>
    request<CalendarResponse>(`${path}?${new URLSearchParams({ workspace, from, to, timeZone })}`, { signal }),
  save: (body: PersonalInput) =>
    request<PersonalOccurrence>(`${path}/personal${body.version ? `/${body.id}` : ''}`, {
      method: body.version ? 'PUT' : 'POST',
      body,
    }),
  remove: (event: PersonalOccurrence) =>
    request<void>(`${path}/personal/${event.id}?version=${event.version}`, { method: 'DELETE' }),
  complete: ({ id, occurrenceOn, version }: PersonalOccurrence, completed: boolean) =>
    request<void>(`${path}/personal/${id}/completion`, {
      method: 'PUT',
      body: { occurrenceOn, version, completed },
    }),
}
