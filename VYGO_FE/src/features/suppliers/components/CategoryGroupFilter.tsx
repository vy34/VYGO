import { useEffect, useId, useRef, useState } from 'react'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { supplierMessages } from '../../../shared/i18n/supplierMessages'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { fold, tagName } from '../api/suppliersApi'
import type { CategoryGroupOption, FilterOption } from '../api/suppliersApi'

export default function CategoryGroupFilter({
  group,
  categories,
  selected,
  search,
  toggle,
  toggleGroup,
}: {
  group: CategoryGroupOption
  categories: FilterOption[]
  selected: string[]
  search: string
  toggle: (code: string) => void
  toggleGroup: (codes: string[]) => void
}) {
  const { locale } = useLocale()
  const t = supplierMessages[locale]
  const id = useId()
  const checkbox = useRef<HTMLInputElement>(null)
  const [collapsed, setCollapsed] = useState(false)
  const all = categories.length > 0 && categories.every((item) => selected.includes(item.code))
  const mixed = !all && categories.some((item) => selected.includes(item.code))
  const query = fold(search.trim())
  const groupMatches = fold(tagName(group, locale)).includes(query)
  const visible = groupMatches ? categories : categories.filter((item) => fold(tagName(item, locale)).includes(query))
  const expanded = Boolean(query) || !collapsed
  useEffect(() => {
    if (checkbox.current) checkbox.current.indeterminate = mixed
  }, [mixed])
  if (!visible.length) return null

  return (
    <div className="category-filter-group">
      <div className="category-group-heading">
        <label className="supplier-filter-option category-group-option">
          <input
            ref={checkbox}
            type="checkbox"
            name="category-group"
            value={group.code}
            checked={all}
            aria-checked={mixed ? 'mixed' : all}
            onChange={() => toggleGroup(categories.map((item) => item.code))}
          />
          <span>
            {tagName(group, locale)}
            {group.count !== undefined && (
              <span className="category-group-count"> ({new Intl.NumberFormat(locale).format(group.count)})</span>
            )}
          </span>
        </label>
        <button
          type="button"
          className="category-group-toggle"
          aria-expanded={expanded}
          aria-controls={id}
          aria-label={`${expanded ? t.collapseCategory : t.expandCategory}: ${tagName(group, locale)}`}
          disabled={Boolean(query)}
          onClick={() => setCollapsed((value) => !value)}
        >
          <OverviewIcon name="chevron" size={15} />
        </button>
      </div>
      <ul className="category-group-children" id={id} hidden={!expanded}>
        {visible.map((item) => (
          <li key={item.code}>
            <label className="supplier-filter-option">
              <input
                type="checkbox"
                name="category"
                value={item.code}
                checked={selected.includes(item.code)}
                onChange={() => toggle(item.code)}
              />
              <span>{tagName(item, locale)}</span>
              <span className="filter-count">{new Intl.NumberFormat(locale).format(item.count)}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  )
}
