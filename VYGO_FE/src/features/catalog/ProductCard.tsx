import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useLocale } from '../../shared/i18n/LocaleProvider'
import { catalogMessages, catalogUnit } from '../../shared/i18n/catalogMessages'
import OverviewIcon from '../../shared/components/OverviewIcon'
import { TrustBadge } from '../suppliers/SupplierCard'
import { tagName } from '../suppliers/suppliersApi'
import { catalogApi, productImageUrl, productName } from './catalogApi'
import type { Product } from './catalogApi'
import { productContentMessages, productExperienceApi } from './productContent'

function ProductCardRating({ productId }: { productId: string }) {
  const { locale } = useLocale(); const t = productContentMessages[locale]
  const [summary, setSummary] = useState<{ productId: string; average: number | null; count: number } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    void productExperienceApi.reviews(productId, 1, controller.signal).then(data => {
      if (!controller.signal.aborted) setSummary({ productId, average: data.average, count: data.totalCount })
    }).catch(() => {})
    return () => controller.abort()
  }, [productId])
  const current = summary?.productId === productId ? summary : null
  return <Link className="catalog-card-rating" to={`/products/${productId}#product-reviews`}>
    {current ? current.count > 0 && current.average !== null ? <>
      <span className="catalog-card-rating-star" aria-hidden="true">★</span>
      <strong>{current.average.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}<span> / 5</span></strong>
      <span>({new Intl.NumberFormat(locale).format(current.count)} {t.reviews.toLowerCase()})</span>
    </> : <><span aria-hidden="true">☆</span><span>{t.noReviews}</span></> : t.reviews}
  </Link>
}

export function ProductPhoto({ product, imageId }: { product?: Product; imageId?: string | null }) {
  const { locale } = useLocale()
  const t = catalogMessages[locale]
  const [loaded, setLoaded] = useState<{ id: string; url: string } | null>(null)
  const [failed, setFailed] = useState('')
  useEffect(() => {
    if (!imageId) return
    const controller = new AbortController()
    let url = ''
    void catalogApi.image(imageId, controller.signal).then(blob => {
      if (controller.signal.aborted) return
      url = URL.createObjectURL(blob); setLoaded({ id: imageId, url })
    }).catch(() => {})
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [imageId])
  const url = imageId ? loaded?.id === imageId ? loaded.url : '' : product?.hasImage ? productImageUrl(product) : ''
  return <div className="catalog-photo">{url && failed !== url ? <img src={url} alt={product ? productName(product, locale) : t.photo} loading="lazy" onError={() => setFailed(url)} />
    : <span className="catalog-photo-placeholder"><OverviewIcon name="sprout" size={48} /><span>{t.noImage}</span></span>}</div>
}

export function ProductPrice({ product, showLabel = true }: { product: Product; showLabel?: boolean }) {
  const { locale } = useLocale(); const t = catalogMessages[locale]
  return <div className="catalog-price">{showLabel && <small>{t.reference}</small>}<strong>{product.referencePrice === null ? t.contactPrice
    : <>{new Intl.NumberFormat(locale, { style: 'currency', currency: product.currency, maximumFractionDigits: 2 }).format(product.referencePrice)} <span>/ {catalogUnit(t, product.unit)}</span></>}</strong></div>
}

export default function ProductCard({ product, showSupplier = true, showSupplyDetails = false }: { product: Product; showSupplier?: boolean; showSupplyDetails?: boolean }) {
  const { locale } = useLocale(); const t = catalogMessages[locale]
  return <article className="catalog-card">
    <Link className="catalog-card-image-link" to={`/products/${product.id}`} aria-label={productName(product, locale)} tabIndex={-1}><ProductPhoto product={product} /></Link>
    <div className="catalog-card-body">{!showSupplyDetails && <span className="catalog-category">{tagName(product.category, locale)}</span>}
      <h2><Link to={`/products/${product.id}`}>{productName(product, locale)}</Link></h2>
      {showSupplier && <Link className="catalog-seller-link" to={`/suppliers/${product.seller.id}`}><OverviewIcon name="sprout" size={15} />{product.seller.displayName}</Link>}
      <p className="supplier-location"><OverviewIcon name="pin" size={14} />{product.seller.province}</p>
      {showSupplyDetails && <ProductCardRating key={product.id} productId={product.id} />}
      <ProductPrice product={product} showLabel={!showSupplyDetails} />
      {showSupplyDetails && (product.packaging?.trim() || product.monthlyCapacity != null) && <dl className="catalog-card-supply">
        {product.packaging?.trim() && <div><dt>{t.packaging}</dt><dd>{product.packaging}</dd></div>}
        {product.monthlyCapacity != null && <div title={t.capacityHint}><dt>{t.capacity}</dt><dd>{new Intl.NumberFormat(locale).format(product.monthlyCapacity)} {catalogUnit(t, product.unit)}</dd></div>}
      </dl>}
      <div className="catalog-card-bottom"><span>{t.minQuantity}: <strong>{new Intl.NumberFormat(locale).format(product.minQuantity)} {catalogUnit(t, product.unit)}</strong></span><TrustBadge level={product.seller.trustLevel} /></div>
      <Link className="catalog-card-view" to={`/products/${product.id}`}>{t.view}<OverviewIcon name="arrow" size={16} /></Link>
    </div>
  </article>
}
