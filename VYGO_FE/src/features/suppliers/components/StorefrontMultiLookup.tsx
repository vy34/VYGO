import { useState } from 'react'
import CodeLookup from '../../../shared/components/forms/CodeLookup'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'

export type StorefrontLookupChoice = readonly [code: string, vi: string, en: string]
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .trim()
    .toLowerCase()

export default function StorefrontMultiLookup({
  id,
  value,
  vi,
  onChange,
  choices,
  label,
  placeholder,
  maxLength,
}: {
  id: string
  value: string
  vi: boolean
  onChange: (value: string) => void
  choices: readonly StorefrontLookupChoice[]
  label: string
  placeholder: string
  maxLength: number
}) {
  const [query, setQuery] = useState('')
  const match = (text: string) =>
    choices.find((choice) =>
      choice.some((name) => fold(name) === fold(text) || fold(name).replace(/^tieng /, '') === fold(text)),
    )
  const parts = match(value) ? [value] : value.split(value.includes(';') ? /;/ : /[,|\n]+/)
  const selected = [
    ...new Set(
      parts
        .map((text) => text.trim())
        .filter(Boolean)
        .map((text) => match(text)?.[1] ?? text),
    ),
  ]
  const available = choices.filter(
    ([, name]) => !selected.includes(name) && [...selected, name].join('; ').length <= maxLength,
  )
  return (
    <div className="sp-multi-lookup">
      <CodeLookup
        id={id}
        name={id}
        value={query}
        required={false}
        labelOnly
        leadingContent={
          <div className="sp-multi-selected">
            {selected.map((name) => {
              const display = match(name)?.[vi ? 1 : 2] ?? name
              return (
                <span key={name}>
                  {display}
                  <button
                    type="button"
                    aria-label={vi ? `Bỏ ${display}` : `Remove ${display}`}
                    onClick={() => onChange(selected.filter((item) => item !== name).join('; '))}
                  >
                    <OverviewIcon name="close" size={13} />
                  </button>
                </span>
              )
            })}
          </div>
        }
        choices={available.map(([code, nameVi, nameEn]) => ({
          value: code,
          code: `${code} ${nameVi} ${nameEn}`,
          label: vi ? nameVi : nameEn,
        }))}
        label={label}
        placeholder={selected.length ? '' : placeholder}
        emptyLabel=""
        lookupLabel={vi ? `Tìm ${label.toLocaleLowerCase('vi')}` : `Find ${label.toLowerCase()}`}
        noResults={vi ? 'Không có kết quả phù hợp.' : 'No matching results.'}
        onChange={(next) => {
          const option = available.find(([code]) => code === next)
          if (option) {
            onChange([...selected, option[1]].join('; '))
            setQuery('')
          } else setQuery(next)
        }}
      />
    </div>
  )
}
