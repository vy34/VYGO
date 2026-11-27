import { useId, useState } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { catalogMessages } from '../../../shared/i18n/catalogMessages'
import { supplierMessages } from '../../../shared/i18n/supplierMessages'
import { fold, tagName } from '../../suppliers/api/suppliersApi'
import type { SupplierFilters } from '../../suppliers/api/suppliersApi'

export default function ProductDirectoryFilters({
  filters,
  params,
  change,
  toggleCategory,
  clear,
}: {
  filters: SupplierFilters | null
  params: URLSearchParams
  change: (key: string, value: string) => void
  toggleCategory: (value: string) => void
  clear: () => void
}) {
  const { locale } = useLocale()
  const t = catalogMessages[locale]
  const directory = supplierMessages[locale]
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState(true)
  const groupId = useId()
  const query = fold(search.trim())
  const categories = filters?.categories.filter((category) => fold(tagName(category, locale)).includes(query)) ?? []
  const toggle = (key: string, value: string) => change(key, params.get(key) === value ? '' : value)
  return (
    <>
      <div className="supplier-filter-heading">
        <h2>
          <OverviewIcon name="filter" size={18} />
          {directory.filters}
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
          aria-label={directory.categorySearch}
          placeholder={directory.categorySearch}
        />
      </div>
      <fieldset>
        <legend>{directory.categories}</legend>
        <button
          type="button"
          className="product-category-disclosure"
          aria-expanded={expanded || !!query}
          aria-controls={groupId}
          disabled={Boolean(query)}
          onClick={() => setExpanded((value) => !value)}
        >
          <span>{locale === 'vi' ? 'Nông sản & Thực phẩm' : 'Agriculture & Food'}</span>
          <OverviewIcon name="chevron" size={15} />
        </button>
        <ul className="category-group-children" id={groupId} hidden={!expanded && !query}>
          {categories.map((category) => (
            <li key={category.code}>
              <label className="supplier-filter-option">
                <input
                  type="checkbox"
                  name="category"
                  value={category.code}
                  checked={params.getAll('category').includes(category.code)}
                  onChange={() => toggleCategory(category.code)}
                />
                <span>{tagName(category, locale)}</span>
              </label>
            </li>
          ))}
        </ul>
        {filters && !categories.length && <p className="filter-loading">{directory.noCategoryMatch}</p>}
        {!filters && <p className="filter-loading">{t.loading}</p>}
      </fieldset>
      <fieldset>
        <legend>{t.market}</legend>
        {filters?.markets.map((market) => (
          <label className="supplier-filter-option" key={market.code}>
            <input
              type="checkbox"
              name="market"
              value={market.code}
              checked={params.get('market') === market.code}
              onChange={() => toggle('market', market.code)}
            />
            <span>{tagName(market, locale)}</span>
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>{t.trust}</legend>
        {[1, 2, 3].map((level) => (
          <label className="supplier-filter-option" key={level}>
            <input
              type="checkbox"
              name="minimumLevel"
              value={level}
              checked={params.get('minimumLevel') === String(level)}
              onChange={() => toggle('minimumLevel', String(level))}
            />
            <span>{locale === 'vi' ? `L${level} trở lên` : `L${level} and above`}</span>
          </label>
        ))}
      </fieldset>
      <label className="filter-province-label">
        {t.province}
        <select value={params.get('province') ?? ''} onChange={(event) => change('province', event.target.value)}>
          <option value="">{t.allProvinces}</option>
          {filters?.provinces.map((province) => (
            <option key={province.value} value={province.value}>
              {province.value}
            </option>
          ))}
        </select>
      </label>
    </>
  )
}
