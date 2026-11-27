import { useState } from 'react'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { supplierMessages } from '../../../shared/i18n/supplierMessages'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { fold, tagName } from '../api/suppliersApi'
import type { SupplierFilters } from '../api/suppliersApi'
import CategoryGroupFilter from './CategoryGroupFilter'

export default function DirectoryFilters({
  filters,
  params,
  toggle,
  toggleMany,
  province,
  clear,
}: {
  filters: SupplierFilters | null
  params: URLSearchParams
  toggle: (key: string, value: string) => void
  toggleMany: (key: string, values: string[]) => void
  province: (value: string) => void
  clear: () => void
}) {
  const { locale } = useLocale()
  const t = supplierMessages[locale]
  const [search, setSearch] = useState('')
  // Older running API versions still provide leaves; group them without inventing an aggregate count.
  const groups =
    filters?.categoryGroups ??
    (filters
      ? [
          {
            code: 'agriculture-food',
            nameVi: 'Nông sản & Thực phẩm',
            nameEn: 'Agriculture & Food',
            categoryCodes: filters.categories.map((item) => item.code),
          },
        ]
      : [])
  const query = fold(search.trim())
  const visibleGroups = groups.filter(
    (group) =>
      fold(tagName(group, locale)).includes(query) ||
      filters?.categories.some(
        (item) => group.categoryCodes.includes(item.code) && fold(tagName(item, locale)).includes(query),
      ),
  )
  const option = (key: string, value: string, label: string, count: number) => (
    <label className="supplier-filter-option" key={value}>
      <input
        type="checkbox"
        name={key}
        value={value}
        checked={params.getAll(key).includes(value)}
        onChange={() => toggle(key, value)}
      />
      <span>{label}</span>
      <span className="filter-count">{count}</span>
    </label>
  )
  return (
    <div className="supplier-filter-panel">
      <div className="supplier-filter-heading">
        <h2>
          <OverviewIcon name="filter" size={18} />
          {t.filters}
        </h2>
        <button type="button" onClick={clear}>
          {t.clear}
        </button>
      </div>
      <div className="filter-category-search">
        <OverviewIcon name="search" size={15} />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label={t.categorySearch}
          placeholder={t.categorySearch}
        />
      </div>
      {!filters && <p className="filter-loading">{t.loading}</p>}
      <fieldset>
        <legend>{t.categories}</legend>
        {visibleGroups.map((group) => (
          <CategoryGroupFilter
            key={group.code}
            group={group}
            categories={filters?.categories.filter((item) => group.categoryCodes.includes(item.code)) ?? []}
            selected={params.getAll('category')}
            search={search}
            toggle={(code) => toggle('category', code)}
            toggleGroup={(codes) => toggleMany('category', codes)}
          />
        ))}
        {filters && visibleGroups.length === 0 && <p className="filter-loading">{t.noCategoryMatch}</p>}
      </fieldset>
      <fieldset>
        <legend>{t.markets}</legend>
        {filters?.markets.map((item) => option('market', item.code, tagName(item, locale), item.count))}
      </fieldset>
      <fieldset>
        <legend>{t.trust}</legend>
        {filters?.trustLevels.map((item) =>
          option('level', item.value, `L${item.value} · ${[t.L0, t.L1, t.L2, t.L3][Number(item.value)]}`, item.count),
        )}
      </fieldset>
      <fieldset>
        <legend>{t.types}</legend>
        {filters?.sellerTypes.map((item) =>
          option('type', item.value, t[item.value as 'Farmer' | 'Cooperative' | 'Company'], item.count),
        )}
      </fieldset>
      <label className="filter-province-label">
        {t.province}
        <select value={params.get('province') ?? ''} onChange={(event) => province(event.target.value)}>
          <option value="">{t.allProvinces}</option>
          {filters?.provinces.map((item) => (
            <option key={item.value} value={item.value}>
              {item.value} ({item.count})
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
