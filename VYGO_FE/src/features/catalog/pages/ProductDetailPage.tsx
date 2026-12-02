import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { catalogApi, productName, productPackaging } from '../api/catalogApi'
import type { Product } from '../api/catalogApi'
import { ProductPhoto, ProductPrice } from '../components/ProductCard'
import { TrustBadge } from '../../suppliers/components/SupplierCard'
import { tagName } from '../../suppliers/api/suppliersApi'
import { ApiError } from '../../../shared/api/client'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { catalogMessages, catalogUnit } from '../i18n/catalogMessages'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import '../../suppliers/styles/suppliers.css'
import '../styles/catalog.css'
import '../styles/product-detail.css'
import { useAuth } from '../../auth/providers/AuthProvider'
import { useSupplierChat } from '../../trade/providers/SupplierChatProvider'
import ProductExperienceDetails from '../components/ProductExperienceDetails'
import { contentText, emptyProductContent, productAssetUrl, productContentMessages } from '../model/productContent'
import { marketProductReference } from '../model/marketProductReferences'

const productTabs = ['product-about', 'product-quality', 'product-ordering', 'product-reviews'] as const

export default function ProductDetailPage() {
  const { id = '' } = useParams()
  const { locale } = useLocale()
  const t = catalogMessages[locale]
  const { user } = useAuth()
  const { openChat } = useSupplierChat()
  const location = useLocation()
  const navigate = useNavigate()
  const [product, setProduct] = useState<Product | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  const photoDialog = useRef<HTMLDialogElement>(null)
  const [selectedMedia, setSelectedMedia] = useState<string | null>(null)
  const [failedMedia, setFailedMedia] = useState<ReadonlySet<string>>(() => new Set())
  const markMediaFailed = (asset: string) =>
    setFailedMedia((current) => (current.has(asset) ? current : new Set(current).add(asset)))
  const requestedSection = location.hash.slice(1)
  const activeSection = productTabs.find((section) => section === requestedSection) ?? 'product-about'
  function selectTab(section: string, focus = false) {
    void navigate({ hash: `#${section}` }, { replace: true, preventScrollReset: true })
    if (focus) document.getElementById(`tab-${section}`)?.focus()
  }
  useEffect(() => {
    if (state !== 'ready') return
    const frame = requestAnimationFrame(() => {
      const section = window.location.hash.slice(1)
      if (section) document.getElementById('product-tabs')?.scrollIntoView({ block: 'start' })
    })
    return () => cancelAnimationFrame(frame)
  }, [state, product?.id])
  useEffect(() => {
    const controller = new AbortController()
    setState('loading')
    void catalogApi
      .detail(id, controller.signal)
      .then((p) => {
        if (!controller.signal.aborted) {
          setProduct(p)
          setSelectedMedia(null)
          setFailedMedia(new Set())
          setState('ready')
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setState(e instanceof ApiError && e.status === 404 ? 'missing' : 'error')
      })
    return () => controller.abort()
  }, [id, attempt])
  if (state === 'loading')
    return (
      <div className="page-message" role="status">
        {t.loading}
      </div>
    )
  if (state !== 'ready' || !product)
    return (
      <div className="page-message">
        <ToastNotice variant="error">{state === 'missing' ? t.missing : t.error}</ToastNotice>
        <div className="catalog-actions">
          {state === 'error' && (
            <button className="button" onClick={() => setAttempt((a) => a + 1)}>
              {t.retry}
            </button>
          )}
          <Link className="text-link" to="/products">
            {t.back}
          </Link>
        </div>
      </div>
    )
  const marketReference = marketProductReference(product)
  const quantity = (n: number) =>
    `${new Intl.NumberFormat(locale).format(n)} ${marketReference ? (locale === 'vi' ? marketReference.unitVi : marketReference.unitEn) : catalogUnit(t, product.unit)}`
  const packaging = marketReference
    ? locale === 'vi'
      ? marketReference.packagingVi
      : marketReference.packagingEn
    : productPackaging(product, locale)
  const content = product.content ?? emptyProductContent()
  const c = { ...content, media: content.media.filter((m) => !failedMedia.has(m.assetId)) }
  const contentCopy = productContentMessages[locale]
  const media = c.media.find((m) => m.assetId === selectedMedia) ?? (!product.hasImage ? c.media[0] : undefined)
  const mediaCaption = media
    ? (locale === 'en' && media.captionEn ? media.captionEn : media.captionVi) || productName(product, locale)
    : productName(product, locale)
  const copy =
    locale === 'vi'
      ? {
          sourcing: 'KHÁM PHÁ NGUỒN HÀNG',
          origin: 'Nguồn cung từ',
          country: 'Việt Nam',
          zoom: 'Phóng to ảnh sản phẩm',
          close: 'Đóng ảnh',
          photo: marketReference ? 'Ảnh bao bì từ Acecook' : 'Ảnh do nhà cung cấp cung cấp',
          quote: 'Yêu cầu báo giá',
          quoteHint: 'Trao đổi số lượng, quy cách và điều kiện giao hàng với nhà cung cấp.',
          trade: 'Thông tin đặt hàng',
          story: 'Hiểu thêm về nguồn hàng',
          supplierHint: 'Tìm hiểu doanh nghiệp và phạm vi xác minh trước khi kết nối.',
        }
      : {
          sourcing: 'EXPLORE OUR SOURCING NETWORK',
          origin: 'Sourced from',
          country: 'Vietnam',
          zoom: 'Enlarge product photo',
          close: 'Close photo',
          photo: marketReference ? 'Pack photo from Acecook' : 'Photo provided by the supplier',
          quote: 'Request a quotation',
          quoteHint: 'Discuss quantities, specifications and delivery terms with the supplier.',
          trade: 'Order information',
          story: 'Get to know your source',
          supplierHint: 'Explore the business and its verification scope before connecting.',
        }
  return (
    <div className="directory-page catalog-page product-view">
      <div className="overview-container product-view-container">
        <div className="product-hero">
          <div className="product-gallery">
            <div className="product-gallery-frame">
              {media ? (
                <div className="catalog-photo">
                  {media.kind === 'video' ? (
                    <video
                      key={media.assetId}
                      className="product-gallery-video"
                      src={productAssetUrl(product.id, media.assetId)}
                      controls
                      playsInline
                      preload="metadata"
                      aria-label={mediaCaption}
                      onError={() => markMediaFailed(media.assetId)}
                    />
                  ) : (
                    <img
                      src={productAssetUrl(product.id, media.assetId)}
                      alt={mediaCaption}
                      onError={() => markMediaFailed(media.assetId)}
                    />
                  )}
                </div>
              ) : (
                <ProductPhoto product={product} />
              )}
              <span className="product-gallery-label">
                <OverviewIcon name="sprout" size={15} />
                VYGO · {t.nav}
              </span>
              {(product.hasImage || media || marketReference) && media?.kind !== 'video' && (
                <button
                  type="button"
                  className="product-zoom"
                  onClick={() => photoDialog.current?.showModal()}
                  aria-label={copy.zoom}
                >
                  <OverviewIcon name="search" size={20} />
                </button>
              )}
            </div>
            {(product.hasImage || media || marketReference) && (
              <div className="product-gallery-caption">
                <span>
                  {media ? mediaCaption : copy.photo}
                  {media?.lotCode && (
                    <>
                      {' '}
                      · {contentCopy.lot}: {media.lotCode}
                    </>
                  )}
                </span>
                <span>
                  {media ? c.media.indexOf(media) + 1 + (product.hasImage || marketReference ? 1 : 0) : 1} /{' '}
                  {c.media.length + (product.hasImage || marketReference ? 1 : 0)}
                </span>
              </div>
            )}
            {c.media.length > 0 && (
              <div className="product-gallery-thumbnails" aria-label={contentCopy.media}>
                {product.hasImage && (
                  <button
                    type="button"
                    aria-label={t.photo}
                    aria-pressed={!media}
                    onClick={() => setSelectedMedia(null)}
                  >
                    <ProductPhoto product={product} />
                  </button>
                )}
                {c.media.map((item, index) => (
                  <button
                    key={item.assetId}
                    type="button"
                    aria-label={`${item.kind === 'video' ? 'Video' : t.photo} ${index + 1}`}
                    aria-pressed={media?.assetId === item.assetId}
                    onClick={() => setSelectedMedia(item.assetId)}
                  >
                    {item.kind === 'image' ? (
                      <img
                        src={productAssetUrl(product.id, item.assetId)}
                        alt=""
                        loading="lazy"
                        onError={() => markMediaFailed(item.assetId)}
                      />
                    ) : (
                      <span className="product-video-thumbnail">
                        <OverviewIcon name="eye" size={22} />
                        Video
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <section className="product-summary" aria-labelledby="product-title">
            <div className="product-eyebrow">
              <span>{tagName(product.category, locale)}</span>
              <span>{copy.sourcing}</span>
            </div>
            <h1 id="product-title">{productName(product, locale)}</h1>
            {locale === 'en' && !product.nameEn && <p className="original-content">{t.original}</p>}
            {locale === 'en' && product.nameEn && product.machineTranslated && (
              <p className="original-content">{t.machineTranslated}</p>
            )}
            <Link className="product-seller-byline" to={`/suppliers/${product.seller.id}`}>
              <OverviewIcon name="briefcase" size={16} />
              {product.seller.displayName}
              <OverviewIcon name="chevron" size={14} />
            </Link>

            <div className="product-offer">
              <div className="product-price-header">
                <ProductPrice product={product} />
                <p className="catalog-price-notice">{t.priceNotice}</p>
              </div>
              <dl className="product-order-stats">
                <div>
                  <dt>{t.minQuantity}</dt>
                  <dd>{quantity(product.minQuantity)}</dd>
                </div>
                <div>
                  <dt>{t.capacity}</dt>
                  <dd>{product.monthlyCapacity === null ? t.notDeclared : quantity(product.monthlyCapacity)}</dd>
                </div>
                <div>
                  <dt>{t.packaging}</dt>
                  <dd>{packaging || t.notDeclared}</dd>
                </div>
                <div>
                  <dt>{copy.origin}</dt>
                  <dd>
                    {product.seller.province || t.notDeclared}, {copy.country}
                  </dd>
                </div>
              </dl>
              {(!user || user.roles.includes('Buyer')) && (
                <div className="product-quote">
                  <Link className="button" to={`/buyer/rfqs/new?seller=${product.seller.id}&product=${product.id}`}>
                    <span>{copy.quote}</span>
                    <OverviewIcon name="arrow" size={19} />
                  </Link>
                  <button
                    type="button"
                    className="product-chat-button"
                    onClick={() =>
                      openChat({
                        sellerId: product.seller.id,
                        label: product.seller.displayName,
                        product: { id: product.id, name: productName(product, locale) },
                      })
                    }
                  >
                    <OverviewIcon name="chat" size={19} />
                    {locale === 'vi' ? 'Trao đổi' : 'Chat'}
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>

        <div className="product-section-nav" id="product-tabs" role="tablist" aria-label={t.details}>
          {[
            ['product-about', t.details],
            ['product-quality', contentCopy.certificates],
            ['product-ordering', contentCopy.terms],
            ['product-reviews', contentCopy.reviews],
          ].map(([section, label], index) => (
            <button
              key={section}
              type="button"
              role="tab"
              id={`tab-${section}`}
              aria-controls={`panel-${section}`}
              aria-selected={activeSection === section}
              tabIndex={activeSection === section ? 0 : -1}
              onClick={() => selectTab(section)}
              onKeyDown={(event) => {
                const next =
                  event.key === 'ArrowRight'
                    ? (index + 1) % productTabs.length
                    : event.key === 'ArrowLeft'
                      ? (index + productTabs.length - 1) % productTabs.length
                      : event.key === 'Home'
                        ? 0
                        : event.key === 'End'
                          ? productTabs.length - 1
                          : -1
                if (next >= 0) {
                  event.preventDefault()
                  selectTab(productTabs[next], true)
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="product-information">
          <div className="product-information-main">
            <div
              role="tabpanel"
              id="panel-product-about"
              aria-labelledby="tab-product-about"
              tabIndex={0}
              hidden={activeSection !== 'product-about'}
            >
              <section className="product-info-section" id="product-about">
                <p className="product-section-kicker">01 / {copy.story}</p>
                <h2>{t.description}</h2>
                {locale === 'en' && !product.descriptionEn && <p className="original-content">{t.original}</p>}
                {c.highlights.length > 0 && (
                  <ul className="product-highlights" aria-label={contentCopy.highlights}>
                    {c.highlights.map((highlight, index) => (
                      <li key={index}>{contentText(highlight, locale)}</li>
                    ))}
                  </ul>
                )}
                <p className="catalog-description">
                  {marketReference
                    ? locale === 'en'
                      ? marketReference.descriptionEn
                      : marketReference.descriptionVi
                    : (locale === 'en' && product.descriptionEn ? product.descriptionEn : product.descriptionVi) ||
                      t.noDescription}
                </p>
                <h3>{copy.trade}</h3>
                <dl className="catalog-specs">
                  <div>
                    <dt>{t.category}</dt>
                    <dd>{tagName(product.category, locale)}</dd>
                  </div>
                  <div>
                    <dt>{t.minQuantity}</dt>
                    <dd>{quantity(product.minQuantity)}</dd>
                  </div>
                  <div>
                    <dt>{t.capacity}</dt>
                    <dd>{product.monthlyCapacity === null ? t.notDeclared : quantity(product.monthlyCapacity)}</dd>
                  </div>
                  <div>
                    <dt>{t.packaging}</dt>
                    <dd>{packaging || t.notDeclared}</dd>
                  </div>
                </dl>
                {marketReference && (
                  <>
                    <h3>
                      {locale === 'vi' ? 'Thông tin sản phẩm & giá thị trường' : 'Product details & market price'}
                    </h3>
                    <dl className="catalog-specs">
                      {marketReference.details.map((item, index) => (
                        <div key={index}>
                          <dt>{locale === 'vi' ? item.vi : item.en}</dt>
                          <dd>{locale === 'vi' ? item.valueVi : item.valueEn}</dd>
                        </div>
                      ))}
                      <div>
                        <dt>{locale === 'vi' ? 'Nguồn sản phẩm' : 'Product source'}</dt>
                        <dd>
                          <a href={marketReference.manufacturerUrl} target="_blank" rel="noreferrer">
                            Acecook Vietnam
                          </a>
                        </dd>
                      </div>
                    </dl>
                    <p className="catalog-price-notice">
                      {locale === 'vi'
                        ? 'Giá bán lẻ tham khảo, có thể thay đổi theo cửa hàng và khuyến mại; không phải báo giá của nhà cung cấp.'
                        : 'Indicative retail price; it can vary by store and promotion and is not a supplier quotation.'}
                    </p>
                  </>
                )}
                {c.specifications.length > 0 && (
                  <>
                    <h3>{contentCopy.specifications}</h3>
                    <dl className="catalog-specs">
                      {c.specifications.map((spec, index) => (
                        <div key={index}>
                          <dt>{locale === 'en' && spec.nameEn ? spec.nameEn : spec.nameVi}</dt>
                          <dd>{locale === 'en' && spec.valueEn ? spec.valueEn : spec.valueVi}</dd>
                        </div>
                      ))}
                    </dl>
                  </>
                )}
              </section>
              <section className="product-info-section" id="product-market">
                <p className="product-section-kicker">02 / VYGO TRADE</p>
                <h2>
                  <OverviewIcon name="globe" size={24} />
                  {t.market}
                </h2>
                <div className="supplier-tags">
                  {product.markets.length ? (
                    product.markets.map((m) => (
                      <Link key={m.code} to={`/products?market=${encodeURIComponent(m.code)}`}>
                        {tagName(m, locale)}
                        <OverviewIcon name="arrow" size={14} />
                      </Link>
                    ))
                  ) : (
                    <p>{t.marketsEmpty}</p>
                  )}
                </div>
                <p className="catalog-price-notice">{t.marketNotice}</p>
              </section>
            </div>
            <ProductExperienceDetails product={product} activeTab={activeSection} />
          </div>
          <aside className="product-supplier-card" id="product-supplier">
            <div className="product-supplier-heading">
              <span className="product-supplier-icon">
                <OverviewIcon name="briefcase" size={25} />
              </span>
              <span>{t.supplier}</span>
            </div>
            <h2>
              <Link to={`/suppliers/${product.seller.id}`}>{product.seller.displayName}</Link>
            </h2>
            <p className="supplier-location">
              <OverviewIcon name="pin" size={15} />
              {product.seller.province || t.notDeclared}
            </p>
            <TrustBadge level={product.seller.trustLevel} featured />
            <p className="product-supplier-hint">{copy.supplierHint}</p>
            <Link className="catalog-card-view" to={`/suppliers/${product.seller.id}`}>
              {t.viewSupplier}
              <OverviewIcon name="arrow" size={17} />
            </Link>
            <p className="product-declaration">
              <OverviewIcon name="shield" size={17} />
              {t.declaration}
            </p>
          </aside>
        </div>
        <dialog
          ref={photoDialog}
          className="product-photo-dialog"
          aria-label={copy.zoom}
          onClick={(event) => {
            if (event.target === event.currentTarget) photoDialog.current?.close()
          }}
        >
          <form method="dialog">
            <button className="product-dialog-close" aria-label={copy.close}>
              <OverviewIcon name="close" size={22} />
            </button>
          </form>
          {media?.kind === 'image' ? (
            <div className="catalog-photo">
              <img
                src={productAssetUrl(product.id, media.assetId)}
                alt={mediaCaption}
                onError={() => markMediaFailed(media.assetId)}
              />
            </div>
          ) : (
            <ProductPhoto product={product} />
          )}
          <p>{mediaCaption}</p>
        </dialog>
      </div>
    </div>
  )
}
