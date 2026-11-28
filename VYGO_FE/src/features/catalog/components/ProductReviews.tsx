import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from '../../auth/providers/AuthProvider'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { productAssetUrl, productContentMessages, productExperienceApi } from '../model/productContent'
import type { ProductReviewPage, ReviewEligibility, SaveReview } from '../model/productContent'

const emptyReview = (): SaveReview => ({
  rfqId: '',
  quality: 0,
  delivery: 0,
  communication: 0,
  comment: '',
  photos: [],
})

function ReviewStars({ value, label }: { value: number; label: string }) {
  const filled = Math.min(5, Math.max(0, value))
  return (
    <span className="review-stars" role="img" aria-label={`${label}: ${value}/5`}>
      {[0, 1, 2, 3, 4].map((index) => (
        <span className="review-star" key={index} aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="m12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9Z" />
          </svg>
          <span className="review-star-fill" style={{ width: `${Math.min(1, Math.max(0, filled - index)) * 100}%` }}>
            <svg viewBox="0 0 24 24">
              <path d="m12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9Z" />
            </svg>
          </span>
        </span>
      ))}
    </span>
  )
}
export default function ProductReviews({ productId }: { productId: string }) {
  const { locale } = useLocale()
  const t = productContentMessages[locale]
  const { user } = useAuth()
  const [data, setData] = useState<ProductReviewPage | null>(null)
  const [eligible, setEligible] = useState<ReviewEligibility[]>([])
  const [canReply, setCanReply] = useState(false)
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [permissionError, setPermissionError] = useState('')
  const [form, setForm] = useState<SaveReview>(emptyReview)
  const [replies, setReplies] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setLoadError('')
    setData(null)
    void productExperienceApi
      .reviews(productId, page, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setData(next)
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(t.failed)
      })
    return () => controller.abort()
  }, [productId, page, attempt, t.failed])
  useEffect(() => {
    const controller = new AbortController()
    setEligible([])
    setCanReply(false)
    setPermissionError('')
    const task = user?.roles.includes('Buyer')
      ? productExperienceApi.eligibility(productId, controller.signal).then((next) => {
          if (!controller.signal.aborted) setEligible(next)
        })
      : user?.roles.includes('Seller')
        ? productExperienceApi.canReply(productId, controller.signal).then((next) => {
            if (!controller.signal.aborted) setCanReply(next)
          })
        : Promise.resolve()
    void task.catch(() => {
      if (!controller.signal.aborted) setPermissionError(t.failed)
    })
    return () => controller.abort()
  }, [productId, user?.id, user?.roles, attempt, t.failed])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    try {
      await productExperienceApi.review(productId, { ...form, rfqId: form.rfqId || eligible[0]?.rfqId || '' })
      setForm(emptyReview())
      setPage(1)
      setAttempt((a) => a + 1)
    } catch {
      setError(t.failed)
    } finally {
      setBusy(false)
    }
  }
  async function photo(file?: File) {
    if (!file || busy || form.photos.length >= 4) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError(t.reviewPhotoHint)
      return
    }
    setBusy(true)
    setError('')
    try {
      const asset = await productExperienceApi.upload(file, 'image', productId)
      setForm((p) => ({ ...p, photos: [...p.photos, asset.id] }))
    } catch {
      setError(t.failed)
    } finally {
      setBusy(false)
    }
  }
  async function reply(id: string) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await productExperienceApi.reply(productId, id, replies[id] ?? '')
      setAttempt((a) => a + 1)
    } catch {
      setError(t.failed)
    } finally {
      setBusy(false)
    }
  }
  const score = (n: number | null) =>
    n === null ? '—' : n.toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 })
  const ratings = [
    ['quality', t.quality],
    ['delivery', t.deliveryScore],
    ['communication', t.communication],
  ] as const
  return (
    <section className="product-info-section product-reviews" id="product-reviews">
      <h2>
        {t.reviews}
        {data && data.totalCount > 0 && <span className="review-count">{data.totalCount}</span>}
      </h2>
      {loadError ? (
        <ToastNotice variant="error">
          <p>{loadError}</p>
          <button className="catalog-secondary" onClick={() => setAttempt((a) => a + 1)}>
            {t.retry}
          </button>
        </ToastNotice>
      ) : !data ? (
        <p role="status">…</p>
      ) : (
        <>
          {data.totalCount > 0 ? (
            <div className="product-rating-summary">
              <div>
                <span className="review-summary-label">{t.overallRating}</span>
                <strong>
                  {score(data.average)}
                  <small>/ 5</small>
                </strong>
                <ReviewStars value={data.average ?? 0} label={t.overallRating} />
                <p>
                  {data.totalCount.toLocaleString(locale)} {t.reviews.toLowerCase()}
                </p>
              </div>
              <dl>
                {ratings.map(([key, label]) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>
                      <meter min={0} max={5} value={data[key] ?? 0} aria-label={label} />
                      <strong>{score(data[key])}</strong>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : (
            <div className="product-empty-state">
              <OverviewIcon name="handshake" size={28} />
              <strong>{t.noReviews}</strong>
              <p>{t.noReviewsHint}</p>
            </div>
          )}
          {data.items.map((review) => (
            <article className="product-review" key={review.id}>
              <div className="review-heading">
                <div className="review-buyer">
                  <span className="review-buyer-icon" aria-hidden="true">
                    {review.buyerName
                      .trim()
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((word) => word[0])
                      .join('')
                      .toLocaleUpperCase(locale)}
                  </span>
                  <div>
                    <strong>{review.buyerName}</strong>
                    <span className="review-verified">
                      <OverviewIcon name="check" size={14} />
                      {t.verifiedTrade}
                    </span>
                  </div>
                </div>
                <time dateTime={review.createdAt}>{new Date(review.createdAt).toLocaleDateString(locale)}</time>
              </div>
              <div className="review-body">
                <dl className="review-category-scores">
                  {ratings.map(([key, label]) => (
                    <div key={key}>
                      <dt>{label}</dt>
                      <dd>
                        <span className="review-score-star" aria-hidden="true">
                          ★
                        </span>
                        {review[key]}
                        <small>/5</small>
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="review-comment">{review.comment}</p>
                {!!review.photos.length && (
                  <div className="review-photos">
                    {review.photos.map((asset, i) => (
                      <a key={asset} href={productAssetUrl(productId, asset)} target="_blank" rel="noreferrer">
                        <img
                          src={productAssetUrl(productId, asset)}
                          alt={`${t.reviewPhotos} ${i + 1}`}
                          loading="lazy"
                        />
                      </a>
                    ))}
                  </div>
                )}
                {review.sellerReply ? (
                  <div className="review-reply">
                    <strong>
                      <OverviewIcon name="chat" size={16} />
                      {t.reply}
                    </strong>
                    {review.repliedAt && (
                      <time dateTime={review.repliedAt}>{new Date(review.repliedAt).toLocaleDateString(locale)}</time>
                    )}
                    <p>{review.sellerReply}</p>
                  </div>
                ) : (
                  canReply && (
                    <form
                      className="product-review-form review-reply-form"
                      onSubmit={(e) => {
                        e.preventDefault()
                        void reply(review.id)
                      }}
                    >
                      <fieldset disabled={busy}>
                        <label htmlFor={`reply-${review.id}`}>
                          <OverviewIcon name="chat" size={16} />
                          {t.reply}
                        </label>
                        <div className="review-reply-field" data-field-size="text">
                          <textarea
                            id={`reply-${review.id}`}
                            data-field-size="text"
                            placeholder={t.replyPlaceholder}
                            aria-describedby={`reply-hint-${review.id}`}
                            value={replies[review.id] ?? ''}
                            onChange={(e) => setReplies((p) => ({ ...p, [review.id]: e.target.value }))}
                            minLength={3}
                            maxLength={1000}
                            required
                            rows={3}
                          />
                          <div className="review-reply-actions">
                            <span id={`reply-hint-${review.id}`}>{(replies[review.id] ?? '').length}/1000</span>
                            <button
                              className="button"
                              type="submit"
                              disabled={(replies[review.id] ?? '').trim().length < 3}
                            >
                              <OverviewIcon name="send" size={14} />
                              {busy ? t.saving : t.replyAction}
                            </button>
                          </div>
                        </div>
                      </fieldset>
                    </form>
                  )
                )}
              </div>
            </article>
          ))}
          {data.totalPages > 1 && (
            <nav className="review-pagination" aria-label={t.reviews}>
              <button className="catalog-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                {t.previous}
              </button>
              <span>
                {page}/{data.totalPages}
              </span>
              <button
                className="catalog-secondary"
                disabled={page >= data.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                {t.next}
              </button>
            </nav>
          )}
        </>
      )}
      <p className="catalog-price-notice review-policy-note">
        <OverviewIcon name="shield" size={18} />
        <span>{t.reviewHint}</span>
      </p>
      {permissionError && (
        <ToastNotice variant="error">
          {permissionError}{' '}
          <button className="catalog-secondary" onClick={() => setAttempt((a) => a + 1)}>
            {t.retry}
          </button>
        </ToastNotice>
      )}
      {!!eligible.length && (
        <form
          className="product-review-form product-review-compose"
          onSubmit={(e) => {
            void submit(e)
          }}
          aria-labelledby="review-compose-heading"
        >
          <h3 className="review-compose-heading" id="review-compose-heading">
            {t.writeReview}
          </h3>
          <fieldset disabled={busy} aria-labelledby="review-compose-heading">
            <div className="review-form-row" data-field-size="standard">
              <label htmlFor="review-rfq">{t.transaction}</label>
              <select
                id="review-rfq"
                data-field-size="standard"
                value={form.rfqId || eligible[0].rfqId}
                onChange={(e) => setForm((p) => ({ ...p, rfqId: e.target.value }))}
              >
                {eligible.map((e) => (
                  <option key={e.rfqId} value={e.rfqId}>
                    {e.subject}
                  </option>
                ))}
              </select>
            </div>
            {ratings.map(([key, label]) => (
              <div key={key} className="review-form-row review-score-input" data-field-size="short">
                <label htmlFor={`review-${key}`}>{label}</label>
                <select
                  id={`review-${key}`}
                  data-field-size="short"
                  value={form[key] || ''}
                  onChange={(e) => setForm((p) => ({ ...p, [key]: Number(e.target.value) }))}
                  required
                >
                  <option value="" disabled>
                    — / 5
                  </option>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} / 5
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <div className="review-form-row review-form-row-top" data-field-size="text">
              <label htmlFor="review-comment">{t.comment}</label>
              <div className="review-field-content">
                <textarea
                  id="review-comment"
                  data-field-size="text"
                  aria-describedby="review-comment-hint"
                  required
                  minLength={10}
                  maxLength={2000}
                  rows={4}
                  value={form.comment}
                  onChange={(e) => setForm((p) => ({ ...p, comment: e.target.value }))}
                />
                <div className="review-field-meta">
                  <span id="review-comment-hint">{t.reviewCommentHint}</span>
                  <span>{form.comment.length}/2000</span>
                </div>
              </div>
            </div>
            <div className="review-form-row review-form-row-top" data-field-size="standard">
              <label htmlFor="review-photo">{t.reviewPhotos}</label>
              <div className="review-field-content">
                {form.photos.length < 4 && (
                  <label className="review-upload-button">
                    <OverviewIcon name="plus" size={16} />
                    <span>{t.reviewPhotos}</span>
                    <input
                      id="review-photo"
                      type="file"
                      aria-describedby="review-photo-hint"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        void photo(e.target.files?.[0])
                        e.target.value = ''
                      }}
                    />
                  </label>
                )}
                <p className="review-field-hint" id="review-photo-hint">
                  {t.reviewPhotoHint} · {form.photos.length}/4
                </p>
                {!!form.photos.length && (
                  <div className="review-photo-list">
                    {form.photos.map((id, i) => (
                      <div className="review-photo-preview" key={id}>
                        <img src={productAssetUrl(productId, id)} alt={`${t.reviewPhotos} ${i + 1}`} />
                        <button
                          className="catalog-secondary"
                          type="button"
                          aria-label={`${t.remove} ${i + 1}`}
                          onClick={() => setForm((p) => ({ ...p, photos: p.photos.filter((x) => x !== id) }))}
                        >
                          <OverviewIcon name="close" size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="review-form-actions">
              <button className="button" type="submit">
                <OverviewIcon name="send" size={16} />
                {busy ? t.saving : t.send}
              </button>
            </div>
          </fieldset>
        </form>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
