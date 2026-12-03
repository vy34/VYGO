import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../../../shared/api/client'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import { scheduledRemindersApi } from '../../trade/api/scheduledRemindersApi'
import type { ScheduledReminder } from '../../trade/api/scheduledRemindersApi'
import '../styles/account-reminders.css'

const emptyForm = { title: '', note: '', date: '', time: '' }
const zone = 'Asia/Ho_Chi_Minh'

function vietnamDateFields(value: string) {
  const local = new Date(Date.parse(value) + 7 * 60 * 60 * 1000).toISOString()
  return { date: local.slice(0, 10), time: local.slice(11, 16) }
}

export default function AccountReminders() {
  const { user } = useAuth()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [items, setItems] = useState<ScheduledReminder[] | null>(null)
  const [reload, setReload] = useState(0)
  const [loadFailed, setLoadFailed] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [minimumDate, setMinimumDate] = useState('')
  const statuses = {
    Scheduled: vi ? 'Đã lên lịch' : 'Scheduled',
    Retrying: vi ? 'Đang thử gửi lại' : 'Retrying',
    Sent: vi ? 'Đã chuyển dịch vụ email' : 'Accepted by mail provider',
    Cancelled: vi ? 'Đã hủy' : 'Cancelled',
    Failed: vi ? 'Gửi thất bại' : 'Failed',
    Unknown: vi ? 'Chưa xác định kết quả gửi' : 'Delivery unconfirmed',
  }

  useEffect(() => {
    const controller = new AbortController()
    void scheduledRemindersApi
      .list(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setItems(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true)
      })
    return () => controller.abort()
  }, [reload])

  function reloadList() {
    setLoadFailed(false)
    setReload((value) => value + 1)
  }

  function showForm(item?: ScheduledReminder) {
    setMinimumDate(vietnamDateFields(new Date().toISOString()).date)
    setEditing(item?.id ?? null)
    setForm(item ? { title: item.title, note: item.note, ...vietnamDateFields(item.remindAt) } : emptyForm)
    setOpen(true)
    setNotice('')
    setError('')
  }

  function message(failure: unknown) {
    if (failure instanceof ApiError) {
      if (failure.code === 'REMINDER_EMAIL_REQUIRED')
        return vi ? 'Hãy xác minh email đăng nhập trước.' : 'Verify your sign-in email first.'
      if (failure.code === 'REMINDER_INVALID')
        return vi ? 'Nhập tên và thời điểm trong tương lai.' : 'Enter a title and a future time.'
      if (failure.code === 'REMINDER_LOCKED')
        return vi
          ? 'Trạng thái lịch nhắc đã thay đổi. Hãy tải lại danh sách.'
          : 'The reminder status changed. Refresh the list.'
    }
    return vi ? 'Chưa cập nhật được lịch nhắc. Vui lòng thử lại.' : 'Could not update the reminder. Try again.'
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const remindAt = `${form.date}T${form.time}:00+07:00`
    if (!form.title.trim() || !(Date.parse(remindAt) > Date.now())) {
      setError(vi ? 'Nhập tên và thời điểm trong tương lai.' : 'Enter a title and a future time.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await scheduledRemindersApi.save(
        { title: form.title.trim(), note: form.note.trim(), remindAt },
        editing ?? undefined,
      )
      setOpen(false)
      setNotice(vi ? 'Đã lưu lịch nhắc.' : 'Reminder saved.')
      reloadList()
    } catch (failure) {
      setError(message(failure))
    } finally {
      setBusy(false)
    }
  }

  async function cancel(id: string) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await scheduledRemindersApi.cancel(id)
      if (editing === id) setOpen(false)
      setNotice(vi ? 'Đã hủy lịch nhắc.' : 'Reminder cancelled.')
      reloadList()
    } catch (failure) {
      setError(message(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="ss-account-card account-reminders" aria-labelledby="account-reminders-title">
      <div className="account-reminders-heading">
        <div className="ss-account-card-heading">
          <OverviewIcon name="calendar" size={20} />
          <h2 id="account-reminders-title">{vi ? 'Lịch nhắc' : 'Reminders'}</h2>
        </div>
        <button type="button" disabled={busy || !user?.emailConfirmed} onClick={() => showForm()}>
          {vi ? 'Thêm lịch nhắc' : 'Add reminder'}
        </button>
      </div>
      {user?.emailConfirmed ? (
        <p>
          {vi ? 'Email nhắc sẽ gửi tới' : 'Reminders go to'} <strong>{user.email}</strong>.
        </p>
      ) : (
        <p>
          <Link to="/verify-email">
            {vi ? 'Xác minh email để tạo lịch nhắc' : 'Verify your email to create reminders'}
          </Link>
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="account-reminders-error">
          {error}
        </p>
      )}
      {open && (
        <form className="account-reminders-form" onSubmit={(event) => void save(event)}>
          <label data-field-size="text">
            {vi ? 'Tên lịch nhắc' : 'Reminder title'}
            <input
              required
              maxLength={120}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </label>
          <div className="account-reminders-time">
            <label data-field-size="short">
              {vi ? 'Ngày' : 'Date'}
              <input
                type="date"
                required
                min={minimumDate}
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </label>
            <label data-field-size="short">
              {vi ? 'Giờ Việt Nam' : 'Vietnam time'}
              <input
                type="time"
                required
                value={form.time}
                onChange={(e) => setForm({ ...form, time: e.target.value })}
              />
            </label>
          </div>
          <label data-field-size="text">
            {vi ? 'Ghi chú (tùy chọn)' : 'Note (optional)'}
            <textarea
              maxLength={1000}
              rows={2}
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
            />
          </label>
          <div className="account-reminders-actions">
            <button type="submit" disabled={busy}>
              {vi ? 'Lưu lịch nhắc' : 'Save reminder'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setOpen(false)
                setError('')
              }}
            >
              {vi ? 'Đóng' : 'Close'}
            </button>
          </div>
        </form>
      )}
      {loadFailed ? (
        <p role="alert">
          {vi ? 'Chưa tải được lịch nhắc.' : 'Could not load reminders.'}{' '}
          <button type="button" onClick={reloadList}>
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </p>
      ) : !items ? (
        <p role="status">{vi ? 'Đang tải lịch nhắc…' : 'Loading reminders…'}</p>
      ) : items.length === 0 ? (
        <p>{vi ? 'Bạn chưa có lịch nhắc.' : 'You have no reminders yet.'}</p>
      ) : (
        <ul className="account-reminders-list">
          {items.map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.title}</strong>
                <div>
                  <time dateTime={item.remindAt}>
                    {new Date(item.remindAt).toLocaleString(locale, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                      timeZone: zone,
                    })}
                  </time>
                  {' · '}
                  {statuses[item.status]}
                </div>
                {item.note && <p>{item.note}</p>}
              </div>
              {(item.status === 'Scheduled' || item.status === 'Retrying') && (
                <div className="account-reminders-actions">
                  {item.status === 'Scheduled' && (
                    <button type="button" disabled={busy || !user?.emailConfirmed} onClick={() => showForm(item)}>
                      {vi ? 'Sửa' : 'Edit'}
                    </button>
                  )}
                  <button type="button" disabled={busy} onClick={() => void cancel(item.id)}>
                    {vi ? 'Hủy lịch' : 'Cancel reminder'}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
