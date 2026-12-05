import { useLayoutEffect, useRef } from 'react'
import type { CSSProperties, MouseEvent, PointerEvent } from 'react'
import OverviewIcon from '../../shared/components/icons/OverviewIcon'
import type { PersonalOccurrence } from './calendarApi'
import {
  addDays,
  DAY_MINUTES,
  dateAtMinute,
  dayOfMonth,
  dayOfWeek,
  displayDay,
  minuteAt,
  wallDifference,
} from './calendarDates'
import type { CalendarView } from './calendarDates'
import { isCompleted, isPersonal, showsOn, startsOn, systemCaption } from './calendarEvents'
import type { CalendarGesture, CalendarTarget, Entry } from './calendarEvents'

type GridProps = {
  days: string[]
  focus: string
  today: string
  locale: string
  view: CalendarView
  entries: Entry[]
  drop: CalendarTarget | null
  busy: boolean
  onCreate: (day: string, minutes?: number) => void
  onDay: (day: string) => void
  onOpen: (entry: Entry) => void
  onComplete: (event: PersonalOccurrence, completed: boolean) => void
  onGrab: (event: PointerEvent, gesture: CalendarGesture) => void
}

type Segment = { entry: Entry; start: number; end: number; lane: number; lanes: number }
const hours = Array.from({ length: 24 }, (_, hour) => hour * 60)

function timedSegments(entries: Entry[], day: string) {
  const midnight = dateAtMinute(day, 0)
  const segments = entries
    .filter((entry) => !entry.allDay && showsOn(entry, day))
    .map((entry): Segment => ({
      entry,
      start: Math.max(0, wallDifference(midnight, entry.start)),
      end: Math.min(DAY_MINUTES, wallDifference(midnight, entry.end)),
      lane: 0,
      lanes: 1,
    }))
    .sort((left, right) => left.start - right.start || right.end - left.end)
  let laneEnds: number[] = []
  let group: Segment[] = []
  for (const segment of segments) {
    if (laneEnds.every((end) => end <= segment.start)) {
      group.forEach((entry) => {
        entry.lanes = laneEnds.length
      })
      group = []
      laneEnds = []
    }
    const free = laneEnds.findIndex((end) => end <= segment.start)
    segment.lane = free === -1 ? laneEnds.length : free
    laneEnds[segment.lane] = Math.max(segment.start + 15, segment.end)
    group.push(segment)
  }
  group.forEach((entry) => {
    entry.lanes = laneEnds.length
  })
  return segments
}

function EventTile({ entry, day, grid, segment }: { entry: Entry; day: string; grid: GridProps; segment?: Segment }) {
  const event = entry.event
  const personal = isPersonal(event)
  const completed = isCompleted(event)
  const vi = grid.locale === 'vi'
  const clock = !entry.allDay && startsOn(entry) === day ? entry.start.slice(11, 16) : ''
  const reference = personal ? '' : event.number
  const caption = personal ? entry.title : systemCaption(event.kind, vi)
  const endsHere = entry.end.slice(0, 10) === day || entry.end === dateAtMinute(addDays(day, 1), 0)
  const style = { '--event-accent': entry.accent } as CSSProperties
  if (segment)
    Object.assign(style, {
      top: `${(segment.start / DAY_MINUTES) * 100}%`,
      height: `${((segment.end - segment.start) / DAY_MINUTES) * 100}%`,
      left: `calc(${(segment.lane / segment.lanes) * 100}% + 3px)`,
      width: `calc(${100 / segment.lanes}% - 6px)`,
    })
  const grab = (event: PointerEvent, resize: boolean) => {
    const column = event.currentTarget.closest('[data-calendar-time]')
    const fromMinute = column ? minuteAt(column, event.clientY, Math.round) : undefined
    grid.onGrab(event, { entry, day, fromMinute, resize })
  }
  return (
    <div className="sc-event" data-timed={!!segment} data-personal={personal} data-completed={completed} style={style}>
      {personal && (
        <input
          className="sc-event-checkbox"
          type="checkbox"
          checked={completed}
          disabled={grid.busy}
          aria-label={`${vi ? 'Hoàn thành' : 'Completed'} · ${entry.title}`}
          onChange={(change) => grid.onComplete(event, change.target.checked)}
        />
      )}
      <button
        type="button"
        className="sc-event-open"
        title={entry.title}
        aria-label={[clock, entry.title, !personal && completed ? (vi ? 'Đã hoàn thành' : 'Completed') : '']
          .filter(Boolean)
          .join(' · ')}
        onClick={() => grid.onOpen(entry)}
        onPointerDown={personal ? (event) => grab(event, false) : undefined}
      >
        <span className="sc-event-caption">{caption}</span>
        {(reference || clock) && (
          <span className="sc-event-meta">
            {reference && <span>{reference}</span>}
            {clock && <time>{clock}</time>}
          </span>
        )}
      </button>
      {personal && endsHere && (
        <button
          type="button"
          tabIndex={-1}
          className="sc-resize"
          title={vi ? 'Kéo để đổi thời lượng' : 'Drag to change duration'}
          aria-label={vi ? 'Đổi thời lượng sự kiện' : 'Change event duration'}
          onPointerDown={(event) => grab(event, true)}
          onClick={() => grid.onOpen(entry)}
        />
      )}
    </div>
  )
}

function MonthGrid(grid: GridProps) {
  const { days, focus, today, locale, entries, drop, onDay, onCreate } = grid
  const vi = locale === 'vi'
  return (
    <div className="sc-month">
      {days.slice(0, 7).map((day) => (
        <div className="sc-weekday" key={day}>
          {displayDay(day, locale, { weekday: 'short' })}
        </div>
      ))}
      {days.map((day) => {
        const events = entries.filter((entry) => showsOn(entry, day))
        return (
          <div
            className="sc-cell"
            key={day}
            data-calendar-day={day}
            data-drop={drop?.day === day}
            data-outside={day.slice(0, 7) !== focus.slice(0, 7)}
            data-weekend={dayOfWeek(day) === 0 || dayOfWeek(day) === 6}
            data-focused={day === focus}
            data-current={day === today}
            onClick={(event) => {
              if (event.target === event.currentTarget) onCreate(day)
            }}
          >
            <div className="sc-cell-head">
              <button
                type="button"
                className="sc-date"
                data-today={day === today}
                aria-current={day === today ? 'date' : undefined}
                aria-label={displayDay(day, locale)}
                onClick={() => onDay(day)}
              >
                {dayOfMonth(day)}
              </button>
              <button
                type="button"
                className="sc-cell-create"
                aria-label={`${locale === 'vi' ? 'Tạo sự kiện' : 'Create event'} · ${displayDay(day, locale)}`}
                onClick={() => onCreate(day)}
              >
                <OverviewIcon name="plus" size={15} />
              </button>
            </div>
            <div className="sc-cell-events">
              {events.slice(0, 2).map((entry) => (
                <EventTile key={entry.key} {...{ entry, day, grid }} />
              ))}
              {events.length > 2 && (
                <button className="sc-more" type="button" onClick={() => onDay(day)}>
                  {vi ? `+${events.length - 2} sự kiện` : `+${events.length - 2} more`}
                </button>
              )}
            </div>
            <button
              className="sc-compact-date"
              type="button"
              aria-label={`${displayDay(day, locale)} · ${events.length} ${vi ? 'sự kiện' : 'events'}`}
              aria-current={day === today ? 'date' : undefined}
              onClick={() => onDay(day)}
            >
              <span>{dayOfMonth(day)}</span>
              <span className="sc-day-markers" aria-hidden="true">
                {events.slice(0, 3).map((entry) => (
                  <i
                    key={entry.key}
                    data-completed={isCompleted(entry.event)}
                    style={{ '--event-accent': entry.accent } as CSSProperties}
                  />
                ))}
                {events.length > 3 && <small>+{events.length - 3}</small>}
              </span>
            </button>
          </div>
        )
      })}
    </div>
  )
}

function TimeGrid(grid: GridProps) {
  const { days, today, locale, entries, drop, onDay, onCreate } = grid
  const scroller = useRef<HTMLDivElement>(null)
  const vi = locale === 'vi'
  useLayoutEffect(() => {
    const element = scroller.current!
    const column = element.querySelector('[data-calendar-time]')
    if (column) element.scrollTop = (column.getBoundingClientRect().height / 24) * 7
  }, [grid.view])

  function createAt(event: MouseEvent<HTMLButtonElement>, day: string, minute: number) {
    const column = event.currentTarget.closest('[data-calendar-time]')
    const time = event.detail && column ? Math.min(DAY_MINUTES - 15, minuteAt(column, event.clientY)) : minute
    onCreate(day, time)
  }

  return (
    <div className="sc-time-scroll" ref={scroller}>
      <div className="sc-time-grid" style={{ '--sc-days': days.length } as CSSProperties}>
        <div className="sc-time-head">
          <div className="sc-time-label" />
          {days.map((day) => (
            <button
              key={day}
              type="button"
              className="sc-time-day"
              onClick={() => onDay(day)}
              aria-current={day === today ? 'date' : undefined}
              aria-label={displayDay(day, locale)}
            >
              {displayDay(day, locale, { weekday: 'short' })} <span data-today={day === today}>{dayOfMonth(day)}</span>
            </button>
          ))}
          <div className="sc-time-label sc-all-day-label">{vi ? 'Cả ngày' : 'All day'}</div>
          {days.map((day) => (
            <div
              className="sc-all-day"
              key={day}
              data-calendar-day={day}
              data-drop={drop?.day === day && drop.minutes == null}
              onClick={(event) => {
                if (event.target === event.currentTarget) onCreate(day)
              }}
            >
              {entries
                .filter((entry) => entry.allDay && showsOn(entry, day))
                .map((entry) => (
                  <EventTile key={entry.key} {...{ entry, day, grid }} />
                ))}
              <button
                type="button"
                className="sc-cell-create"
                onClick={() => onCreate(day)}
                aria-label={`${vi ? 'Tạo sự kiện cả ngày' : 'Create all-day event'} · ${displayDay(day, locale)}`}
              >
                <OverviewIcon name="plus" size={15} />
              </button>
            </div>
          ))}
        </div>
        <div className="sc-time-body">
          <div className="sc-hour-labels" aria-hidden="true">
            {hours.map((hour) => (
              <div key={hour}>{dateAtMinute(today, hour).slice(11)}</div>
            ))}
          </div>
          {days.map((day) => (
            <div className="sc-time-column" key={day} data-calendar-time={day} data-today={day === today}>
              {hours.map((hour) => (
                <button
                  className="sc-slot"
                  key={hour}
                  type="button"
                  onClick={(event) => createAt(event, day, hour)}
                  aria-label={`${vi ? 'Tạo sự kiện' : 'Create event'} · ${displayDay(day, locale)} ${dateAtMinute(day, hour).slice(11)}`}
                />
              ))}
              {drop?.day === day && drop.minutes != null && (
                <span className="sc-drop-line" style={{ top: `${(drop.minutes / DAY_MINUTES) * 100}%` }} />
              )}
              {timedSegments(entries, day).map((segment) => (
                <EventTile key={segment.entry.key} entry={segment.entry} {...{ day, grid, segment }} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default function CalendarGrid(grid: GridProps) {
  return grid.view === 'month' ? <MonthGrid {...grid} /> : <TimeGrid {...grid} />
}
