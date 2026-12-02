import { useEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { catalogMessages, catalogUnit } from '../i18n/catalogMessages'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { TrustBadge } from '../../suppliers/components/SupplierCard'
import { tagName } from '../../suppliers/api/suppliersApi'
import { catalogApi, productImageUrl, productName, productPackaging } from '../api/catalogApi'
import type { Product } from '../api/catalogApi'
import { productContentMessages, productExperienceApi } from '../model/productContent'
import { marketProductReference } from '../model/marketProductReferences'

function ProductCardRating({ productId, hideEmpty = false }: { productId: string; hideEmpty?: boolean }) {
  const { locale } = useLocale()
  const t = productContentMessages[locale]
  const [summary, setSummary] = useState<{ productId: string; average: number | null; count: number } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    void productExperienceApi
      .reviews(productId, 1, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setSummary({ productId, average: data.average, count: data.totalCount })
      })
      .catch(() => {})
    return () => controller.abort()
  }, [productId])
  const current = summary?.productId === productId ? summary : null
  if (hideEmpty && (!current || current.count === 0 || current.average === null)) return null
  return (
    <Link className="catalog-card-rating" to={`/products/${productId}#product-reviews`}>
      {current ? (
        current.count > 0 && current.average !== null ? (
          <>
            <span className="catalog-card-rating-star" aria-hidden="true">
              ★
            </span>
            <strong>
              {current.average.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
              <span> / 5</span>
            </strong>
            <span>
              ({new Intl.NumberFormat(locale).format(current.count)} {t.reviews.toLowerCase()})
            </span>
          </>
        ) : (
          <>
            <span aria-hidden="true">☆</span>
            <span>{t.noReviews}</span>
          </>
        )
      ) : (
        t.reviews
      )}
    </Link>
  )
}

export function ProductPhoto({
  product,
  imageId,
  framed = false,
}: {
  product?: Product
  imageId?: string | null
  framed?: boolean
}) {
  const { locale } = useLocale()
  const t = catalogMessages[locale]
  const [loaded, setLoaded] = useState<{ id: string; url: string } | null>(null)
  const [failed, setFailed] = useState('')
  const [surface, setSurface] = useState<{ url: string; color: string; scale: number } | null>(null)
  useEffect(() => {
    if (!imageId) return
    const controller = new AbortController()
    let url = ''
    void catalogApi
      .image(imageId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return
        url = URL.createObjectURL(blob)
        setLoaded({ id: imageId, url })
      })
      .catch(() => {})
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [imageId])
  const reference = product ? marketProductReference(product) : null
  const url = imageId
    ? loaded?.id === imageId
      ? loaded.url
      : ''
    : product?.hasImage
      ? productImageUrl(product)
      : (reference?.image ?? '')
  const stagedSurface = framed && surface?.url === url ? surface.color : undefined
  function prepareFrame(photo: HTMLImageElement) {
    if (!framed) return
    // Flat studio backgrounds can extend into the frame without cropping packaging.
    // The original image is unchanged.
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 64
      canvas.height = 64
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) return
      context.drawImage(photo, 0, 0, 64, 64)
      const corners = [
        [1, 1],
        [62, 1],
        [1, 62],
        [62, 62],
      ].map(([x, y]) => context.getImageData(x, y, 1, 1).data)
      const rgb = [0, 1, 2].map((channel) =>
        Math.round(corners.reduce((sum, pixel) => sum + pixel[channel], 0) / corners.length),
      )
      if (
        corners.every(
          (pixel) => pixel[3] === 255 && rgb.every((value, channel) => Math.abs(pixel[channel] - value) <= 18),
        )
      ) {
        let scale = 1
        if (rgb.every((channel) => channel > 240)) {
          const pixels = context.getImageData(0, 0, 64, 64).data
          let left = 64,
            top = 64,
            right = 0,
            bottom = 0
          for (let y = 0; y < 64; y++)
            for (let x = 0; x < 64; x++) {
              const offset = (y * 64 + x) * 4
              if (rgb.some((channel, index) => Math.abs(pixels[offset + index] - channel) > 35)) {
                left = Math.min(left, x)
                right = Math.max(right, x)
                top = Math.min(top, y)
                bottom = Math.max(bottom, y)
              }
            }
          // Enlarge only products surrounded by ample white space on every side.
          if (left > 10 && top > 10 && right < 53 && bottom < 53 && right > left && bottom > top) {
            scale = Math.min(1.6, 52 / Math.max(right - left + 1, bottom - top + 1))
          }
        }
        setSurface({ url, color: `rgb(${rgb.join(', ')})`, scale })
      }
    } catch {
      /* A source that cannot be sampled uses the standard photo frame. */
    }
  }
  return (
    <div
      className={`catalog-photo${stagedSurface ? ' catalog-photo--staged' : ''}${reference && !imageId && !product?.hasImage ? ' catalog-photo--market' : ''}`}
      style={
        stagedSurface
          ? ({ backgroundColor: stagedSurface, '--catalog-photo-scale': surface?.scale ?? 1 } as CSSProperties)
          : undefined
      }
    >
      {url && failed !== url ? (
        <img
          src={url}
          alt={product ? productName(product, locale) : t.photo}
          loading="lazy"
          onLoad={(event) => prepareFrame(event.currentTarget)}
          onError={() => setFailed(url)}
        />
      ) : (
        <span className="catalog-photo-placeholder">
          <OverviewIcon name="sprout" size={48} />
          <span>{t.noImage}</span>
        </span>
      )}
    </div>
  )
}

export function ProductPrice({ product, showLabel = true }: { product: Product; showLabel?: boolean }) {
  const { locale } = useLocale()
  const t = catalogMessages[locale]
  const marketReference = product.referencePrice === null ? marketProductReference(product) : null
  if (marketReference)
    return (
      <div className="catalog-price catalog-price--market">
        <small>{locale === 'vi' ? 'Giá thị trường tham khảo' : 'Indicative market price'}</small>
        <strong>
          {new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(
            marketReference.retailPrice,
          )}{' '}
          <span>/ {locale === 'vi' ? marketReference.retailUnitVi : marketReference.retailUnitEn}</span>
        </strong>
      </div>
    )
  return (
    <div className="catalog-price">
      {showLabel && <small>{t.reference}</small>}
      <strong>
        {product.referencePrice === null ? (
          t.contactPrice
        ) : (
          <>
            {new Intl.NumberFormat(locale, {
              style: 'currency',
              currency: product.currency,
              maximumFractionDigits: 2,
            }).format(product.referencePrice)}{' '}
            <span>/ {catalogUnit(t, product.unit)}</span>
          </>
        )}
      </strong>
    </div>
  )
}

export default function ProductCard({
  product,
  showSupplier = true,
  showSupplyDetails = false,
}: {
  product: Product
  showSupplier?: boolean
  showSupplyDetails?: boolean
}) {
  const { locale } = useLocale()
  const t = catalogMessages[locale]
  const marketReference = marketProductReference(product)
  const unitLabel = marketReference
    ? locale === 'vi'
      ? marketReference.unitVi
      : marketReference.unitEn
    : catalogUnit(t, product.unit)
  const packagingLabel = marketReference
    ? locale === 'vi'
      ? marketReference.packagingVi
      : marketReference.packagingEn
    : productPackaging(product, locale)
  if (showSupplyDetails)
    return (
      <article className="catalog-card catalog-commerce-card">
        <Link
          className="catalog-card-image-link"
          to={`/products/${product.id}`}
          aria-label={productName(product, locale)}
          tabIndex={-1}
        >
          <ProductPhoto product={product} framed />
        </Link>
        <div className="catalog-card-body">
          <span className="catalog-category">{tagName(product.category, locale)}</span>
          <h2>
            <Link to={`/products/${product.id}`} title={productName(product, locale)}>
              {productName(product, locale)}
            </Link>
          </h2>
          <ProductPrice product={product} />
          <div className="catalog-commerce-moq">
            {t.minQuantity}:{' '}
            <strong>
              {new Intl.NumberFormat(locale).format(product.minQuantity)} {unitLabel}
            </strong>
          </div>
          <dl className="catalog-commerce-specs">
            {packagingLabel && (
              <div title={`${t.packaging}: ${packagingLabel}`}>
                <dt>{t.packaging}</dt>
                <dd>{packagingLabel}</dd>
              </div>
            )}
            {product.monthlyCapacity != null && (
              <div title={t.capacityHint}>
                <dt>{t.capacity}</dt>
                <dd>
                  {new Intl.NumberFormat(locale).format(product.monthlyCapacity)} {catalogUnit(t, product.unit)}
                </dd>
              </div>
            )}
          </dl>
          <div className="catalog-card-meta">
            <p className="supplier-location" title={product.seller.province}>
              <OverviewIcon name="pin" size={13} />
              {product.seller.province}
            </p>
            <ProductCardRating key={product.id} productId={product.id} hideEmpty />
            <Link
              className="catalog-commerce-trust"
              to={`/suppliers/${product.seller.id}#verification`}
              aria-label={product.seller.displayName}
            >
              <TrustBadge level={product.seller.trustLevel} />
            </Link>
          </div>
          <Link className="catalog-card-view" to={`/products/${product.id}`}>
            {t.view}
            <OverviewIcon name="arrow" size={16} />
          </Link>
        </div>
      </article>
    )
  return (
    <article className="catalog-card">
      <Link
        className="catalog-card-image-link"
        to={`/products/${product.id}`}
        aria-label={productName(product, locale)}
        tabIndex={-1}
      >
        <ProductPhoto product={product} framed={showSupplyDetails} />
      </Link>
      <div className="catalog-card-body">
        {!showSupplyDetails && <span className="catalog-category">{tagName(product.category, locale)}</span>}
        <h2>
          <Link to={`/products/${product.id}`} title={productName(product, locale)}>
            {productName(product, locale)}
          </Link>
        </h2>
        {showSupplier && (
          <Link
            className="catalog-seller-link"
            to={`/suppliers/${product.seller.id}`}
            title={product.seller.displayName}
          >
            <OverviewIcon name="sprout" size={15} />
            {product.seller.displayName}
          </Link>
        )}
        {showSupplyDetails ? (
          <div className="catalog-card-meta">
            <p className="supplier-location" title={product.seller.province}>
              <OverviewIcon name="pin" size={14} />
              {product.seller.province}
            </p>
            <ProductCardRating key={product.id} productId={product.id} />
          </div>
        ) : (
          <p className="supplier-location">
            <OverviewIcon name="pin" size={14} />
            {product.seller.province}
          </p>
        )}
        <ProductPrice product={product} />
        {showSupplyDetails && (
          <dl className="catalog-card-supply">
            <div className="catalog-supply-packaging">
              <dt>{t.packaging}</dt>
              <dd className={packagingLabel ? '' : 'is-undeclared'} title={packagingLabel || t.notDeclared}>
                {packagingLabel || t.notDeclared}
              </dd>
            </div>
            <div className="catalog-supply-capacity" title={t.capacityHint}>
              <dt>{t.capacity}</dt>
              <dd className={product.monthlyCapacity == null ? 'is-undeclared' : ''}>
                {product.monthlyCapacity == null ? (
                  t.notDeclared
                ) : (
                  <>
                    {new Intl.NumberFormat(locale).format(product.monthlyCapacity)} {catalogUnit(t, product.unit)}
                  </>
                )}
              </dd>
            </div>
          </dl>
        )}
        <div className="catalog-card-bottom">
          <span>
            {t.minQuantity}:{' '}
            <strong>
              {new Intl.NumberFormat(locale).format(product.minQuantity)} {unitLabel}
            </strong>
          </span>
          <TrustBadge level={product.seller.trustLevel} />
        </div>
        <Link className="catalog-card-view" to={`/products/${product.id}`} title={t.view}>
          {t.view}
          <OverviewIcon name="arrow" size={16} />
        </Link>
      </div>
    </article>
  )
}
