import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import LocalizedDateInput from '../../shared/components/forms/LocalizedDateInput'
import LocalizedDateTimeInput from '../../shared/components/forms/LocalizedDateTimeInput'
import OverviewIcon from '../../shared/components/icons/OverviewIcon'
import SalesActionDialog from '../trade/components/SalesActionDialog'
import type { CalendarRepeat, CalendarWorkspace, PersonalInput, PersonalOccurrence } from './calendarApi'
import { addDays, displayDay, isDate } from './calendarDates'
import { calendarSwatch, isCompleted, isPersonal, systemLabel, systemLink, systemStatus } from './calendarEvents'
import type { CalendarPalette, Entry } from './calendarEvents'

const repeats: Record<CalendarRepeat, [string, string]> = {
  None: ['Không lặp lại', 'Does not repeat'],
  Daily: ['Hằng ngày', 'Daily'],
  Weekly: ['Hằng tuần', 'Weekly'],
  Monthly: ['Hằng tháng', 'Monthly'],
  Yearly: ['Hằng năm', 'Yearly'],
}

function CalendarDateField({
  label,
  allDay,
  value,
  onChange,
}: {
  label: string
  allDay: boolean
  value: string
  onChange: (value: string) => void
}) {
  const id = useId()
  return (
    <div className="sc-date-field" data-field-size={allDay ? 'short' : 'standard'}>
      <label htmlFor={id}>{label}</label>
      {allDay ? (
        <LocalizedDateInput id={id} required value={value} onChange={onChange} />
      ) : (
        <LocalizedDateTimeInput id={id} value={value} onChange={onChange} />
      )}
    </div>
  )
}

export function CalendarEditor({
  initial,
  palette,
  vi,
  busy,
  error,
  close,
  save,
}: {
  initial: PersonalInput
  palette: CalendarPalette
  vi: boolean
  busy: boolean
  error: string
  close: () => void
  save: (event: PersonalInput) => void
}) {
  const [body, setBody] = useState(initial)
  const selectedColor = calendarSwatch(palette, body.color)
  const [invalid, setInvalid] = useState('')
  const update = <Key extends keyof PersonalInput>(key: Key, value: PersonalInput[Key]) => {
    setInvalid('')
    setBody((current) => ({ ...current, [key]: value }))
  }
  const endValue = body.allDay && body.endLocal ? addDays(body.endLocal.slice(0, 10), -1) : body.endLocal
  function toggleAllDay() {
    setInvalid('')
    setBody((current) => {
      const allDay = !current.allDay
      const startDay = current.startLocal.slice(0, 10) || initial.startLocal.slice(0, 10)
      const endDay = current.endLocal.slice(0, 10) || addDays(startDay, allDay ? 0 : 1)
      return {
        ...current,
        allDay,
        startLocal: `${startDay}T${allDay ? '00:00' : '09:00'}`,
        endLocal: allDay
          ? current.endLocal.endsWith('T00:00')
            ? current.endLocal
            : `${addDays(endDay, 1)}T00:00`
          : `${addDays(endDay, -1)}T10:00`,
      }
    })
  }

  function updateDate(key: 'startLocal' | 'endLocal', value: string) {
    if (!isDate(value.slice(0, 10))) return update(key, '')
    const day = body.allDay && key === 'endLocal' ? addDays(value, 1) : value
    update(key, body.allDay ? `${day}T00:00` : value)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!body.title.trim() || !body.startLocal || !body.endLocal || body.startLocal >= body.endLocal) {
      setInvalid(
        vi
          ? 'Nhập tiêu đề và chọn thời điểm kết thúc sau thời điểm bắt đầu.'
          : 'Enter a title and an end after the start.',
      )
      return
    }
    save(body)
  }

  return (
    <SalesActionDialog
      modal
      className="sc-dialog sc-editor"
      headingIcon="calendar"
      label={initial.version ? (vi ? 'Chỉnh sửa sự kiện' : 'Edit event') : vi ? 'Tạo sự kiện' : 'Create event'}
      busy={busy}
      onClose={close}
    >
      <form className="sc-form" onSubmit={submit}>
        <fieldset disabled={busy} className="sc-form-fields">
          {initial.version && initial.repeat !== 'None' && (
            <p className="sc-form-note">
              {vi ? 'Thay đổi áp dụng cho toàn bộ chuỗi lặp.' : 'Changes apply to the entire series.'}
            </p>
          )}
          <label className="sc-form-field" data-field-size="text">
            <span>{vi ? 'Tiêu đề' : 'Title'}</span>
            <input
              autoFocus
              required
              maxLength={160}
              value={body.title}
              onChange={(e) => update('title', e.target.value)}
            />
          </label>
          <div className="sc-form-field">
            <span>{vi ? 'Thời gian' : 'Time'}</span>
            <div className="sc-form-schedule">
              <label className="sc-checkbox">
                <input type="checkbox" checked={body.allDay} onChange={toggleAllDay} /> {vi ? 'Cả ngày' : 'All day'}
              </label>
              <div className="sc-form-dates" data-timed={!body.allDay}>
                <CalendarDateField
                  label={vi ? 'Bắt đầu' : 'Start'}
                  allDay={body.allDay}
                  value={body.allDay ? body.startLocal.slice(0, 10) : body.startLocal}
                  onChange={(value) => updateDate('startLocal', value)}
                />
                <CalendarDateField
                  label={vi ? 'Kết thúc' : 'End'}
                  allDay={body.allDay}
                  value={endValue}
                  onChange={(value) => updateDate('endLocal', value)}
                />
              </div>
              {!body.allDay && (
                <span className="sc-form-note sc-time-zone">
                  <OverviewIcon name="globe" size={13} /> {body.timeZoneId}
                </span>
              )}
            </div>
          </div>
          <label className="sc-form-field" data-field-size="text">
            <span>{vi ? 'Địa điểm' : 'Location'}</span>
            <input maxLength={300} value={body.location} onChange={(e) => update('location', e.target.value)} />
          </label>
          <label className="sc-form-field" data-field-size="text">
            <span>{vi ? 'Mô tả' : 'Description'}</span>
            <textarea
              rows={2}
              maxLength={3000}
              value={body.description}
              onChange={(e) => update('description', e.target.value)}
            />
          </label>
          <label className="sc-form-field" data-field-size="standard">
            <span>{vi ? 'Lặp lại' : 'Repeat'}</span>
            <select value={body.repeat} onChange={(e) => update('repeat', e.target.value as CalendarRepeat)}>
              {Object.entries(repeats).map(([value, label]) => (
                <option key={value} value={value}>
                  {label[vi ? 0 : 1]}
                </option>
              ))}
            </select>
          </label>
          <label className="sc-form-field" data-field-size="short">
            <span>{vi ? 'Nhắc trước (phút)' : 'Remind before (min)'}</span>
            <input
              type="number"
              min={0}
              max={40320}
              placeholder={vi ? 'Không nhắc' : 'No reminder'}
              value={body.reminderMinutes ?? ''}
              onChange={(e) => update('reminderMinutes', e.target.value === '' ? null : e.target.valueAsNumber)}
            />
          </label>
          <div className="sc-form-field">
            <span>{vi ? 'Màu sự kiện' : 'Event color'}</span>
            <div className="sc-colors" role="group" aria-label={vi ? 'Màu sự kiện' : 'Event color'}>
              {palette.map((swatch) => (
                <button
                  type="button"
                  key={swatch.token}
                  aria-pressed={selectedColor === swatch}
                  aria-label={swatch.label[vi ? 0 : 1]}
                  style={{ backgroundColor: swatch.background, color: swatch.textColor }}
                  onClick={() => update('color', swatch.value)}
                >
                  {selectedColor === swatch && <OverviewIcon name="check" size={15} />}
                </button>
              ))}
            </div>
          </div>
        </fieldset>
        {(invalid || error) && (
          <p role="alert" className="sc-error">
            {invalid || error}
          </p>
        )}
        <footer className="sales-action-footer">
          <button type="button" className="sc-control" disabled={busy} onClick={close}>
            {vi ? 'Hủy' : 'Cancel'}
          </button>
          <button type="submit" className="sc-control sc-primary" disabled={busy}>
            {vi ? 'Lưu sự kiện' : 'Save event'}
          </button>
        </footer>
      </form>
    </SalesActionDialog>
  )
}

export function CalendarDetails({
  entry,
  workspace,
  locale,
  zone,
  busy,
  error,
  onComplete,
  close,
  edit,
  remove,
}: {
  entry: Entry
  workspace: CalendarWorkspace
  locale: string
  zone: string
  busy: boolean
  error: string
  onComplete: (event: PersonalOccurrence, completed: boolean) => void
  close: () => void
  edit: () => void
  remove: () => void
}) {
  const vi = locale === 'vi'
  const { event } = entry
  const personal = isPersonal(event)
  const completed = isCompleted(event)
  const from = entry.start.slice(0, 10)
  const to = entry.allDay ? addDays(entry.end.slice(0, 10), -1) : entry.end.slice(0, 10)
  const date = from === to ? displayDay(from, locale) : `${displayDay(from, locale)} – ${displayDay(to, locale)}`
  const time = entry.allDay
    ? personal
      ? vi
        ? 'Cả ngày'
        : 'All day'
      : ''
    : `${entry.start.slice(11)}${personal ? ` – ${entry.end.slice(11)}` : ''} · ${zone}`
  const reminder = personal ? event.reminderMinutes : null
  const statusTone =
    !personal &&
    (completed ? 'success' : ['Overdue', 'Expired', 'Declined'].includes(event.status) ? 'alert' : 'neutral')

  return (
    <SalesActionDialog
      modal
      className="sc-dialog sc-detail-dialog"
      headingIcon={personal ? 'calendar' : 'document'}
      label={personal ? entry.title : systemLabel(event.kind, vi)}
      busy={busy}
      onClose={close}
    >
      <dl className="sc-details">
        <div>
          <dt>{vi ? 'Thời gian' : 'Time'}</dt>
          <dd>
            <strong>{date}</strong>
            {time && <span className="sc-detail-time">{time}</span>}
          </dd>
        </div>
        {personal ? (
          <>
            <div>
              <dt>{vi ? 'Tiến độ' : 'Progress'}</dt>
              <dd>
                <label className="sc-checkbox">
                  <input
                    type="checkbox"
                    checked={completed}
                    disabled={busy}
                    onChange={(change) => onComplete(event, change.target.checked)}
                  />
                  {completed ? (vi ? 'Đã hoàn thành' : 'Completed') : vi ? 'Đánh dấu hoàn thành' : 'Mark complete'}
                </label>
              </dd>
            </div>
            {event.location && (
              <div>
                <dt>{vi ? 'Địa điểm' : 'Location'}</dt>
                <dd>{event.location}</dd>
              </div>
            )}
            {event.description && (
              <div>
                <dt>{vi ? 'Mô tả' : 'Description'}</dt>
                <dd className="sc-description">{event.description}</dd>
              </div>
            )}
            {event.repeat !== 'None' && (
              <div>
                <dt>{vi ? 'Lặp lại' : 'Repeat'}</dt>
                <dd>{repeats[event.repeat][vi ? 0 : 1]}</dd>
              </div>
            )}
            {reminder !== null && (
              <div>
                <dt>{vi ? 'Nhắc nhở' : 'Reminder'}</dt>
                <dd>
                  {reminder === 0
                    ? vi
                      ? 'Khi bắt đầu'
                      : 'At start'
                    : vi
                      ? `Trước ${reminder} phút`
                      : `${reminder} minutes before`}
                </dd>
              </div>
            )}
          </>
        ) : (
          <>
            {event.number && (
              <div>
                <dt>{vi ? (event.source === 'Rfq' ? 'Mã RFQ' : 'Số chứng từ') : 'Reference'}</dt>
                <dd>
                  <span className="sc-document-number">{event.number}</span>
                </dd>
              </div>
            )}
            {event.status && (
              <div>
                <dt>{vi ? 'Trạng thái' : 'Status'}</dt>
                <dd>
                  <span className="sc-status" data-tone={statusTone}>
                    {systemStatus(event.status, vi)}
                  </span>
                </dd>
              </div>
            )}
            {event.subject && (
              <div>
                <dt>
                  {event.kind === 'PaymentDue' ? (vi ? 'Kỳ thanh toán' : 'Installment') : vi ? 'Nội dung' : 'Details'}
                </dt>
                <dd>{event.subject}</dd>
              </div>
            )}
          </>
        )}
      </dl>
      {error && (
        <p role="alert" className="sc-error">
          {error}
        </p>
      )}
      <footer className="sales-action-footer">
        {personal ? (
          <>
            <button type="button" className="sc-control sc-danger" onClick={remove} disabled={busy}>
              <OverviewIcon name="trash" size={16} />
              {vi ? 'Xóa' : 'Delete'}
            </button>
            <button type="button" className="sc-control sc-primary" onClick={edit} disabled={busy}>
              <OverviewIcon name="edit" size={16} />
              {vi ? 'Chỉnh sửa' : 'Edit'}
            </button>
          </>
        ) : (
          <Link className="sc-control sc-primary" to={systemLink(event, workspace)}>
            {event.source === 'Rfq' ? (vi ? 'Mở RFQ' : 'Open RFQ') : vi ? 'Mở chứng từ' : 'Open document'}
            <OverviewIcon name="arrow" size={16} />
          </Link>
        )}
      </footer>
    </SalesActionDialog>
  )
}
