import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { supplierMessages } from '../../../shared/i18n/supplierMessages'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { tagName } from '../api/suppliersApi'
import type { Supplier } from '../api/suppliersApi'
import { companyBrandAvatar } from '../model/companyBrandAssets'

export function TrustBadge({ level, featured = false }: { level: number; featured?: boolean }) {
  const { locale } = useLocale()
  const t = supplierMessages[locale]
  const label = [t.L0, t.L1, t.L2, t.L3][level] ?? t.L0
  return (
    <span className={`supplier-trust level-${level}`} title={`L${level} · ${label}`}>
      <OverviewIcon name={featured && level > 0 ? 'verified' : 'shield'} size={22} />
      <span>
        <strong>L{level}</strong>
        <span>{label}</span>
      </span>
    </span>
  )
}

export function SupplierAvatar({ supplier }: { supplier: Supplier }) {
  const initials = supplier.displayName
    .trim()
    .split(/\s+/)
    .map((word) => word.match(/[\p{L}\p{N}]/u)?.[0] ?? '')
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
  const brandAvatar = supplier.avatarDataUrl ? null : companyBrandAvatar(supplier.displayName)
  return (
    <div
      className={`supplier-avatar category-${supplier.categories[0]?.code ?? 'default'}${brandAvatar ? ' supplier-avatar--brand' : ''}`}
      aria-hidden="true"
    >
      {supplier.avatarDataUrl || brandAvatar ? (
        <img src={supplier.avatarDataUrl ?? brandAvatar ?? undefined} alt="" />
      ) : (
        <>
          <OverviewIcon name="sprout" size={42} />
          <span>{initials}</span>
        </>
      )}
    </div>
  )
}

export default function SupplierCard({ supplier }: { supplier: Supplier }) {
  const { locale } = useLocale()
  const t = supplierMessages[locale]
  const activeScopeCount = supplier.activeL3ScopeCount
  return (
    <article className="supplier-card">
      <SupplierAvatar supplier={supplier} />
      <div className="supplier-card-main">
        <div className="supplier-card-meta">
          <span className="supplier-type">{t[supplier.sellerType]}</span>
          <TrustBadge level={supplier.trustLevel} featured={supplier.trustLevel === 3} />
        </div>
        <h2>
          <Link to={`/suppliers/${supplier.id}`} title={supplier.displayName}>
            {supplier.displayName}
          </Link>
        </h2>
        <p className="supplier-location">
          <OverviewIcon name="pin" size={13} />
          {supplier.province}, {locale === 'vi' ? 'Việt Nam' : 'Vietnam'}
        </p>
        {supplier.trustLevel === 3 && activeScopeCount !== undefined && (
          <Link className="supplier-card-verification" to={`/suppliers/${supplier.id}#verification`}>
            <OverviewIcon name="shield" size={13} />
            <span>
              {new Intl.NumberFormat(locale).format(activeScopeCount)}{' '}
              {locale === 'vi'
                ? 'phạm vi L3 còn hiệu lực'
                : activeScopeCount === 1
                  ? 'active L3 scope'
                  : 'active L3 scopes'}
            </span>
            <OverviewIcon name="chevron" size={12} />
          </Link>
        )}
        <div className="supplier-tags" aria-label={t.productGroups}>
          {supplier.categories.map((category) => (
            <Link key={category.code} to={`/suppliers?category=${encodeURIComponent(category.code)}`}>
              {tagName(category, locale)}
            </Link>
          ))}
        </div>
      </div>
      <dl className="supplier-card-facts">
        <div>
          <dt>
            <OverviewIcon name="box" size={14} />
            {t.capacity}
          </dt>
          <dd className={supplier.monthlyCapacityTons === null ? '' : 'supplier-card-capacity'}>
            {supplier.monthlyCapacityTons === null ? (
              t.notDeclared
            ) : (
              <>
                <strong>{new Intl.NumberFormat(locale).format(supplier.monthlyCapacityTons)}</strong>
                <span>{t.tons}</span>
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>
            <OverviewIcon name="globe" size={14} />
            {t.markets}
          </dt>
          <dd>
            {supplier.markets.length
              ? supplier.markets.map((market) => tagName(market, locale)).join(', ')
              : t.noMarket}
          </dd>
        </div>
      </dl>
      <Link
        className="supplier-card-open"
        to={`/suppliers/${supplier.id}`}
        aria-label={`${t.viewProfile}: ${supplier.displayName}`}
        title={t.viewProfile}
      >
        <span>{t.viewProfile}</span>
        <OverviewIcon name="arrow" size={20} />
      </Link>
    </article>
  )
}
