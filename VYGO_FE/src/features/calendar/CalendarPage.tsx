import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useLocation } from 'react-router'
import { ApiError } from '../../shared/api/client'
import { useLocale } from '../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../shared/components/icons/OverviewIcon'
import ConfirmDialog from '../../shared/components/dialogs/ConfirmDialog'
import { calendarApi } from './calendarApi'
import type { CalendarWorkspace, PersonalInput, PersonalOccurrence } from './calendarApi'
import {
  calendarRange,
  changePage,
  dayOfMonth,
  displayDay,
  displayMonth,
  isDate,
  localWall,
  minuteAt,
} from './calendarDates'
import type { CalendarView } from './calendarDates'
import {
  isPersonal,
  newEvent,
  personalEntry,
  readCalendarPalette,
  reposition,
  seriesInput,
  systemEntry,
} from './calendarEvents'
import type { CalendarGesture, CalendarTarget, Entry } from './calendarEvents'
import CalendarGrid from './CalendarGrid'
import { CalendarDetails, CalendarEditor } from './CalendarDialog'
import '../../shared/styles/page-titles.css'
import './calendar.css'

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
const todayInZone = () => localWall(new Date(), zone).slice(0, 10)
const views = { month: ['Tháng', 'Month'], week: ['Tuần', 'Week'], day: ['Ngày', 'Day'] } as const
type Data = Awaited<ReturnType<typeof calendarApi.list>>
type Drag = { pointerId: number; x: number; y: number; active: boolean; gesture: CalendarGesture }

export default function CalendarPage({ workspace }: { workspace: CalendarWorkspace }) {
  const { key, search } = useLocation()
  const params = new URLSearchParams(search)
  const dateParam = params.get('date')
  const eventParam = params.get('event')
  const onParam = params.get('on')
  return <CalendarWorkspacePage key={key} {...{ workspace, dateParam, eventParam, onParam }} />
}

function CalendarWorkspacePage({
  workspace,
  dateParam,
  eventParam,
  onParam,
}: {
  workspace: CalendarWorkspace
  dateParam: string | null
  eventParam: string | null
  onParam: string | null
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [today, setToday] = useState(todayInZone)
  const [focus, setFocus] = useState(isDate(dateParam) ? dateParam : today)
  const [miniFocus, setMiniFocus] = useState(focus)
  const [view, setView] = useState<CalendarView>('month')
  const [filters, setFilters] = useState({ system: true, personal: true })
  const [response, setResponse] = useState<{ key: string; data: Data } | null>(null)
  const [failed, setFailed] = useState('')
  const [revision, setRevision] = useState(0)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [dismissedLink, setDismissedLink] = useState(false)
  const [editor, setEditor] = useState<PersonalInput | null>(null)
  const [deleteEvent, setDeleteEvent] = useState<PersonalOccurrence | null>(null)
  const [changeSeries, setChangeSeries] = useState<PersonalInput | null>(null)
  const [busy, setBusy] = useState(false)
  const [mutationError, setMutationError] = useState('')
  const [drop, setDrop] = useState<CalendarTarget | null>(null)
  const drag = useRef<Drag | null>(null)
  const suppressClick = useRef(0)
  const saving = useRef(false)
  const alive = useRef(true)
  const periodTitle = useRef<HTMLHeadingElement>(null)

  const { from, to, days } = useMemo(() => calendarRange(focus, view), [focus, view])
  const key = `${workspace}/${from}/${to}`
  const data = response?.key === key ? response.data : null
  const palette = useMemo(() => readCalendarPalette(), [])
  const personal = useMemo(
    () => (data?.personal ?? []).map((row) => personalEntry(row, zone, palette)),
    [data, palette],
  )
  const entries = useMemo(
    () =>
      [
        ...(filters.system ? (data?.system ?? []).map((row) => systemEntry(row, zone, vi)) : []),
        ...(filters.personal ? personal : []),
      ].sort((left, right) => Number(right.allDay) - Number(left.allDay) || left.start.localeCompare(right.start)),
    [data, filters.personal, filters.system, personal, vi],
  )
  const details = selectedKey
    ? entries.find((entry) => entry.key === selectedKey)
    : eventParam && !dismissedLink
      ? personal.find(
          (entry) =>
            entry.event.id === eventParam &&
            isPersonal(entry.event) &&
            (!onParam || entry.event.occurrenceOn === onParam),
        )
      : null

  function closeDetails() {
    setSelectedKey(null)
    setDismissedLink(true)
  }

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  useEffect(() => {
    let controller: AbortController | undefined
    async function load() {
      controller?.abort()
      const current = new AbortController()
      controller = current
      try {
        const result = await calendarApi.list(
          workspace,
          from,
          to,
          zone,
          AbortSignal.any([current.signal, AbortSignal.timeout(15_000)]),
        )
        if (!current.signal.aborted) {
          setResponse({ key, data: result })
          setFailed('')
        }
      } catch {
        if (!current.signal.aborted) setFailed(key)
      }
    }
    const refreshVisible = () => {
      if (document.visibilityState === 'visible') {
        setToday(todayInZone())
        void load()
      }
    }
    void load()
    const timer = window.setInterval(refreshVisible, 60_000)
    window.addEventListener('focus', refreshVisible)
    document.addEventListener('visibilitychange', refreshVisible)
    return () => {
      controller?.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshVisible)
      document.removeEventListener('visibilitychange', refreshVisible)
    }
  }, [from, key, revision, to, workspace])

  function select(day: string, mode = view) {
    if (!isDate(day)) return
    setFocus(day)
    setMiniFocus(day)
    setView(mode)
  }

  function create(day: string, minutes?: number) {
    if (saving.current) return
    setMutationError('')
    setEditor(newEvent(day, zone, palette[0].value, minutes))
  }

  function openEntry(entry: Entry) {
    if (Date.now() >= suppressClick.current) setSelectedKey(entry.key)
  }

  function openDay(day: string) {
    select(day, 'day')
    periodTitle.current?.focus()
  }

  function errorMessage(error: unknown) {
    if (error instanceof ApiError && (error.status === 409 || error.status === 404))
      return vi
        ? 'Sự kiện đã thay đổi. Hãy tải lại lịch rồi thử lại.'
        : 'This event changed. Reload the calendar and try again.'
    if (error instanceof ApiError && error.status === 400)
      return vi
        ? 'Kiểm tra thời gian, múi giờ và lời nhắc. Sự kiện có thể kéo dài tối đa 366 ngày.'
        : 'Check the dates, time zone, and reminder. Events can last up to 366 days.'
    return vi ? 'Không thể lưu thay đổi. Hãy thử lại.' : 'The change could not be saved. Try again.'
  }

  async function mutate(action: () => Promise<unknown>, afterSave?: () => void) {
    if (saving.current) return
    saving.current = true
    setBusy(true)
    setMutationError('')
    try {
      await action()
      if (alive.current) {
        if (afterSave) afterSave()
        else {
          setEditor(null)
          closeDetails()
        }
        setRevision((value) => value + 1)
      }
    } catch (error) {
      if (alive.current) {
        setMutationError(errorMessage(error))
        setRevision((value) => value + 1)
      }
    } finally {
      saving.current = false
      if (alive.current) setBusy(false)
    }
  }

  function complete(event: PersonalOccurrence, completed: boolean) {
    void mutate(
      () => calendarApi.complete(event, completed),
      () => {
        setResponse(
          (current) =>
            current && {
              ...current,
              data: {
                ...current.data,
                personal: current.data.personal.map((row) =>
                  row.id === event.id && row.occurrenceOn === event.occurrenceOn ? { ...row, completed } : row,
                ),
              },
            },
        )
      },
    )
  }

  function onGrab(event: ReactPointerEvent, gesture: CalendarGesture) {
    if (event.button !== 0 || !event.isPrimary || saving.current) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, active: false, gesture }
  }

  function getTarget(event: ReactPointerEvent, gesture: CalendarGesture): CalendarTarget | null {
    const hit = document.elementFromPoint(event.clientX, event.clientY)
    if (view !== 'month' && !gesture.entry.allDay) {
      const column = hit?.closest<HTMLElement>('[data-calendar-time]')
      if (column?.dataset.calendarTime)
        return { day: column.dataset.calendarTime, minutes: minuteAt(column, event.clientY, Math.round) }
      return null
    }
    const cell = hit?.closest<HTMLElement>('[data-calendar-day]')
    return cell?.dataset.calendarDay ? { day: cell.dataset.calendarDay } : null
  }

  function onMove(event: ReactPointerEvent) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    if (!current.active && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 6) return
    current.active = true
    const target = getTarget(event, current.gesture)
    setDrop((previous) => (previous?.day === target?.day && previous?.minutes === target?.minutes ? previous : target))
  }

  function onRelease(event: ReactPointerEvent, cancelled = false) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    drag.current = null
    setDrop(null)
    if (!current.active || cancelled) return
    suppressClick.current = Date.now() + 350
    const target = getTarget(event, current.gesture)
    const input = target ? reposition(current.gesture, target, zone) : null
    if (!input) return
    if (input.repeat === 'None') void mutate(() => calendarApi.save(input))
    else setChangeSeries(input)
  }

  const title = vi ? 'Lịch thông minh' : 'Smart Calendar'
  const dateFormat = { day: 'numeric', month: 'short' } as const
  const rangeTitle =
    view === 'month'
      ? displayMonth(focus, locale)
      : view === 'week'
        ? `${displayDay(days[0], locale, dateFormat)} – ${displayDay(days[6], locale, { ...dateFormat, year: 'numeric' })}`
        : displayDay(focus, locale)
  const miniDays = calendarRange(miniFocus, 'month').days
  const changeMiniMonth = (direction: number) => {
    const day = changePage(miniFocus, 'month', direction)
    if (isDate(day)) setMiniFocus(day)
  }
  const nav = (name: 'previous' | 'next', go: () => void) => (
    <button
      type="button"
      className={`sc-icon sc-${name}`}
      onClick={go}
      aria-label={name === 'previous' ? (vi ? 'Kỳ trước' : 'Previous period') : vi ? 'Kỳ sau' : 'Next period'}
    >
      <OverviewIcon name="chevron" size={17} />
    </button>
  )
  return (
    <section
      className="smart-calendar"
      aria-labelledby="smart-calendar-title"
      onPointerMove={onMove}
      onPointerUp={onRelease}
      onPointerCancel={(event) => onRelease(event, true)}
    >
      <header className="sc-heading">
        <h1 id="smart-calendar-title" className="workspace-page-title">
          <OverviewIcon name="calendar" size={26} /> {title}
        </h1>
      </header>
      <div className="sc-layout">
        <div className="sc-board">
          <div className="sc-toolbar">
            <div className="sc-movement">
              <div className="sc-arrows">
                {nav('previous', () => select(changePage(focus, view, -1)))}
                {nav('next', () => select(changePage(focus, view, 1)))}
              </div>
              <h2 aria-live="polite" ref={periodTitle} tabIndex={-1}>
                {rangeTitle}
              </h2>
            </div>
            <div className="sc-toolbar-actions">
              <button className="sc-control" type="button" onClick={() => select(today)}>
                {vi ? 'Hôm nay' : 'Today'}
              </button>
              <div className="sc-views" role="group" aria-label={vi ? 'Chế độ xem' : 'Calendar view'}>
                {(Object.keys(views) as CalendarView[]).map((mode) => (
                  <button key={mode} type="button" aria-pressed={mode === view} onClick={() => setView(mode)}>
                    {views[mode][vi ? 0 : 1]}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {failed === key && (
            <div className="sc-banner" role="alert">
              {vi ? 'Không thể tải lịch.' : 'Could not load the calendar.'}
              <button className="sc-control" type="button" onClick={() => setRevision((value) => value + 1)}>
                {vi ? 'Thử lại' : 'Retry'}
              </button>
            </div>
          )}
          {!data && failed !== key && (
            <div className="sc-loading" role="status">
              {vi ? 'Đang tải lịch…' : 'Loading calendar…'}
            </div>
          )}
          {!editor && !details && mutationError && (
            <div className="sc-banner" role="alert">
              {mutationError}
            </div>
          )}
          <div className="sc-grid-wrap">
            <CalendarGrid
              {...{ days, focus, today, locale, view, entries, drop, onGrab }}
              onCreate={create}
              onDay={openDay}
              onOpen={openEntry}
              onComplete={complete}
              busy={busy}
            />
          </div>
          <div className="sc-zone" title={vi ? 'Múi giờ hiển thị' : 'Display time zone'}>
            <OverviewIcon name="globe" size={14} /> {zone}
          </div>
        </div>
        <aside className="sc-sidebar">
          <div className="sc-mini">
            <div className="sc-mini-head">
              <strong>{displayMonth(miniFocus, locale)}</strong>
              {nav('previous', () => changeMiniMonth(-1))}
              {nav('next', () => changeMiniMonth(1))}
            </div>
            <div className="sc-mini-grid">
              {miniDays.slice(0, 7).map((day) => (
                <span key={day}>{displayDay(day, locale, { weekday: 'narrow' })}</span>
              ))}
              {miniDays.map((day) => (
                <button
                  key={day}
                  type="button"
                  data-outside={day.slice(0, 7) !== miniFocus.slice(0, 7)}
                  data-today={day === today}
                  aria-pressed={day === focus}
                  aria-label={displayDay(day, locale)}
                  onClick={() => select(day)}
                >
                  {dayOfMonth(day)}
                </button>
              ))}
            </div>
          </div>
          <div className="sc-filters" role="group" aria-label={vi ? 'Hiển thị sự kiện' : 'Visible calendars'}>
            {workspace !== 'admin' && (
              <label>
                <input
                  type="checkbox"
                  checked={filters.system}
                  onChange={(e) => setFilters({ ...filters, system: e.target.checked })}
                />
                {vi ? 'Nghiệp vụ' : 'System'}
              </label>
            )}
            <label>
              <input
                type="checkbox"
                checked={filters.personal}
                onChange={(e) => setFilters({ ...filters, personal: e.target.checked })}
              />
              {vi ? 'Cá nhân' : 'Personal'}
            </label>
          </div>
        </aside>
      </div>
      {details && !editor && !deleteEvent && (
        <CalendarDetails
          entry={details}
          {...{ locale, workspace, zone }}
          busy={busy}
          error={mutationError}
          onComplete={complete}
          close={closeDetails}
          edit={() => {
            if (isPersonal(details.event)) {
              setMutationError('')
              setEditor(seriesInput(details.event))
            }
          }}
          remove={() => {
            if (isPersonal(details.event)) setDeleteEvent(details.event)
          }}
        />
      )}
      {editor && (
        <CalendarEditor
          key={editor.id}
          initial={editor}
          palette={palette}
          vi={vi}
          busy={busy}
          error={mutationError}
          close={() => {
            setEditor(null)
            setMutationError('')
          }}
          save={(input) => void mutate(() => calendarApi.save(input))}
        />
      )}
      {deleteEvent && (
        <ConfirmDialog
          title={vi ? 'Xóa sự kiện?' : 'Delete event?'}
          message={
            deleteEvent.repeat === 'None'
              ? deleteEvent.title
              : vi
                ? 'Thao tác sẽ xóa toàn bộ chuỗi lặp.'
                : 'This will delete the entire series.'
          }
          confirmLabel={vi ? 'Xóa' : 'Delete'}
          cancelLabel={vi ? 'Hủy' : 'Cancel'}
          onCancel={() => setDeleteEvent(null)}
          onConfirm={() => {
            setDeleteEvent(null)
            closeDetails()
            void mutate(() => calendarApi.remove(deleteEvent))
          }}
        />
      )}
      {changeSeries && (
        <ConfirmDialog
          title={vi ? 'Cập nhật chuỗi lặp?' : 'Update recurring series?'}
          message={
            vi ? 'Thay đổi thời gian áp dụng cho toàn bộ chuỗi lặp.' : 'The time change applies to the entire series.'
          }
          confirmLabel={vi ? 'Cập nhật' : 'Update'}
          cancelLabel={vi ? 'Hủy' : 'Cancel'}
          onCancel={() => setChangeSeries(null)}
          onConfirm={() => {
            setChangeSeries(null)
            void mutate(() => calendarApi.save(changeSeries))
          }}
        />
      )}
    </section>
  )
}
