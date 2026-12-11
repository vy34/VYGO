import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { Locale } from '../../../shared/i18n/messages'
import { sellerCategories, sellerMarkets } from '../model/sellerOnboarding'
import type { SellerProduct } from '../model/sellerOnboarding'
import { MAX_SELLER_PRODUCTS, type SellerOnboardingCopy } from '../model/sellerOnboardingForm'
import SellerFieldError from './SellerFieldError'
import SellerProductPhoto from './SellerProductPhoto'

type Props = {
  userId: string
  products: SellerProduct[]
  errors: Record<string, string>
  copy: SellerOnboardingCopy
  locale: Locale
  onAdd: () => void
  onView: (product: SellerProduct) => void
  onSave: (product: SellerProduct) => void
  onDelete: (product: SellerProduct) => void
}

/** Step 2: product cards with view, remove and make-primary actions. */
export default function SellerProductsStep({
  userId,
  products,
  errors,
  copy,
  locale,
  onAdd,
  onView,
  onSave,
  onDelete,
}: Props) {
  return (
    <div className="seller-products">
      <div className="seller-products-heading">
        <h2>{copy.productTitle}</h2>
        <button
          type="button"
          className="seller-add-product"
          id="seller-products"
          onClick={onAdd}
          disabled={products.length >= MAX_SELLER_PRODUCTS}
        >
          <OverviewIcon name="plus" size={18} />
          {copy.addProduct}
        </button>
        <SellerFieldError name="products" errors={errors} copy={copy} />
      </div>
      {!products.length && (
        <div className="seller-empty">
          <OverviewIcon name="box" size={40} />
          <h3>{copy.noProducts}</h3>
          <p>{copy.noProductsHint}</p>
        </div>
      )}
      {products.map((product) => (
        <article className="seller-product-card" key={product.id}>
          <SellerProductPhoto userId={userId} product={product} />
          <div className="seller-product-detail">
            <div className="seller-product-title">
              <div className="seller-product-identity">
                <div className="seller-product-name">
                  <h3>{product.name}</h3>
                  {product.primary && <span className="seller-tag">{copy.primary}</span>}
                </div>
                <p className="seller-product-category">
                  {sellerCategories.find((c) => c[0] === product.category)?.[locale === 'vi' ? 1 : 2]}
                </p>
              </div>
              <div className="seller-product-tools">
                <button
                  type="button"
                  className="seller-icon-button"
                  aria-label={`${copy.viewProduct}: ${product.name}`}
                  title={copy.viewProduct}
                  onClick={() => {
                    onView(product)
                  }}
                >
                  <OverviewIcon name="eye" size={18} />
                </button>
                <button
                  type="button"
                  className="seller-icon-button"
                  aria-label={`${copy.remove}: ${product.name}`}
                  title={copy.remove}
                  onClick={() => onDelete(product)}
                >
                  <OverviewIcon name="close" size={18} />
                </button>
              </div>
            </div>
            <dl className="seller-product-meta">
              {product.markets.length > 0 && (
                <div>
                  <dt>{copy.markets}</dt>
                  <dd className="seller-tags">
                    {product.markets.map((code) => (
                      <span className="seller-tag" key={code}>
                        {sellerMarkets.find((m) => m[0] === code)?.[locale === 'vi' ? 1 : 2]}
                      </span>
                    ))}
                  </dd>
                </div>
              )}
              {product.packaging.trim() && (
                <div>
                  <dt>{copy.packaging}</dt>
                  <dd>{product.packaging}</dd>
                </div>
              )}
            </dl>
            {!product.primary && (
              <button
                className="seller-text-button"
                type="button"
                onClick={() => onSave({ ...product, primary: true })}
              >
                {copy.makePrimary}
              </button>
            )}
          </div>
        </article>
      ))}
    </div>
  )
}
