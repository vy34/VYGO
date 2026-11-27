import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'
import OverviewIcon from '../icons/OverviewIcon'
import './code-lookup.css'

const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/·/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export default function CodeLookup({
  id,
  name,
  value,
  onChange,
  onSearchChange,
  choices,
  label,
  placeholder,
  emptyLabel,
  lookupLabel,
  noResults,
  invalid,
  describedBy,
  showLabelInInput = false,
  labelOnly = false,
  description,
  required = true,
  leadingContent,
  floatingPopup = false,
  minLength,
  maxLength = 100,
}: {
  id: string
  name: string
  value: string
  onChange: (value: string) => void
  choices: { value: string; code: string; label: string }[]
  onSearchChange?: (query: string) => void
  label: string
  placeholder: string
  emptyLabel: string
  lookupLabel: string
  noResults: string
  invalid?: boolean
  describedBy?: string
  showLabelInInput?: boolean
  labelOnly?: boolean
  description?: string
  required?: boolean
  leadingContent?: ReactNode
  floatingPopup?: boolean
  minLength?: number
  maxLength?: number
}) {
  const selected = choices.find((option) => option.value === value)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const [popupStyle, setPopupStyle] = useState<CSSProperties>({})
  const [menuHeight, setMenuHeight] = useState(264)
  const options = choices.filter((option) =>
    [option.code, option.value, option.label, `${option.code} ${option.label}`].some((text) =>
      fold(text).includes(fold(query)),
    ),
  )

  useLayoutEffect(() => {
    if (!open || !floatingPopup) return
    const element = popup.current
    const position = () => {
      const bounds = input.current?.closest('.buyer-code-lookup')?.getBoundingClientRect()
      if (!bounds) return
      const below = window.innerHeight - bounds.bottom - 12
      const above = bounds.top - 12
      const upwards = below < 274 && above > below
      const height = Math.max(40, Math.min(264, (upwards ? above : below) - 12))
      setMenuHeight(height)
      setPopupStyle({
        position: 'fixed',
        margin: 0,
        padding: 0,
        left: Math.max(8, bounds.left),
        width: Math.min(bounds.width, window.innerWidth - 16),
        top: upwards ? 'auto' : bounds.bottom + 5,
        bottom: upwards ? window.innerHeight - bounds.top + 5 : 'auto',
        right: 'auto',
      })
    }
    position()
    element?.showPopover()
    window.addEventListener('resize', position)
    document.addEventListener('scroll', position, true)
    return () => {
      element?.hidePopover()
      window.removeEventListener('resize', position)
      document.removeEventListener('scroll', position, true)
    }
  }, [open, floatingPopup])

  useEffect(() => {
    const menu = list.current
    const option = menu?.children[active] as HTMLElement | undefined
    if (!menu || !option) return
    if (option.offsetTop < menu.scrollTop) menu.scrollTop = option.offsetTop
    else if (option.offsetTop + option.offsetHeight > menu.scrollTop + menu.clientHeight)
      menu.scrollTop = option.offsetTop + option.offsetHeight - menu.clientHeight
  }, [active, open])

  function choose(code: string) {
    onChange(code)
    input.current?.focus({ preventScroll: true })
    setOpen(false)
    setQuery('')
  }

  function show(search = '') {
    onSearchChange?.(search)
    setOpen(true)
    setQuery(search)
    setActive(
      search
        ? 0
        : Math.max(
            0,
            choices.findIndex((option) => option.value === value),
          ),
    )
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) show(selected ? '' : value)
      else
        setActive((current) =>
          Math.max(0, Math.min(options.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1))),
        )
    } else if (event.key === 'Enter' && open) {
      event.preventDefault()
      if (options[active]) choose(options[active].value)
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
    }
  }

  return (
    <div
      className={`buyer-code-lookup${labelOnly ? ' is-label-only' : ''}${description !== undefined ? ' has-description' : ''}${invalid ? ' is-invalid' : ''}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <div className="buyer-code-control">
        {leadingContent}
        <input
          ref={input}
          id={id}
          name={name}
          type="text"
          role="combobox"
          autoComplete="off"
          spellCheck={false}
          required={required}
          minLength={minLength}
          maxLength={maxLength}
          value={
            selected
              ? labelOnly
                ? selected.label
                : showLabelInInput
                  ? `${selected.code} · ${selected.label}`
                  : selected.code
              : value
          }
          placeholder={placeholder}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={`${id}-options`}
          aria-activedescendant={open && options[active] ? `${id}-${options[active].value}` : undefined}
          aria-invalid={invalid}
          aria-describedby={labelOnly ? describedBy : `${id}-name${describedBy ? ` ${describedBy}` : ''}`}
          onFocus={() => {
            if (!open) show(selected ? '' : value)
          }}
          onClick={() => {
            if (!open) show(selected ? '' : value)
          }}
          onKeyDown={keyDown}
          onChange={(event) => {
            const text = event.target.value
            onSearchChange?.(text)
            const normalized = text.trim().toLowerCase()
            const exact = choices.find(
              (option) =>
                option.code.toLowerCase() === normalized ||
                option.value.toLowerCase() === normalized ||
                (showLabelInInput && fold(`${option.code} ${option.label}`) === fold(text)) ||
                (labelOnly && fold(option.label) === fold(text)),
            )
            onChange(exact?.value ?? text)
            setQuery(text)
            setActive(0)
            setOpen(true)
          }}
        />
        <button
          type="button"
          aria-label={lookupLabel}
          title={lookupLabel}
          aria-expanded={open}
          aria-controls={`${id}-options`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            input.current?.focus({ preventScroll: true })
            if (open) setOpen(false)
            else show()
          }}
        >
          <OverviewIcon name="search" size={17} />
        </button>
      </div>
      {!labelOnly && (
        <span id={`${id}-name`} className={`buyer-code-name${selected ? '' : ' is-empty'}`} aria-live="polite">
          {description ?? selected?.label ?? emptyLabel}
        </span>
      )}
      {open && (
        <div
          ref={popup}
          className="buyer-code-popup"
          popover={floatingPopup ? 'manual' : undefined}
          style={floatingPopup ? popupStyle : undefined}
        >
          <ul
            ref={list}
            id={`${id}-options`}
            role="listbox"
            aria-label={label}
            style={floatingPopup ? { maxHeight: menuHeight } : undefined}
          >
            {options.map((option, index) => (
              <li
                id={`${id}-${option.value}`}
                key={option.value}
                role="option"
                aria-selected={value === option.value}
                className={active === index ? 'is-active' : ''}
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => setActive(index)}
                onClick={(event) => {
                  // A lookup can be wrapped in a label. Stop its default click from
                  // clicking the input again and reopening the selected lookup.
                  event.preventDefault()
                  event.stopPropagation()
                  choose(option.value)
                }}
              >
                {!labelOnly && <span className="buyer-code-option-code">{option.code}</span>}
                <span>{option.label}</span>
                {value === option.value && <OverviewIcon name="check" size={15} />}
              </li>
            ))}
          </ul>
          {!options.length && <p role="status">{noResults}</p>}
        </div>
      )}
    </div>
  )
}
