import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useRef } from 'react'
import { catalogApi, productName } from '../api/catalogApi'
import type { OwnProduct, OwnProductPage } from '../api/catalogApi'
import { ProductPhoto, ProductPrice } from '../components/ProductCard'
import ProductEditor from '../components/ProductEditor'
import { suppliersApi, tagName } from '../../suppliers/api/suppliersApi'
import type { SupplierFilters } from '../../suppliers/api/suppliersApi'
import { ApiError } from '../../../shared/api/client'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import ListCount from '../../../shared/components/tables/ListCount'
import { catalogError, catalogMessages, catalogUnit } from '../i18n/catalogMessages'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import '../../suppliers/styles/suppliers.css'
import '../styles/catalog.css'
import '../styles/seller-products.css'

export default function SellerProductsPage() {
  const { locale } = useLocale()
  const t = catalogMessages[locale]
  const visibilityLabels = { Public: t.published, Hidden: t.productHidden, Unpublished: t.productUnpublished }
  const visibilityOptions = Object.entries(visibilityLabels)
  const [params, setParams] = useSearchParams()
  const [result, setResult] = useState<OwnProductPage | null>(null)
  const [filters, setFilters] = useState<SupplierFilters | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [failure, setFailure] = useState<string>()
  const [actionError, setActionError] = useState<string>()
  const [notice, setNotice] = useState<'saved' | 'publicationSaved'>()
  const [attempt, setAttempt] = useState(0)
  const [editor, setEditor] = useState<{ item: OwnProduct | null } | null>(null)
  const [busy, setBusy] = useState('')
  const [selection, setSelection] = useState('')
  const searchDialog = useRef<HTMLDialogElement>(null)
  const [searchStatus, setSearchStatus] = useState('')
  const selected = state === 'ready' ? result?.items.find((item) => item.product.id === selection) : undefined
  const labels =
    locale === 'vi'
      ? {
          product: 'Sản phẩm',
          status: 'Trạng thái',
          refresh: 'Tải lại',
          select: 'Chọn sản phẩm',
          actions: 'Thao tác',
          search: 'Tìm',
          conditions: 'Điều kiện tìm sản phẩm',
          apply: 'Tìm',
          cancel: 'Hủy',
        }
      : {
          product: 'Product',
          status: 'Status',
          refresh: 'Reload',
          select: 'Select product',
          actions: 'Actions',
          search: 'Search',
          conditions: 'Product search conditions',
          apply: 'Search',
          cancel: 'Cancel',
        }
  const query = params.toString()
  const dateFormat = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const columnFilters = [
    { key: 'name', label: labels.product, type: 'search' },
    { key: 'category', label: t.category, type: 'category' },
    { key: 'minQuantity', label: t.minQuantity, type: 'number' },
    { key: 'referencePrice', label: t.reference, type: 'number' },
    { key: 'monthlyCapacity', label: t.capacity, type: 'number' },
    { key: 'updatedDate', label: locale === 'vi' ? 'Ngày cập nhật' : 'Last updated', type: 'date' },
    { key: 'status', label: labels.status, type: 'status' },
  ]
  function filterColumn(key: string, value: string) {
    setSelection('')
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.delete('page')
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  }
  useEffect(() => {
    const controller = new AbortController()
    setState('loading')
    void Promise.all([catalogApi.own(query, controller.signal), suppliersApi.filters(controller.signal)])
      .then(([products, metadata]) => {
        if (!controller.signal.aborted) {
          setResult(products)
          setFilters(metadata)
          setState('ready')
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setFailure(e instanceof ApiError ? e.code : undefined)
          setState('error')
        }
      })
    return () => controller.abort()
  }, [query, attempt])
  function reload() {
    setEditor(null)
    setAttempt((a) => a + 1)
  }
  async function publication(item: OwnProduct) {
    if (busy) return
    setBusy(item.product.id)
    setActionError(undefined)
    setNotice(undefined)
    try {
      await catalogApi.publish(item)
      setState('loading')
      setNotice('publicationSaved')
      setAttempt((a) => a + 1)
    } catch (e) {
      setActionError(e instanceof ApiError ? e.code : 'NETWORK_ERROR')
    } finally {
      setBusy('')
    }
  }
  const locked = result?.sellerStatus === 'Suspended'
  const hasFilters = columnFilters.some((column) => params.has(column.key))
  function changePage(page: number) {
    setSelection('')
    setParams((previous) => {
      const next = new URLSearchParams(previous)
      next.set('page', String(page))
      return next
    })
  }
  return (
    <section className="catalog-management">
      <nav className="catalog-management-nav">
        <Link to="/seller">← {t.workspace}</Link>
        <Link to="/seller/profile">
          {t.profileLink}
          <OverviewIcon name="arrow" size={14} />
        </Link>
        <Link to="/products">{t.back}</Link>
      </nav>
      <header className="catalog-management-heading ss-page-heading">
        <div>
          <h1>
            <OverviewIcon name="box" size={22} />
            {t.manage}
          </h1>
        </div>
      </header>
      {result && result.sellerStatus !== 'Published' && (
        <div className="catalog-storefront-notice" role="status">
          <OverviewIcon name="shield" size={22} />
          <div>
            <p>{locked ? t.storefrontSuspended : t.storefrontHidden}</p>
            {!locked && <Link to="/seller/profile">{t.profileLink} →</Link>}
          </div>
        </div>
      )}
      {state === 'error' && (
        <div className="directory-empty" role="alert">
          <p>{failure === 'SELLER_PROFILE_REQUIRED' ? t.profileRequired : catalogError(t, failure)}</p>
          <div className="catalog-actions">
            <button className="button" onClick={() => setAttempt((a) => a + 1)}>
              {t.retry}
            </button>
            {failure === 'SELLER_PROFILE_REQUIRED' && (
              <Link className="catalog-secondary" to="/seller/profile">
                {t.profileLink}
              </Link>
            )}
            {failure === 'FILTER_INVALID' && (
              <button className="catalog-secondary" onClick={() => setParams({})}>
                {t.clear}
              </button>
            )}
          </div>
        </div>
      )}
      {state !== 'error' && (
        <>
          <div className="seller-products-toolbar" role="group" aria-label={labels.actions}>
            <button
              type="button"
              disabled={state !== 'ready' || locked || !!busy}
              onClick={() => {
                setEditor({ item: null })
                setActionError(undefined)
              }}
            >
              <OverviewIcon name="plus" size={18} />
              {locale === 'vi' ? 'Mới' : 'New'}
            </button>
            <button
              type="button"
              disabled={!selected || locked || !!busy}
              onClick={() => {
                if (selected) setEditor({ item: selected })
              }}
            >
              <OverviewIcon name="edit" size={17} />
              {locale === 'vi' ? 'Sửa' : 'Edit'}
            </button>
            {selected?.status === 'Published' && result?.sellerStatus === 'Published' ? (
              <Link to={`/products/${selected.product.id}`}>
                <OverviewIcon name="eye" size={18} />
                {locale === 'vi' ? 'Xem' : 'View'}
              </Link>
            ) : (
              <button type="button" disabled>
                <OverviewIcon name="eye" size={18} />
                {locale === 'vi' ? 'Xem' : 'View'}
              </button>
            )}
            <button
              type="button"
              disabled={!selected || locked || !!busy}
              onClick={() => {
                if (selected) void publication(selected)
              }}
            >
              <OverviewIcon name={selected?.status === 'Published' ? 'eyeOff' : 'globe'} size={18} />
              {busy ? t.saving : selected?.status === 'Published' ? t.hide : t.publish}
            </button>
            <button
              type="button"
              aria-haspopup="dialog"
              disabled={!!busy}
              onClick={() => {
                const status = params.get('status')
                setSearchStatus(status === 'Published' ? 'Public' : status === 'Draft' ? 'Unpublished' : (status ?? ''))
                searchDialog.current?.showModal()
              }}
            >
              <OverviewIcon name="search" size={16} />
              {labels.search}
            </button>
            <ListCount total={state === 'loading' ? undefined : result?.totalCount} shown={result?.items.length} />
            <button
              type="button"
              disabled={state === 'loading' || !!busy}
              onClick={() => {
                setSelection('')
                setAttempt((a) => a + 1)
              }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1" />
              </svg>
              {labels.refresh}
            </button>
          </div>
          <div className="seller-products-table-wrap" role="region" aria-label={t.manage} tabIndex={0}>
            <table className="seller-products-table">
              <caption className="seller-products-sr-only">{t.manageIntro}</caption>
              <thead>
                <tr>
                  <th scope="col">
                    <span className="seller-products-sr-only">{labels.select}</span>
                  </th>
                  {columnFilters.map((column) => (
                    <th
                      scope="col"
                      key={column.key}
                      data-card={
                        ['category', 'monthlyCapacity', 'updatedDate'].includes(column.key) ? 'hide' : undefined
                      }
                    >
                      <span className="seller-products-column-heading">
                        {column.label}
                        {params.has(column.key) && <OverviewIcon name="filter" size={13} />}
                      </span>
                    </th>
                  ))}
                </tr>
                <tr className="seller-products-column-filters">
                  <td>
                    {hasFilters ? (
                      <button
                        type="button"
                        className="seller-products-clear-filters"
                        aria-label={t.clear}
                        onClick={() => {
                          setSelection('')
                          setParams({})
                        }}
                      >
                        <OverviewIcon name="close" size={15} />
                      </button>
                    ) : (
                      <span aria-hidden="true">*</span>
                    )}
                  </td>
                  {columnFilters.map((column) => (
                    <td key={column.key}>
                      <div className="seller-products-column-input">
                        {column.type === 'status' || column.type === 'category' ? (
                          <select
                            aria-label={`${labels.search}: ${column.label}`}
                            value={params.get(column.key) ?? ''}
                            onChange={(event) => filterColumn(column.key, event.target.value)}
                          >
                            <option value="">{t.all}</option>
                            {column.type === 'status'
                              ? visibilityOptions.map(([value, label]) => (
                                  <option key={value} value={value}>
                                    {label}
                                  </option>
                                ))
                              : filters?.categories.map((category) => (
                                  <option key={category.code} value={category.code}>
                                    {tagName(category, locale)}
                                  </option>
                                ))}
                          </select>
                        ) : column.type === 'date' ? (
                          <ProductDateFilter
                            key={params.get(column.key) ?? ''}
                            value={params.get(column.key) ?? ''}
                            label={`${labels.search}: ${column.label}`}
                            locale={locale}
                            onApply={(value) => filterColumn(column.key, value)}
                          />
                        ) : (
                          <input
                            type={column.type}
                            min={column.type === 'number' ? '0' : undefined}
                            step={column.type === 'number' ? 'any' : undefined}
                            maxLength={column.type === 'search' ? 200 : undefined}
                            aria-label={`${labels.search}: ${column.label}`}
                            value={params.get(column.key) ?? ''}
                            onChange={(event) => filterColumn(column.key, event.target.value)}
                          />
                        )}
                        {params.has(column.key) && (
                          <button
                            type="button"
                            aria-label={`${t.clear}: ${column.label}`}
                            onClick={() => filterColumn(column.key, '')}
                          >
                            <OverviewIcon name="close" size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  ))}
                </tr>
              </thead>
              <tbody>
                {state === 'ready' &&
                  result?.items.map((item) => (
                    <tr
                      key={item.product.id}
                      className={selected?.product.id === item.product.id ? 'is-selected' : undefined}
                      onClick={() => setSelection(item.product.id)}
                    >
                      <td>
                        <input
                          type="radio"
                          name="seller-product"
                          aria-label={`${labels.select}: ${productName(item.product, locale)}`}
                          checked={selected?.product.id === item.product.id}
                          onChange={() => setSelection(item.product.id)}
                        />
                      </td>
                      <td>
                        <div className="seller-products-product">
                          <ProductPhoto imageId={item.imageId} />
                          <h2>{productName(item.product, locale)}</h2>
                        </div>
                      </td>
                      <td>{tagName(item.product.category, locale)}</td>
                      <td>
                        {new Intl.NumberFormat(locale).format(item.product.minQuantity)}{' '}
                        <span className="seller-products-unit">{catalogUnit(t, item.product.unit)}</span>
                      </td>
                      <td>
                        <ProductPrice product={item.product} />
                      </td>
                      <td>
                        {item.product.monthlyCapacity === null ? (
                          <span className="seller-products-unit">{t.notDeclared}</span>
                        ) : (
                          <>
                            {new Intl.NumberFormat(locale).format(item.product.monthlyCapacity)}{' '}
                            <span className="seller-products-unit">{catalogUnit(t, item.product.unit)}</span>
                          </>
                        )}
                      </td>
                      <td>
                        <time dateTime={item.product.updatedAt}>
                          {dateFormat.format(new Date(item.product.updatedAt))}
                        </time>
                      </td>
                      <td>
                        <span className="seller-products-visibility" data-visibility={item.visibility}>
                          {visibilityLabels[item.visibility]}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div className="seller-products-pagination">
            <span>
              {result?.totalCount ?? 0} {locale === 'vi' ? 'sản phẩm' : 'products'} · {result?.page ?? 1} /{' '}
              {Math.max(1, result?.totalPages ?? 0)}
            </span>
            <button
              type="button"
              disabled={state !== 'ready' || !result || result.page <= 1}
              onClick={() => changePage((result?.page ?? 1) - 1)}
            >
              {locale === 'vi' ? 'Trước' : 'Previous'}
            </button>
            <button
              type="button"
              disabled={state !== 'ready' || !result || result.page >= result.totalPages}
              onClick={() => changePage((result?.page ?? 1) + 1)}
            >
              {locale === 'vi' ? 'Sau' : 'Next'}
            </button>
          </div>
          {notice && (
            <ToastNotice variant="success">
              <OverviewIcon name="check" size={18} />
              {t[notice]}
            </ToastNotice>
          )}
          {actionError && (
            <ToastNotice variant="error">
              {catalogError(t, actionError)}
              {actionError === 'PRODUCT_CHANGED' && (
                <button
                  className="text-link"
                  onClick={() => {
                    setActionError(undefined)
                    reload()
                  }}
                >
                  {t.loadLatest}
                </button>
              )}
              {actionError === 'STOREFRONT_NOT_PUBLISHED' && <Link to="/seller/profile">{t.profileLink} →</Link>}
            </ToastNotice>
          )}
          {state === 'loading' && (
            <div className="page-message" role="status">
              {t.loading}
            </div>
          )}
          {state === 'ready' && result && result.items.length === 0 && (
            <div className="directory-empty">
              <OverviewIcon name="sprout" size={45} />
              <h2>{hasFilters ? t.empty : t.ownEmpty}</h2>
              <p>{t.ownEmptyText}</p>
              {hasFilters ? (
                <button className="button" onClick={() => setParams({})}>
                  {t.clear}
                </button>
              ) : (
                <button className="button" disabled={locked} onClick={() => setEditor({ item: null })}>
                  {locale === 'vi' ? 'Mới' : 'New'}
                </button>
              )}
            </div>
          )}
        </>
      )}
      <dialog
        ref={searchDialog}
        className="seller-products-search-dialog"
        aria-labelledby="seller-products-search-title"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            setSelection('')
            setParams((previous) => {
              const next = new URLSearchParams(previous)
              next.delete('page')
              if (searchStatus) next.set('status', searchStatus)
              else next.delete('status')
              return next
            })
            searchDialog.current?.close()
          }}
        >
          <header>
            <OverviewIcon name="filter" size={20} />
            <h2 id="seller-products-search-title">{labels.conditions}</h2>
            <button
              type="button"
              className="catalog-icon-button"
              aria-label={t.close}
              onClick={() => searchDialog.current?.close()}
            >
              <OverviewIcon name="close" size={20} />
            </button>
          </header>
          <div className="seller-products-search-field" data-field-size="standard">
            <label htmlFor="seller-products-search-status">{labels.status}</label>
            <select
              id="seller-products-search-status"
              autoFocus
              value={searchStatus}
              onChange={(event) => setSearchStatus(event.target.value)}
            >
              <option value="">{t.all}</option>
              {visibilityOptions.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </div>
          <footer>
            <button type="submit" className="button">
              {labels.apply}
            </button>
            <button type="button" className="catalog-secondary" onClick={() => searchDialog.current?.close()}>
              {labels.cancel}
            </button>
          </footer>
        </form>
      </dialog>
      {editor && filters && (
        <ProductEditor
          key={editor.item?.product.id ?? 'new'}
          initial={editor.item}
          filters={filters}
          onClose={() => setEditor(null)}
          onReload={reload}
          onSave={() => {
            setState('loading')
            if (!editor.item) setParams({ status: 'Unpublished' })
            setEditor(null)
            setNotice('saved')
            setAttempt((a) => a + 1)
          }}
        />
      )}
    </section>
  )
}

function ProductDateFilter({
  value,
  label,
  locale,
  onApply,
}: {
  value: string
  label: string
  locale: 'vi' | 'en'
  onApply: (value: string) => void
}) {
  const [draft, setDraft] = useState(value ? value.split('-').reverse().join('/') : '')
  const picker = useRef<HTMLInputElement>(null)
  function apply(input: HTMLInputElement) {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(draft.trim())
    const iso = match ? `${match[3]}-${match[2]}-${match[1]}` : ''
    const date = new Date(`${iso}T00:00:00Z`)
    const valid =
      !draft.trim() ||
      (match && Number(match[3]) > 0 && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso)
    input.setCustomValidity(
      valid
        ? ''
        : locale === 'vi'
          ? 'Nhập ngày hợp lệ theo định dạng dd/mm/yyyy.'
          : 'Enter a valid date in dd/mm/yyyy format.',
    )
    if (valid) {
      if (iso !== value) onApply(iso)
    } else input.reportValidity()
  }
  return (
    <>
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        placeholder="dd/mm/yyyy"
        maxLength={10}
        value={draft}
        onChange={(event) => {
          event.target.setCustomValidity('')
          setDraft(event.target.value)
        }}
        onBlur={(event) => apply(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            apply(event.currentTarget)
          }
        }}
      />
      <input
        ref={picker}
        className="seller-products-date-picker"
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={value}
        onChange={(event) => {
          if (event.target.value) onApply(event.target.value)
        }}
      />
      <button type="button" aria-label={label} onClick={() => picker.current?.showPicker()}>
        <OverviewIcon name="calendar" size={15} />
      </button>
    </>
  )
}
