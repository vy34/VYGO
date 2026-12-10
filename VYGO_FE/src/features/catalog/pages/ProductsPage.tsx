import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import ProductCard from '../components/ProductCard'
import ProductDirectoryFilters from '../components/ProductDirectoryFilters'
import { catalogApi } from '../api/catalogApi'
import type { ProductPage } from '../api/catalogApi'
import { SupplierAvatar, TrustBadge } from '../../suppliers/components/SupplierCard'
import { suppliersApi, tagName } from '../../suppliers/api/suppliersApi'
import type { Supplier } from '../../suppliers/api/suppliersApi'
import { useSupplierFilters } from '../../suppliers/hooks/useSupplierFilters'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { ApiError } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { catalogError, catalogMessages } from '../i18n/catalogMessages'
import '../../suppliers/styles/suppliers.css'
import '../styles/catalog.css'
import '../styles/product-directory.css'

export default function ProductsPage() {
  const { locale } = useLocale()
  const t = catalogMessages[locale]
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState(params.get('q') ?? '')
  const [result, setResult] = useState<ProductPage | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [failure, setFailure] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  const { filters, error: filterError } = useSupplierFilters(attempt)
  const [filterOpen, setFilterOpen] = useState(false)
  const [showAllCategories, setShowAllCategories] = useState(false)
  const [sellerContext, setSellerContext] = useState<{ id: string; supplier: Supplier | null } | null>(null)
  const sellerId = params.get('sellerId') ?? ''
  const seller = sellerContext?.id === sellerId ? sellerContext.supplier : null
  const searchQuery = params.get('q') ?? ''
  const request = new URLSearchParams(params)
  request.delete('view')
  request.set('pageSize', '12')
  if (!request.has('sort')) request.set('sort', 'trust-desc')
  const requestQuery = request.toString()
  const view = params.get('view') === 'grid' ? 'grid' : 'list'
  const copy =
    locale === 'vi'
      ? {
          title: 'Tìm nông sản và thực phẩm Việt Nam',
          intro: 'Khám phá sản phẩm theo nhà cung cấp, địa phương, thị trường và cấp xác minh.',
          collection: 'Sản phẩm từ nhà cung cấp',
          all: 'Tất cả sản phẩm',
          categories: 'Khám phá theo nhóm',
          moreCategories: 'Xem tất cả nhóm',
          fewerCategories: 'Thu gọn',
          selected: 'Đang lọc',
          remove: 'Bỏ lọc',
          found: 'Tìm thấy',
        }
      : {
          title: 'Find agricultural and food products from Vietnam',
          intro: 'Explore products by supplier, location, target market and verification level.',
          collection: 'Products from this supplier',
          all: 'All products',
          categories: 'Browse by category',
          moreCategories: 'Show all categories',
          fewerCategories: 'Show fewer categories',
          selected: 'Filtered by',
          remove: 'Remove filter',
          found: 'Found',
        }
  useEffect(() => {
    setSearch(searchQuery)
  }, [searchQuery])
  useEffect(() => {
    if (!sellerId) return
    const controller = new AbortController()
    void suppliersApi
      .detail(sellerId, controller.signal)
      .then((supplier) => {
        if (!controller.signal.aborted) setSellerContext({ id: sellerId, supplier })
      })
      .catch(() => {
        if (!controller.signal.aborted) setSellerContext({ id: sellerId, supplier: null })
      })
    return () => controller.abort()
  }, [sellerId])
  useEffect(() => {
    const controller = new AbortController()
    setState('loading')
    void catalogApi
      .list(requestQuery, controller.signal)
      .then((products) => {
        if (!controller.signal.aborted) {
          setResult(products)
          setState('ready')
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setState('error')
          setFailure(error instanceof ApiError ? error.code : undefined)
        }
      })
    return () => controller.abort()
  }, [requestQuery, attempt])
  function change(key: string, value: string, reset = true) {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (value) next.set(key, value)
        else next.delete(key)
        if (reset) next.delete('page')
        return next
      },
      key === 'page' ? { state: { scrollToTop: true } } : undefined,
    )
  }
  function toggleCategory(value: string) {
    setParams((previous) => {
      const next = new URLSearchParams(previous)
      const selected = previous.getAll('category')
      next.delete('category')
      for (const code of selected.includes(value) ? selected.filter((code) => code !== value) : [...selected, value])
        next.append('category', code)
      next.delete('page')
      return next
    })
  }
  const selectedCategories = params.getAll('category')
  const selectedMarket = filters?.markets.find((item) => item.code === params.get('market'))
  const activeFilters = [
    { key: 'q', label: params.get('q') },
    ...selectedCategories.map((value) => {
      const category = filters?.categories.find((item) => item.code === value)
      return { key: 'category', value, label: category ? tagName(category, locale) : value }
    }),
    { key: 'market', label: selectedMarket ? tagName(selectedMarket, locale) : params.get('market') },
    { key: 'province', label: params.get('province') },
    { key: 'minimumLevel', label: params.get('minimumLevel') ? `L${params.get('minimumLevel')}+` : null },
  ].filter((item) => item.label)
  const hasFilters = activeFilters.length > 0
  const categories = seller?.categories ?? filters?.categories ?? []
  const quickCategoryCodes = ['coffee', 'tea', 'rice', 'fruit', 'seafood', 'dairy', 'ingredients']
  const quickCategories = seller
    ? categories
    : categories.filter(({ code }) => quickCategoryCodes.includes(code) || selectedCategories.includes(code))
  function clearFilters() {
    setParams((previous) => {
      const next = new URLSearchParams()
      for (const key of ['sellerId', 'view', 'sort']) {
        const value = previous.get(key)
        if (value) next.set(key, value)
      }
      return next
    })
  }
  function filterFields() {
    return (
      <ProductDirectoryFilters
        filters={filters}
        params={params}
        change={change}
        toggleCategory={toggleCategory}
        clear={clearFilters}
      />
    )
  }
  return (
    <div className="directory-page catalog-page catalog-discovery">
      <div className="overview-container directory-grid">
        <aside className="directory-sidebar">
          <header className="directory-introduction">
            <h1>{copy.title}</h1>
            <p>{copy.intro}</p>
          </header>
          {seller && (
            <div className="catalog-seller-context">
              <SupplierAvatar supplier={seller} />
              <div>
                <span>{copy.collection}</span>
                <Link to={`/suppliers/${seller.id}`} title={seller.displayName}>
                  {seller.displayName}
                </Link>
                <p>
                  <OverviewIcon name="pin" size={13} />
                  {seller.province}
                  <TrustBadge level={seller.trustLevel} />
                </p>
              </div>
            </div>
          )}
          {sellerId && (
            <Link className="catalog-all-sources" to="/products">
              {copy.all}
              <OverviewIcon name="arrow" size={14} />
            </Link>
          )}
          <div className="catalog-filters supplier-filter-panel" aria-label={t.filters}>
            {filterFields()}
            {filterError && (
              <div role="alert">
                <p>{catalogError(t)}</p>
                <button className="catalog-secondary" type="button" onClick={() => setAttempt((a) => a + 1)}>
                  {t.retry}
                </button>
              </div>
            )}
          </div>
          {user?.roles.includes('Seller') && (
            <div className="catalog-manage-link">
              <Link to="/seller/products">
                <OverviewIcon name="box" size={16} />
                {t.manage}
              </Link>
            </div>
          )}
        </aside>
        <section className="directory-results catalog-results" aria-label={t.nav}>
          <header className="directory-mobile-intro">
            <h1>{copy.title}</h1>
            <p>{copy.intro}</p>
            {seller && <Link to={`/suppliers/${seller.id}`}>{seller.displayName}</Link>}
          </header>
          <form
            className="directory-search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault()
              change('q', search.trim())
            }}
          >
            <OverviewIcon name="search" size={21} />
            <input
              aria-label={t.search}
              placeholder={t.search}
              type="search"
              maxLength={200}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button type="submit" aria-label={t.searchAction}>
              <OverviewIcon name="search" size={23} />
            </button>
          </form>
          <div className="directory-controls">
            <button
              type="button"
              className="mobile-filter-button catalog-mobile-filter"
              aria-haspopup="dialog"
              onClick={() => setFilterOpen(true)}
            >
              <OverviewIcon name="filter" size={16} />
              {t.filters}
            </button>
            <label className="directory-sort">
              <span>{t.sort}</span>
              <select value={params.get('sort') ?? 'trust-desc'} onChange={(e) => change('sort', e.target.value)}>
                <option value="newest">{t.newest}</option>
                <option value="name-asc">{t.nameAsc}</option>
                <option value="trust-desc">{t.trustDesc}</option>
              </select>
            </label>
            <div className="directory-view-switch" role="group" aria-label={t.nav}>
              {(['grid', 'list'] as const).map((mode) => (
                <button
                  type="button"
                  key={mode}
                  aria-label={t[mode]}
                  aria-pressed={view === mode}
                  onClick={() => change('view', mode, false)}
                >
                  <OverviewIcon name={mode} size={17} />
                </button>
              ))}
            </div>
          </div>
          <div className="directory-quick-filters catalog-category-tabs" role="group" aria-label={copy.categories}>
            {(showAllCategories ? categories : quickCategories).map((category) => (
              <button
                key={category.code}
                type="button"
                aria-pressed={selectedCategories.includes(category.code)}
                onClick={() => toggleCategory(category.code)}
              >
                {tagName(category, locale)}
              </button>
            ))}
            {quickCategories.length < categories.length && (
              <button
                type="button"
                aria-expanded={showAllCategories}
                onClick={() => setShowAllCategories((value) => !value)}
              >
                {showAllCategories ? copy.fewerCategories : copy.moreCategories}
              </button>
            )}
          </div>
          {hasFilters && (
            <div className="catalog-active-filters">
              <span>{copy.selected}</span>
              {activeFilters.map((filter) => (
                <button
                  type="button"
                  key={'value' in filter ? `${filter.key}:${filter.value}` : filter.key}
                  onClick={() => ('value' in filter ? toggleCategory(filter.value) : change(filter.key, ''))}
                  aria-label={`${copy.remove}: ${filter.label}`}
                >
                  <span>{filter.label}</span>
                  <OverviewIcon name="close" size={12} />
                </button>
              ))}
              <button type="button" className="catalog-clear-filters" onClick={clearFilters}>
                {t.clear}
              </button>
            </div>
          )}
          <div className="directory-result-summary" aria-live="polite">
            {state === 'loading' ? (
              t.loading
            ) : state === 'ready' && result ? (
              <>
                {copy.found} <strong>{new Intl.NumberFormat(locale).format(result.totalCount)}</strong> {t.found}
              </>
            ) : (
              ''
            )}
          </div>
          {state === 'loading' && (
            <div className={`catalog-grid ${view === 'list' ? 'catalog-list' : ''}`} aria-busy="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="catalog-skeleton" aria-hidden="true">
                  <span />
                  <i />
                  <i />
                </div>
              ))}
            </div>
          )}
          {state === 'error' && (
            <div className="directory-empty" role="alert">
              <OverviewIcon name="box" size={38} />
              <p>{catalogError(t, failure)}</p>
              <div className="catalog-actions">
                <button className="button" onClick={() => setAttempt((a) => a + 1)}>
                  {t.retry}
                </button>
                {hasFilters && (
                  <button className="catalog-secondary" onClick={clearFilters}>
                    {t.clear}
                  </button>
                )}
              </div>
            </div>
          )}
          {state === 'ready' &&
            result &&
            (result.items.length ? (
              <>
                <div className={`catalog-grid ${view === 'list' ? 'catalog-list' : ''}`}>
                  {result.items.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
                <CatalogPagination
                  page={result.page}
                  pages={result.totalPages}
                  onChange={(page) => change('page', String(page), false)}
                />
              </>
            ) : (
              <div className="directory-empty">
                <OverviewIcon name="sprout" size={42} />
                <h2>{t.empty}</h2>
                <p>{t.emptyText}</p>
                {hasFilters && (
                  <button className="button" onClick={clearFilters}>
                    {t.clear}
                  </button>
                )}
                {result.totalCount > 0 && (
                  <button className="catalog-secondary" onClick={() => change('page', '1', false)}>
                    {t.page} 1
                  </button>
                )}
              </div>
            ))}
        </section>
      </div>
      {filterOpen && <ProductFilterDialog onClose={() => setFilterOpen(false)}>{filterFields()}</ProductFilterDialog>}
    </div>
  )
}

function ProductFilterDialog({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const { locale } = useLocale()
  const t = catalogMessages[locale]
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog?.showModal()
    return () => {
      dialog?.close()
      document.body.style.overflow = overflow
      previous?.focus()
    }
  }, [])
  return createPortal(
    <dialog
      className="catalog-filter-dialog catalog-discovery-dialog"
      ref={ref}
      aria-label={t.filters}
      onCancel={onClose}
    >
      <button type="button" className="catalog-icon-button" aria-label={t.close} onClick={onClose}>
        <OverviewIcon name="close" size={20} />
      </button>
      <div>{children}</div>
      <button type="button" className="button" onClick={onClose}>
        {t.view}
      </button>
    </dialog>,
    document.body,
  )
}

export function CatalogPagination({
  page,
  pages,
  onChange,
}: {
  page: number
  pages: number
  onChange: (page: number) => void
}) {
  const { locale } = useLocale()
  const t = catalogMessages[locale]
  if (pages <= 1) return null
  return (
    <nav className="supplier-pagination" aria-label={t.page}>
      <button disabled={page <= 1} onClick={() => onChange(page - 1)}>
        {t.previous}
      </button>
      <span>
        {t.page} <strong>{page}</strong> {t.of} {pages}
      </span>
      <button disabled={page >= pages} onClick={() => onChange(page + 1)}>
        {t.next}
      </button>
    </nav>
  )
}
