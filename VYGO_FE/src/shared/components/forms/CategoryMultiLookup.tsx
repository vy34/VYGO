import { useState } from 'react'
import { useLocale } from '../../i18n/LocaleProvider'
import { onboardingMessages } from '../../i18n/onboardingMessages'
import CodeLookup from './CodeLookup'
import OverviewIcon from '../icons/OverviewIcon'

export default function CategoryMultiLookup({
  id,
  values,
  onChange,
  invalid,
  describedBy,
}: {
  id: string
  values: string[]
  onChange: (codes: string[]) => void
  invalid?: boolean
  describedBy?: string
}) {
  const { locale } = useLocale()
  const copy = onboardingMessages[locale]
  const [query, setQuery] = useState('')
  const choices = copy.choices.category.filter(([code]) => code)
  return (
    <div className="buyer-category-multi">
      <CodeLookup
        id={id}
        name="category-search"
        value={query}
        invalid={invalid}
        describedBy={`${id}-hint${describedBy ? ` ${describedBy}` : ''}`}
        required={false}
        onChange={(value) => {
          if (choices.some(([code]) => code === value)) {
            if (!values.includes(value)) onChange([...values, value])
            setQuery('')
          } else setQuery(value)
        }}
        choices={choices
          .filter(([code]) => !values.includes(code))
          .map(([code, label]) => ({ value: code, code, label }))}
        labelOnly
        label={copy.category}
        placeholder={copy.choices.category[0][1]}
        emptyLabel={copy.choices.category[0][1]}
        lookupLabel={copy.categoryLookup}
        noResults={copy.categoryNoResults}
      />
      {values.length > 0 && (
        <ul className="buyer-category-tags" aria-label={locale === 'vi' ? 'Ngành hàng đã chọn' : 'Selected categories'}>
          {values.map((code) => {
            const label = choices.find(([value]) => value === code)?.[1] ?? code
            return (
              <li key={code}>
                <span>{label}</span>
                <button
                  type="button"
                  aria-label={`${locale === 'vi' ? 'Bỏ chọn' : 'Remove'} ${label}`}
                  onClick={() => onChange(values.filter((value) => value !== code))}
                >
                  <OverviewIcon name="close" size={14} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <p id={`${id}-hint`} className="buyer-category-hint">
        {locale === 'vi' ? 'Có thể chọn nhiều ngành hàng.' : 'You can select multiple categories.'}
      </p>
    </div>
  )
}
