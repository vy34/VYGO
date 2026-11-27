import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { catalogMessages } from '../../../shared/i18n/catalogMessages'
import { catalogApi } from '../api/catalogApi'
import type { ProductPage } from '../api/catalogApi'
import ProductCard from './ProductCard'
import '../styles/catalog.css'

export default function SupplierProducts({ sellerId }: { sellerId: string }) {
  const { locale } = useLocale()
  const t = catalogMessages[locale]
  const [result, setResult] = useState<ProductPage | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void catalogApi
      .list(`sellerId=${encodeURIComponent(sellerId)}&pageSize=3`, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setResult(data)
          setFailed(false)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [sellerId, attempt])
  return (
    <section className="catalog-supplier-products" aria-label={t.nav}>
      <div>
        <h2>{t.nav}</h2>
        {(result?.totalCount ?? 0) > 3 && (
          <Link className="text-link" to={`/products?sellerId=${sellerId}`}>
            {t.all} ({result?.totalCount}) →
          </Link>
        )}
      </div>
      {failed ? (
        <ToastNotice variant="error">
          <p>{t.error}</p>
          <button className="catalog-secondary" onClick={() => setAttempt((a) => a + 1)}>
            {t.retry}
          </button>
        </ToastNotice>
      ) : result ? (
        result.items.length ? (
          <div className="catalog-grid">
            {result.items.map((p) => (
              <ProductCard key={p.id} product={p} showSupplier={false} showSupplyDetails />
            ))}
          </div>
        ) : (
          <p className="catalog-price-notice">{t.empty}</p>
        )
      ) : (
        <p role="status">{t.loading}</p>
      )}
    </section>
  )
}
