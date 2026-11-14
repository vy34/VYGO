import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { useLocale } from '../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../shared/components/OverviewIcon'
import { productAssetUrl, productContentMessages, productExperienceApi } from './productContent'
import type { ProductReviewPage, ReviewEligibility, SaveReview } from './productContent'

const emptyReview = (): SaveReview => ({ rfqId: '', quality: 0, delivery: 0, communication: 0, comment: '', photos: [] })
export default function ProductReviews({ productId }: { productId: string }) {
  const { locale } = useLocale(); const t = productContentMessages[locale]; const { user } = useAuth()
  const [data, setData] = useState<ProductReviewPage | null>(null)
  const [eligible, setEligible] = useState<ReviewEligibility[]>([]); const [canReply, setCanReply] = useState(false)
  const [page, setPage] = useState(1); const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState(''); const [loadError, setLoadError] = useState(''); const [permissionError, setPermissionError] = useState('')
  const [form, setForm] = useState<SaveReview>(emptyReview); const [replies, setReplies] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController(); setLoadError(''); setData(null)
    void productExperienceApi.reviews(productId, page, controller.signal).then(next => { if (!controller.signal.aborted) setData(next) }).catch(() => { if (!controller.signal.aborted) setLoadError(t.failed) })
    return () => controller.abort()
  }, [productId, page, attempt, t.failed])
  useEffect(() => {
    const controller = new AbortController(); setEligible([]); setCanReply(false); setPermissionError('')
    const task = user?.roles.includes('Buyer') ? productExperienceApi.eligibility(productId, controller.signal).then(next => { if (!controller.signal.aborted) setEligible(next) })
      : user?.roles.includes('Seller') ? productExperienceApi.canReply(productId, controller.signal).then(next => { if (!controller.signal.aborted) setCanReply(next) }) : Promise.resolve()
    void task.catch(() => { if (!controller.signal.aborted) setPermissionError(t.failed) })
    return () => controller.abort()
  }, [productId, user?.id, user?.roles, attempt, t.failed])
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return
    setError(''); setBusy(true)
    try {
      await productExperienceApi.review(productId, { ...form, rfqId: form.rfqId || eligible[0]?.rfqId || '' })
      setForm(emptyReview()); setPage(1); setAttempt(a => a + 1)
    } catch { setError(t.failed) } finally { setBusy(false) }
  }
  async function photo(file?: File) {
    if (!file || busy || form.photos.length >= 4) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) { setError(t.uploadHint); return }
    setBusy(true); setError('')
    try { const asset = await productExperienceApi.upload(file, 'image', productId); setForm(p => ({ ...p, photos: [...p.photos, asset.id] })) }
    catch { setError(t.failed) } finally { setBusy(false) }
  }
  async function reply(id: string) {
    if (busy) return
    setBusy(true); setError('')
    try { await productExperienceApi.reply(productId, id, replies[id] ?? ''); setAttempt(a => a + 1) }
    catch { setError(t.failed) } finally { setBusy(false) }
  }
  const score = (n: number | null) => n === null ? '—' : n.toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 })
  const ratings = [['quality', t.quality], ['delivery', t.deliveryScore], ['communication', t.communication]] as const
  return <section className="product-info-section product-reviews" id="product-reviews"><h2>{t.reviews}{data && data.totalCount > 0 && <span className="review-count">{data.totalCount}</span>}</h2>
    {loadError ? <div role="alert"><p>{loadError}</p><button className="catalog-secondary" onClick={() => setAttempt(a => a + 1)}>{t.retry}</button></div> : !data ? <p role="status">…</p> : <>
      {data.totalCount > 0 ? <div className="product-rating-summary"><div><strong>{score(data.average)}<small>/ 5</small></strong><span aria-hidden="true">{'★'.repeat(Math.round(data.average ?? 0))}{'☆'.repeat(5 - Math.round(data.average ?? 0))}</span><p>{data.totalCount} {t.reviews.toLowerCase()}</p></div><dl>{ratings.map(([key, label]) => <div key={key}><dt>{label}</dt><dd><meter min={0} max={5} value={data[key] ?? 0} aria-label={label} /><strong>{score(data[key])}</strong></dd></div>)}</dl></div>
        : <div className="product-empty-state"><OverviewIcon name="handshake" size={28} /><strong>{t.noReviews}</strong><p>{t.noReviewsHint}</p></div>}
      {data.items.map(review => <article className="product-review" key={review.id}><div className="review-heading"><strong>{review.buyerName}</strong><time dateTime={review.createdAt}>{new Date(review.createdAt).toLocaleDateString(locale)}</time></div><span className="review-verified"><OverviewIcon name="check" size={14} />{t.verifiedTrade}</span><dl className="review-category-scores">{ratings.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{review[key]}/5</dd></div>)}</dl><p className="review-comment">{review.comment}</p>
        {!!review.photos.length && <div className="review-photos">{review.photos.map((asset, i) => <a key={asset} href={productAssetUrl(productId, asset)} target="_blank" rel="noreferrer"><img src={productAssetUrl(productId, asset)} alt={`${t.reviewPhotos} ${i + 1}`} loading="lazy" /></a>)}</div>}
        {review.sellerReply ? <div className="review-reply"><strong>{t.reply}</strong><p>{review.sellerReply}</p></div> : canReply && <form className="product-review-form" onSubmit={e => { e.preventDefault(); void reply(review.id) }}><fieldset disabled={busy}><label htmlFor={`reply-${review.id}`}>{t.reply}</label><textarea id={`reply-${review.id}`} data-field-size="text" value={replies[review.id] ?? ''} onChange={e => setReplies(p => ({ ...p, [review.id]: e.target.value }))} minLength={3} maxLength={1000} required rows={2} /><button className="catalog-secondary" type="submit">{t.replyAction}</button></fieldset></form>}
      </article>)}
      {data.totalPages > 1 && <nav className="review-pagination" aria-label={t.reviews}><button className="catalog-secondary" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>{t.previous}</button><span>{page}/{data.totalPages}</span><button className="catalog-secondary" disabled={page >= data.totalPages} onClick={() => setPage(p => p + 1)}>{t.next}</button></nav>}
    </>}
    <p className="catalog-price-notice">{t.reviewHint}</p>
    {permissionError && <p role="alert">{permissionError} <button className="catalog-secondary" onClick={() => setAttempt(a => a + 1)}>{t.retry}</button></p>}
    {!!eligible.length && <form className="product-review-form" onSubmit={e => { void submit(e) }}><fieldset disabled={busy}><legend>{t.writeReview}</legend><label htmlFor="review-rfq">{t.transaction}</label><select id="review-rfq" data-field-size="standard" value={form.rfqId || eligible[0].rfqId} onChange={e => setForm(p => ({ ...p, rfqId: e.target.value }))}>{eligible.map(e => <option key={e.rfqId} value={e.rfqId}>{e.subject}</option>)}</select>
      {ratings.map(([key, label]) => <label key={key} className="review-score-input">{label}<select data-field-size="short" value={form[key]} onChange={e => setForm(p => ({ ...p, [key]: Number(e.target.value) }))} required><option value={0} disabled>— / 5</option>{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n} / 5</option>)}</select></label>)}
      <label htmlFor="review-comment">{t.comment}</label><textarea id="review-comment" data-field-size="text" required minLength={10} maxLength={2000} rows={4} value={form.comment} onChange={e => setForm(p => ({ ...p, comment: e.target.value }))} />
      {form.photos.length < 4 && <label>{t.reviewPhotos}<input type="file" data-field-size="standard" accept="image/png,image/jpeg,image/webp" onChange={e => { void photo(e.target.files?.[0]); e.target.value = '' }} /></label>}
      {!!form.photos.length && <div className="review-photo-list">{form.photos.map((id, i) => <button className="catalog-secondary" key={id} type="button" aria-label={`${t.remove} ${i + 1}`} onClick={() => setForm(p => ({ ...p, photos: p.photos.filter(x => x !== id) }))}>{t.media} {i + 1}<OverviewIcon name="close" size={14} /></button>)}</div>}
      <button className="button" type="submit">{busy ? t.saving : t.send}</button>
    </fieldset></form>}
    {error && <p className="field-error" role="alert">{error}</p>}
  </section>
}
