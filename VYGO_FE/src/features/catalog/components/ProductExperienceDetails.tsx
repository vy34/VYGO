import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { contentText, emptyProductContent, productAssetUrl, productContentMessages } from '../model/productContent'
import type { Product } from '../api/catalogApi'
import ProductReviews from './ProductReviews'
import '../styles/product-content.css'

export default function ProductExperienceDetails({ product, activeTab }: { product: Product; activeTab: string }) {
  const { locale } = useLocale()
  const t = productContentMessages[locale]
  const c = product.content ?? emptyProductContent()
  const terms = [
    ['leadTime', t.leadTime],
    ['delivery', t.delivery],
    ['shippingFee', t.shippingFee],
    ['payment', t.payment],
    ['claims', t.claims],
  ] as const
  const date = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(locale)
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return (
    <>
      <div
        role="tabpanel"
        id="panel-product-quality"
        aria-labelledby="tab-product-quality"
        tabIndex={0}
        hidden={activeTab !== 'product-quality'}
      >
        <section className="product-info-section" id="product-quality">
          <h2>
            <OverviewIcon name="document" size={23} />
            {t.certificates}
          </h2>
          {c.certificates.length ? (
            <div className="product-certificates">
              {c.certificates.map((cert) => (
                <article className="product-certificate" key={cert.assetId}>
                  <div className="certificate-heading">
                    <span className="certificate-icon">PDF</span>
                    <div>
                      <h3>{cert.name}</h3>
                      <p>{cert.issuer}</p>
                    </div>
                    {cert.expiresOn && cert.expiresOn < today && (
                      <span className="certificate-expired">{t.expired}</span>
                    )}
                    <a
                      className="certificate-download"
                      href={productAssetUrl(product.id, cert.assetId)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <OverviewIcon name="down" size={16} />
                      {t.viewDocument}
                    </a>
                  </div>
                  <dl>
                    {cert.number && (
                      <div>
                        <dt>{t.number}</dt>
                        <dd>{cert.number}</dd>
                      </div>
                    )}
                    {cert.issuedOn && (
                      <div>
                        <dt>{t.issuedOn}</dt>
                        <dd>{date(cert.issuedOn)}</dd>
                      </div>
                    )}
                    {cert.expiresOn && (
                      <div>
                        <dt>{t.expiresOn}</dt>
                        <dd>{date(cert.expiresOn)}</dd>
                      </div>
                    )}
                    <div>
                      <dt>{t.scope}</dt>
                      <dd>{(locale === 'en' && cert.scopeEn) || cert.scope}</dd>
                    </div>
                  </dl>
                </article>
              ))}
            </div>
          ) : (
            <p className="catalog-price-notice">{t.noCertificates}</p>
          )}
          <p className="product-evidence-note">
            <OverviewIcon name="shield" size={17} />
            {t.sellerDeclared}
          </p>
        </section>
      </div>
      <div
        role="tabpanel"
        id="panel-product-ordering"
        aria-labelledby="tab-product-ordering"
        tabIndex={0}
        hidden={activeTab !== 'product-ordering'}
      >
        <section className="product-info-section" id="product-ordering">
          <h2>
            <OverviewIcon name="box" size={23} />
            {t.terms}
          </h2>
          <dl className="product-terms">
            {terms.map(([key, label]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>{contentText(c[key], locale) || t.noTerms}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
      <div
        role="tabpanel"
        id="panel-product-reviews"
        aria-labelledby="tab-product-reviews"
        tabIndex={0}
        hidden={activeTab !== 'product-reviews'}
      >
        <ProductReviews key={product.id} productId={product.id} />
      </div>
    </>
  )
}
