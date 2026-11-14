import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../features/auth/AuthProvider'
import ProductCard from '../features/catalog/ProductCard'
import { catalogApi } from '../features/catalog/catalogApi'
import type { ProductPage } from '../features/catalog/catalogApi'
import { suppliersApi, tagName } from '../features/suppliers/suppliersApi'
import type { SupplierFilters } from '../features/suppliers/suppliersApi'
import OverviewIcon from '../shared/components/OverviewIcon'
import { ApiError } from '../shared/api/client'
import { useLocale } from '../shared/i18n/LocaleProvider'
import { catalogError, catalogMessages } from '../shared/i18n/catalogMessages'
import './suppliers.css'
import './catalog.css'

export default function ProductsPage() {
  const { locale } = useLocale(); const t = catalogMessages[locale]
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState(params.get('q') ?? '')
  const [filters, setFilters] = useState<SupplierFilters | null>(null)
  const [result, setResult] = useState<ProductPage | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [failure, setFailure] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  const [filterOpen, setFilterOpen] = useState(false)
  const query = params.toString(); const searchQuery = params.get('q') ?? ''
  const view = params.get('view') === 'list' ? 'list' : 'grid'
  useEffect(() => { setSearch(searchQuery) }, [searchQuery])
  useEffect(() => {
    const controller = new AbortController()
    setState('loading')
    const request = new URLSearchParams(query); request.delete('view'); request.set('pageSize', '12')
    void Promise.all([catalogApi.list(request.toString(), controller.signal), suppliersApi.filters(controller.signal)])
      .then(([products, metadata]) => { if (!controller.signal.aborted) { setResult(products); setFilters(metadata); setState('ready') } })
      .catch(error => { if (!controller.signal.aborted) { setState('error'); setFailure(error instanceof ApiError ? error.code : undefined) } })
    return () => controller.abort()
  }, [query, attempt])
  function change(key: string, value: string, reset = true) {
    setParams(previous => {
      const next = new URLSearchParams(previous)
      if (value) next.set(key, value); else next.delete(key)
      if (reset) next.delete('page')
      return next
    })
  }
  const hasFilters = ['q', 'category', 'market', 'minimumLevel', 'province', 'sellerId'].some(key => params.has(key))
  function filterFields() {
    return <>
      <div className="supplier-filter-heading"><h2><OverviewIcon name="filter" size={16} />{t.filters}</h2>{hasFilters && <button type="button" onClick={() => setParams({})}>{t.clear}</button>}</div>
      <label className="catalog-filter-field">{t.category}<select value={params.get('category') ?? ''} onChange={e => change('category', e.target.value)}><option value="">{t.allCategories}</option>{filters?.categories.map(category => <option key={category.code} value={category.code}>{tagName(category, locale)}</option>)}</select></label>
      <label className="catalog-filter-field">{t.market}<select value={params.get('market') ?? ''} onChange={e => change('market', e.target.value)}><option value="">{t.allMarkets}</option>{filters?.markets.map(market => <option key={market.code} value={market.code}>{tagName(market, locale)}</option>)}</select></label>
      <label className="catalog-filter-field">{t.province}<select value={params.get('province') ?? ''} onChange={e => change('province', e.target.value)}><option value="">{t.allProvinces}</option>{filters?.provinces.map(province => <option key={province.value}>{province.value}</option>)}</select></label>
      <label className="catalog-filter-field">{t.trust}<select value={params.get('minimumLevel') ?? ''} onChange={e => change('minimumLevel', e.target.value)}><option value="">{t.anyLevel}</option>{[1, 2, 3].map(level => <option key={level} value={level}>L{level}+</option>)}</select></label>
      <p className="catalog-filter-note"><OverviewIcon name="shield" size={18} />{t.declaration}</p>
    </>
  }
  return <div className="directory-page catalog-page">
    <div className="overview-container">
      <header className="catalog-heading"><div><p className="eyebrow">{t.eyebrow}</p><h1>{t.title}</h1><p>{t.intro}</p></div>
        {user?.roles.includes('Seller') && <Link className="button button-small" to="/seller/products"><OverviewIcon name="box" size={17} />{t.manage}</Link>}</header>
      <div className="catalog-layout"><aside className="catalog-filters supplier-filter-panel" aria-label={t.filters}>{filterFields()}</aside><section className="catalog-results" aria-label={t.nav}>
        <form className="directory-search" role="search" onSubmit={e => { e.preventDefault(); change('q', search.trim()) }}><OverviewIcon name="search" size={20} /><input aria-label={t.search} placeholder={t.search} type="search" maxLength={200} value={search} onChange={e => setSearch(e.target.value)} /><button type="submit" aria-label={t.searchAction}><OverviewIcon name="search" size={22} /></button></form>
        <div className="catalog-result-toolbar"><span aria-live="polite">{state === 'loading' ? t.loading : state === 'ready' && result ? <><strong>{new Intl.NumberFormat(locale).format(result.totalCount)}</strong> {t.found}</> : ''}</span><button type="button" className="catalog-secondary catalog-mobile-filter" aria-haspopup="dialog" onClick={() => setFilterOpen(true)}><OverviewIcon name="filter" size={16} />{t.filters}</button><div className="catalog-toolbar-actions"><label className="directory-sort"><span>{t.sort}</span><select value={params.get('sort') ?? 'newest'} onChange={e => change('sort', e.target.value)}><option value="newest">{t.newest}</option><option value="name-asc">{t.nameAsc}</option><option value="trust-desc">{t.trustDesc}</option></select></label><div className="directory-view-switch" role="group" aria-label={t.nav}>{(['grid', 'list'] as const).map(mode => <button type="button" key={mode} aria-label={t[mode]} aria-pressed={view === mode} onClick={() => change('view', mode, false)}><OverviewIcon name={mode} size={17} /></button>)}</div></div></div>
        {state === 'loading' && <div className="catalog-grid" aria-busy="true">{[0, 1, 2].map(i => <div key={i} className="catalog-skeleton" aria-hidden="true"><span /><i /><i /></div>)}</div>}
        {state === 'error' && <div className="directory-empty" role="alert"><OverviewIcon name="box" size={38} /><p>{catalogError(t, failure)}</p><div className="catalog-actions"><button className="button" onClick={() => setAttempt(a => a + 1)}>{t.retry}</button>{hasFilters && <button className="catalog-secondary" onClick={() => setParams({})}>{t.clear}</button>}</div></div>}
        {state === 'ready' && result && (result.items.length ? <><div className={`catalog-grid ${view === 'list' ? 'catalog-list' : ''}`}>{result.items.map(p => <ProductCard key={p.id} product={p} />)}</div><CatalogPagination page={result.page} pages={result.totalPages} onChange={page => change('page', String(page), false)} /></>
          : <div className="directory-empty"><OverviewIcon name="sprout" size={42} /><h2>{t.empty}</h2><p>{t.emptyText}</p>{hasFilters && <button className="button" onClick={() => setParams({})}>{t.clear}</button>}{(result.totalCount > 0) && <button className="catalog-secondary" onClick={() => change('page', '1', false)}>{t.page} 1</button>}</div>)}
      </section></div>
    </div>
    {filterOpen && <ProductFilterDialog onClose={() => setFilterOpen(false)}>{filterFields()}</ProductFilterDialog>}
  </div>
}

function ProductFilterDialog({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const { locale } = useLocale(); const t = catalogMessages[locale]
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current; const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; dialog?.showModal()
    return () => { dialog?.close(); document.body.style.overflow = overflow; previous?.focus() }
  }, [])
  return createPortal(<dialog className="catalog-filter-dialog" ref={ref} aria-label={t.filters} onCancel={onClose}><button type="button" className="catalog-icon-button" aria-label={t.close} onClick={onClose}><OverviewIcon name="close" size={20} /></button><div>{children}</div><button type="button" className="button" onClick={onClose}>{t.view}</button></dialog>, document.body)
}

export function CatalogPagination({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) {
  const { locale } = useLocale(); const t = catalogMessages[locale]
  if (pages <= 1) return null
  return <nav className="supplier-pagination" aria-label={t.page}><button disabled={page <= 1} onClick={() => onChange(page - 1)}>{t.previous}</button><span>{t.page} <strong>{page}</strong> {t.of} {pages}</span><button disabled={page >= pages} onClick={() => onChange(page + 1)}>{t.next}</button></nav>
}
