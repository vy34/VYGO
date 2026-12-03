import { request } from '../../../shared/api/client'

export type ScheduledReminder = {
  id: string
  title: string
  note: string
  remindAt: string
  status: 'Scheduled' | 'Retrying' | 'Sent' | 'Cancelled' | 'Failed' | 'Unknown'
}

type ReminderInput = Pick<ScheduledReminder, 'title' | 'note' | 'remindAt'>
const path = '/api/v1/reminders'

export const scheduledRemindersApi = {
  list: (signal?: AbortSignal) => request<ScheduledReminder[]>(path, { signal }),
  save: (body: ReminderInput, id?: string) =>
    request<ScheduledReminder>(id ? `${path}/${id}` : path, { method: id ? 'PUT' : 'POST', body }),
  cancel: (id: string) => request<ScheduledReminder>(`${path}/${id}`, { method: 'DELETE' }),
}
