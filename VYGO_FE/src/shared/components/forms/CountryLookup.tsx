import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { countries, findCountry, normalizeCountrySearch } from '../../data/countries'
import type { Country } from '../../data/countries'
import { useLocale } from '../../i18n/LocaleProvider'
import OverviewIcon from '../icons/OverviewIcon'

type Props = {
  id: string
  value: string
  onChange: (code: string) => void
  placeholder: string
  noResults: string
  clearLabel: string
  invalid?: boolean
  describedBy?: string
}

export default function CountryLookup({
  id,
  value,
  onChange,
  placeholder,
  noResults,
  clearLabel,
  invalid,
  describedBy,
}: Props) {
  const { locale } = useLocale()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const selected = findCountry(value)
  const options = useMemo(() => {
    const search = normalizeCountrySearch(query)
    return countries
      .filter((country) =>
        [country.code, country.vi, country.en].some((name) => normalizeCountrySearch(name).includes(search)),
      )
      .sort((a, b) =>
        a.code === b.code ? 0 : a.code === 'VN' ? -1 : b.code === 'VN' ? 1 : a[locale].localeCompare(b[locale], locale),
      )
  }, [query, locale])

  useEffect(() => {
    const menu = list.current
    const option = menu?.children[active] as HTMLElement | undefined
    if (!menu || !option) return
    if (option.offsetTop < menu.scrollTop) menu.scrollTop = option.offsetTop
    else if (option.offsetTop + option.offsetHeight > menu.scrollTop + menu.clientHeight)
      menu.scrollTop = option.offsetTop + option.offsetHeight - menu.clientHeight
  }, [active, open, options])

  function choose(country: Country) {
    onChange(country.code)
    setOpen(false)
    setQuery('')
    input.current?.focus({ preventScroll: true })
  }
  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      setActive((current) =>
        !open ? 0 : Math.max(0, Math.min(options.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1))),
      )
    } else if (event.key === 'Enter' && open) {
      event.preventDefault()
      if (options[active]) choose(options[active])
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      setQuery('')
    }
  }

  return (
    <div
      className="buyer-country-lookup"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false)
          setQuery('')
        }
      }}
    >
      <div className="buyer-country-control">
        <input
          ref={input}
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          spellCheck={false}
          required
          value={open ? query : (selected?.[locale] ?? value)}
          placeholder={open && selected ? selected[locale] : placeholder}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={`${id}-options`}
          aria-haspopup="listbox"
          aria-activedescendant={open && options[active] ? `${id}-${options[active].code}` : undefined}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onFocus={() => {
            setOpen(true)
            setQuery('')
            setActive(0)
          }}
          onClick={() => {
            if (!open) {
              setOpen(true)
              setQuery('')
              setActive(0)
            }
          }}
          onChange={(event) => {
            setQuery(event.target.value)
            setOpen(true)
            setActive(0)
          }}
          onKeyDown={keyDown}
        />
        {value ? (
          <button
            type="button"
            className="buyer-country-clear"
            aria-label={clearLabel}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onChange('')
              setQuery('')
              setActive(0)
              input.current?.focus()
              setOpen(true)
            }}
          >
            <OverviewIcon name="close" size={15} />
          </button>
        ) : (
          <span className="buyer-country-chevron">
            <OverviewIcon name="chevron" size={15} />
          </span>
        )}
      </div>
      {open && (
        <div className="buyer-country-popup">
          <ul ref={list} id={`${id}-options`} role="listbox" aria-labelledby={`${id}-label`}>
            {options.map((country, index) => (
              <li
                id={`${id}-${country.code}`}
                key={country.code}
                role="option"
                aria-selected={selected?.code === country.code}
                className={active === index ? 'is-active' : ''}
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => setActive(index)}
                onClick={() => choose(country)}
              >
                <span>{country[locale]}</span>
                <span className="buyer-country-code">
                  {country.code}
                  {selected?.code === country.code && <OverviewIcon name="check" size={14} />}
                </span>
              </li>
            ))}
          </ul>
          {!options.length && <p role="status">{noResults}</p>}
        </div>
      )}
    </div>
  )
}
