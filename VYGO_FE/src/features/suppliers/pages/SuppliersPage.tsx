import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { supplierMessages } from '../i18n/supplierMessages'
import { useAuth } from '../../auth/providers/AuthProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import SupplierCard from '../components/SupplierCard'
import DirectoryFilters from '../components/DirectoryFilters'
import { useSupplierFilters } from '../hooks/useSupplierFilters'
import { suppliersApi, tagName } from '../api/suppliersApi'
import type { SupplierPage } from '../api/suppliersApi'
import '../styles/suppliers.css'
import { ApiError } from '../../../shared/api/client'

export default function SuppliersPage() {
  const { locale } = useLocale()
  const t = supplierMessages[locale]
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const queryString = params.toString()
  const query = params.get('q') ?? ''
  const view = params.get('view') === 'grid' ? 'grid' : 'list'
  const [search, setSearch] = useState(query)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<SupplierPage | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorCode, setErrorCode] = useState<string | null>(null)
  const { filters, error: filterError } = useSupplierFilters(attempt)
  const modal = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    setSearch(query)
  }, [query])
  const apiQuery = useMemo(() => {
    const next = new URLSearchParams(queryString)
    next.delete('view')
    next.set('pageSize', '6')
    return next.toString()
  }, [queryString])
  useEffect(() => {
    const controller = new AbortController()
    setStatus('loading')
    setErrorCode(null)
    void suppliersApi
      .list(apiQuery, controller.signal)
      .then((data) => {
        setResult(data)
        setStatus('ready')
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setStatus('error')
          setErrorCode(error instanceof ApiError ? error.code : null)
        }
      })
    return () => controller.abort()
  }, [apiQuery, attempt])
  function change(key: string, value: string, resetPage = true) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    if (resetPage) next.delete('page')
    setParams(next, key === 'page' ? { state: { scrollToTop: true } } : undefined)
  }
  function toggle(key: string, value: string) {
    toggleMany(key, [value])
  }
  function toggleMany(key: string, values: string[]) {
    setParams((current) => {
      const next = new URLSearchParams(current)
      const selected = new Set(next.getAll(key))
      const remove = values.every((value) => selected.has(value))
      for (const value of values) {
        if (remove) selected.delete(value)
        else selected.add(value)
      }
      next.delete(key)
      for (const value of selected) next.append(key, value)
      next.delete('page')
      return next
    })
  }
  function clear() {
    setSearch('')
    setParams(view === 'grid' ? { view: 'grid' } : {})
  }
  const hasFilters = [...params.keys()].some((key) => !['view', 'page', 'sort', 'pageSize'].includes(key))
  const activeCount = [...params.entries()].filter(([key]) =>
    ['category', 'market', 'level', 'type', 'province'].includes(key),
  ).length
  const filterProps = {
    filters,
    params,
    toggle,
    toggleMany,
    clear,
    province: (value: string) => change('province', value),
  }
  const sellerLink = user?.roles.includes('Seller') ? '/seller/profile' : '/register?role=Seller'
  const canJoinAsSeller = !user || user.roles.includes('Seller')
  const invalidFilter = errorCode === 'FILTER_INVALID' || errorCode === 'VALIDATION_FAILED'
  const pageEmpty = (result?.totalCount ?? 0) > 0

  return (
    <div className="directory-page">
      <div className="overview-container directory-grid">
        <aside className="directory-sidebar">
          <div className="directory-introduction">
            <h1>{t.title}</h1>
            <p>{t.intro}</p>
          </div>
          <DirectoryFilters {...filterProps} />
        </aside>
        <section className="directory-results" aria-labelledby="directory-heading">
          <div className="directory-mobile-intro">
            <h1 id="directory-heading">{t.title}</h1>
            <p>{t.intro}</p>
          </div>
          <form
            className="directory-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault()
              change('q', search.trim())
            }}
          >
            <OverviewIcon name="search" size={21} />
            <input
              type="search"
              aria-label={t.search}
              placeholder={t.search}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              maxLength={200}
            />
            <button type="submit" aria-label={t.searchAction}>
              <OverviewIcon name="search" size={23} />
            </button>
          </form>
          <div className="directory-controls">
            <button className="mobile-filter-button" type="button" onClick={() => modal.current?.showModal()}>
              <OverviewIcon name="filter" size={17} />
              {t.filters}
              {activeCount > 0 && <span>{activeCount}</span>}
            </button>
            <label className="directory-sort">
              <span>{t.sort}</span>
              <select
                value={params.get('sort') ?? 'trust-desc'}
                onChange={(event) => change('sort', event.target.value)}
              >
                <option value="trust-desc">{t.sortTrust}</option>
                <option value="name-asc">{t.sortName}</option>
                <option value="newest">{t.sortNewest}</option>
              </select>
            </label>
            <div className="directory-view-switch" role="group" aria-label={t.viewList}>
              <button
                type="button"
                aria-label={t.viewGrid}
                aria-pressed={view === 'grid'}
                onClick={() => change('view', 'grid', false)}
              >
                <OverviewIcon name="grid" size={17} />
              </button>
              <button
                type="button"
                aria-label={t.viewList}
                aria-pressed={view === 'list'}
                onClick={() => change('view', 'list', false)}
              >
                <OverviewIcon name="list" size={19} />
              </button>
            </div>
          </div>
          <div className="directory-quick-filters" role="group" aria-label={t.categories}>
            {filters?.categories.slice(0, 6).map((category) => (
              <button
                type="button"
                key={category.code}
                aria-pressed={params.getAll('category').includes(category.code)}
                onClick={() => toggle('category', category.code)}
              >
                {tagName(category, locale)}
                {params.getAll('category').includes(category.code) && <OverviewIcon name="close" size={12} />}
              </button>
            ))}
            {hasFilters && (
              <button type="button" className="clear-quick-filters" onClick={clear}>
                <OverviewIcon name="filter" size={13} />
                {t.clear}
              </button>
            )}
          </div>
          <div className="directory-result-summary" aria-live="polite">
            {status === 'loading' ? (
              t.loading
            ) : status === 'ready' && result ? (
              <>
                {t.found} <strong>{new Intl.NumberFormat(locale).format(result.totalCount)}</strong> {t.suppliers}
              </>
            ) : (
              ''
            )}
          </div>
          {(status === 'error' || filterError) && (
            <div className="directory-empty" role="alert">
              <OverviewIcon name="globe" size={35} />
              <h2>{t.errorTitle}</h2>
              <p>{invalidFilter ? t.FILTER_INVALID : t.errorText}</p>
              <button
                className="button"
                type="button"
                onClick={() => (invalidFilter ? clear() : setAttempt((value) => value + 1))}
              >
                {invalidFilter ? t.clear : t.retry}
              </button>
            </div>
          )}
          {status === 'loading' && !filterError && (
            <div className={`supplier-results ${view}-view`} aria-busy="true">
              {[0, 1, 2].map((index) => (
                <div className="supplier-skeleton" key={index} aria-hidden="true">
                  <span />
                  <div>
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
              ))}
            </div>
          )}
          {status === 'ready' &&
            !filterError &&
            result &&
            (result.items.length ? (
              <>
                <div className={`supplier-results ${view}-view`}>
                  {result.items.map((supplier) => (
                    <SupplierCard key={supplier.id} supplier={supplier} />
                  ))}
                </div>
                {result.totalPages > 1 && (
                  <nav className="supplier-pagination" aria-label={t.page}>
                    <button
                      type="button"
                      disabled={result.page <= 1}
                      onClick={() => change('page', String(result.page - 1), false)}
                    >
                      {t.previous}
                    </button>
                    <span>
                      {t.page} <strong>{result.page}</strong> {t.of} {result.totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={result.page >= result.totalPages}
                      onClick={() => change('page', String(result.page + 1), false)}
                    >
                      {t.next}
                    </button>
                  </nav>
                )}
              </>
            ) : (
              <div className="directory-empty">
                <OverviewIcon name="sprout" size={38} />
                <h2>{pageEmpty ? t.pageEmpty : hasFilters ? t.emptyTitle : t.startTitle}</h2>
                <p>{pageEmpty ? t.pageEmptyText : hasFilters ? t.emptyText : t.startText}</p>
                {pageEmpty ? (
                  <button type="button" className="button" onClick={() => change('page', '1', false)}>
                    {t.firstPage}
                  </button>
                ) : hasFilters ? (
                  <button type="button" className="button" onClick={clear}>
                    {t.clear}
                  </button>
                ) : (
                  canJoinAsSeller && (
                    <Link className="button" to={sellerLink}>
                      {user ? t.manageProfile : t.joinSeller}
                    </Link>
                  )
                )}
              </div>
            ))}
        </section>
      </div>
      <dialog className="supplier-filter-dialog" ref={modal} aria-labelledby="mobile-filter-title">
        <div className="filter-dialog-header">
          <h2 id="mobile-filter-title">{t.filters}</h2>
          <button type="button" aria-label={t.closeFilters} onClick={() => modal.current?.close()}>
            <OverviewIcon name="close" size={20} />
          </button>
        </div>
        <DirectoryFilters {...filterProps} />
        <div className="filter-dialog-footer">
          <button className="button" type="button" onClick={() => modal.current?.close()}>
            {t.apply}
            <OverviewIcon name="arrow" size={17} />
          </button>
        </div>
      </dialog>
    </div>
  )
}
