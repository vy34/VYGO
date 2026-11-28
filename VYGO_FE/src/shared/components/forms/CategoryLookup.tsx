import { useLocale } from '../../i18n/LocaleProvider'
import { onboardingMessages } from '../../i18n/onboardingMessages'
import CodeLookup from './CodeLookup'

export default function CategoryLookup({
  id,
  value,
  onChange,
  invalid,
  describedBy,
}: {
  id: string
  value: string
  onChange: (code: string) => void
  invalid?: boolean
  describedBy?: string
}) {
  const { locale } = useLocale()
  const copy = onboardingMessages[locale]
  return (
    <CodeLookup
      id={id}
      name="category"
      value={value}
      onChange={onChange}
      invalid={invalid}
      describedBy={describedBy}
      choices={copy.choices.category.filter(([code]) => code).map(([code, label]) => ({ value: code, code, label }))}
      labelOnly
      label={copy.category}
      placeholder={copy.choices.category[0][1]}
      emptyLabel={copy.choices.category[0][1]}
      lookupLabel={copy.categoryLookup}
      noResults={copy.categoryNoResults}
    />
  )
}
