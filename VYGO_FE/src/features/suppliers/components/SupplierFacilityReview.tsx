import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { Supplier, SupplierTrustReport } from '../api/suppliersApi'
import { reviewedFacilities, trustDate } from '../model/trustPresentation'
import type { StorefrontPhoto } from '../model/storefrontContent'
import YouTubeVideo from './YouTubeVideo'

function PhotoViewer({
  photos,
  initial,
  onClose,
}: {
  photos: StorefrontPhoto[]
  initial: number
  onClose: () => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [index, setIndex] = useState(initial)
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const photo = photos[index]
  useLayoutEffect(() => {
    const element = dialog.current!
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    element.showModal()
    return () => {
      element.close()
      document.body.style.overflow = previous
    }
  }, [])
  return (
    <dialog
      ref={dialog}
      className="facility-photo-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') {
          event.preventDefault()
          setIndex((value) => (value + 1) % photos.length)
        }
        if (event.key === 'ArrowLeft') {
          event.preventDefault()
          setIndex((value) => (value - 1 + photos.length) % photos.length)
        }
      }}
    >
      <header>
        <div>
          <strong id={titleId}>{vi ? 'Ảnh do doanh nghiệp cung cấp' : 'Seller-provided photo'}</strong>
          <span>
            {index + 1} / {photos.length}
          </span>
        </div>
        <button type="button" autoFocus onClick={onClose} aria-label={vi ? 'Đóng ảnh' : 'Close photo'}>
          <OverviewIcon name="close" size={21} />
        </button>
      </header>
      <img src={photo.dataUrl} alt={photo.caption || (vi ? 'Ảnh do doanh nghiệp cung cấp' : 'Seller-provided photo')} />
      <footer>
        <p>
          {[photo.caption, photo.location, photo.takenOn ? trustDate(photo.takenOn, locale) : '']
            .filter(Boolean)
            .join(' · ')}
        </p>
        {photos.length > 1 && (
          <div>
            <button
              type="button"
              onClick={() => setIndex((value) => (value - 1 + photos.length) % photos.length)}
              aria-label={vi ? 'Ảnh trước' : 'Previous photo'}
            >
              <OverviewIcon name="arrow" size={18} className="facility-photo-previous" />
            </button>
            <button
              type="button"
              onClick={() => setIndex((value) => (value + 1) % photos.length)}
              aria-label={vi ? 'Ảnh tiếp theo' : 'Next photo'}
            >
              <OverviewIcon name="arrow" size={18} />
            </button>
          </div>
        )}
      </footer>
    </dialog>
  )
}

export default function SupplierFacilityReview({
  profile,
  report,
  headingId,
}: {
  profile: Supplier
  report: SupplierTrustReport | null | undefined
  headingId: string
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const facilities = reviewedFacilities(report?.checks ?? [])
  const storefront = profile.storefront
  const photos = storefront?.gallery ?? []
  const [mediaOpen, setMediaOpen] = useState(false)
  const [selectedPhoto, setSelectedPhoto] = useState<number | null>(null)
  const videoCount = Number(!!storefront?.youtubeUrl) + Number(!!storefront?.videoAssetId)
  const sectionId = useId()
  return (
    <section className="facility-review" id={`${headingId}-facilities`} tabIndex={-1} aria-labelledby={sectionId}>
      <div className="trust-report-section-heading">
        <div>
          <span className="assessment-eyebrow">
            {vi ? 'CƠ SỞ & PHẠM VI SẢN XUẤT' : 'FACILITIES & PRODUCTION SCOPE'}
          </span>
          <h3 id={sectionId}>{vi ? '2. Cơ sở & hình ảnh' : '2. Facilities & media'}</h3>
        </div>
        <OverviewIcon name="briefcase" size={23} />
      </div>
      {facilities.length > 0 ? (
        <div className="facility-records">
          {facilities.map((facility, index) => (
            <article key={`${facility.subject}-${facility.address}`} className="facility-record">
              <header>
                <span className="facility-number">{String(index + 1).padStart(2, '0')}</span>
                <div>
                  <h4>{facility.address}</h4>
                  <p>{facility.subject}</p>
                </div>
                <span className="trust-source is-reviewed">{vi ? 'Theo hồ sơ đối chiếu' : 'In reviewed records'}</span>
              </header>
              <div className="facility-sources">
                {facility.checks.map(({ check, index: checkIndex }) => (
                  <div key={checkIndex}>
                    <p>{check.scope || (vi ? 'Chưa công bố phạm vi chi tiết.' : 'Detailed scope not published.')}</p>
                    <button
                      type="button"
                      className="facility-source-link"
                      onClick={() => {
                        const target = document.getElementById(`${headingId}-check-${checkIndex}`)
                        if (target instanceof HTMLDetailsElement) target.open = true
                        target?.focus({ preventScroll: true })
                        target?.scrollIntoView({
                          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                            ? 'instant'
                            : 'smooth',
                          block: 'start',
                        })
                      }}
                    >
                      <OverviewIcon name="award" size={15} />
                      <span>{[check.name, check.certificateNumber].filter(Boolean).join(' · ')}</span>
                      <OverviewIcon name="arrow" size={14} />
                    </button>
                    <small>
                      {vi ? 'Đối chiếu' : 'Reviewed'} {trustDate(check.reviewedAt, locale)} ·{' '}
                      {vi ? 'Hiệu lực đến' : 'Valid until'} {trustDate(check.validUntil, locale)}
                    </small>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="facility-empty">
          {vi
            ? 'Chưa có địa chỉ cơ sở được công bố trong các kết quả đối chiếu. Thông tin và hình ảnh bên dưới do doanh nghiệp cung cấp.'
            : 'No site address is published in the reviewed results. Information and images below are supplied by the seller.'}
        </p>
      )}
      {facilities.length > 0 && (
        <p className="facility-review-context">
          {vi
            ? 'Địa chỉ và phạm vi trên được ghi nhận từ chứng nhận đã đối chiếu. Đây không phải kết luận đã kiểm tra thực địa hoặc đã xác minh các ảnh/video bên dưới.'
            : 'The addresses and scope above come from reviewed certificate records. They do not establish an on-site inspection or verification of the photos and videos below.'}
        </p>
      )}
      <details className="facility-media" onToggle={(event) => setMediaOpen(event.currentTarget.open)}>
        <summary>
          <span className="facility-media-symbol">
            <OverviewIcon name="eye" size={22} />
          </span>
          <span>
            <strong>{vi ? 'Thông tin & hình ảnh doanh nghiệp' : 'Business information & media'}</strong>
            <small>
              {photos.length || videoCount
                ? `${photos.length} ${vi ? 'ảnh' : 'photos'} · ${videoCount} video`
                : vi
                  ? 'Xem thông tin doanh nghiệp cung cấp'
                  : 'View information supplied by the seller'}
            </small>
          </span>
          <span className="trust-source">{vi ? 'Tự khai' : 'Self-declared'}</span>
          <OverviewIcon name="chevron" size={17} />
        </summary>
        {mediaOpen && (
          <div className="facility-media-body">
            <p className="facility-media-notice">
              {vi
                ? 'Ảnh, video và mô tả do Seller cung cấp; chưa được xác minh riêng hoặc gắn với một cơ sở trong kết quả đối chiếu.'
                : 'Photos, videos and descriptions are provided by the seller; they have not been independently verified or linked to a site in the reviewed results.'}
            </p>
            {storefront?.facilities && (
              <div className="facility-declared-description">
                <h4>{vi ? 'Cơ sở vật chất được giới thiệu' : 'Declared facilities'}</h4>
                <p>{storefront.facilities}</p>
              </div>
            )}
            {storefront?.growingRegions && (
              <div className="facility-declared-description">
                <h4>{vi ? 'Vùng nguyên liệu được giới thiệu' : 'Declared growing regions'}</h4>
                <p>{storefront.growingRegions}</p>
              </div>
            )}
            {photos.length > 0 && (
              <div className="facility-media-gallery">
                {photos.map((photo, index) => (
                  <button
                    type="button"
                    key={index}
                    onClick={() => setSelectedPhoto(index)}
                    aria-label={`${vi ? 'Mở ảnh' : 'View photo'} ${index + 1}${photo.caption ? `: ${photo.caption}` : ''}`}
                  >
                    <img
                      src={photo.dataUrl}
                      alt={photo.caption || (vi ? 'Ảnh doanh nghiệp' : 'Business photo')}
                      loading="lazy"
                    />
                    <span>
                      {photo.caption || (vi ? `Ảnh ${index + 1}` : `Photo ${index + 1}`)}
                      {photo.location && <small>{photo.location}</small>}
                    </span>
                    <span className="facility-photo-expand" aria-hidden="true">
                      <OverviewIcon name="expand" size={15} />
                    </span>
                  </button>
                ))}
              </div>
            )}
            {videoCount > 0 && (
              <div className="facility-media-videos">
                {storefront?.youtubeUrl && (
                  <YouTubeVideo
                    url={storefront.youtubeUrl}
                    title={vi ? 'Video do doanh nghiệp cung cấp' : 'Seller-provided video'}
                    preview
                  />
                )}
                {storefront?.videoAssetId && (
                  <video
                    src={`${(import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')}/api/v1/suppliers/${encodeURIComponent(profile.id)}/video?v=${encodeURIComponent(storefront.videoAssetId)}`}
                    controls
                    playsInline
                    preload="none"
                    aria-label={vi ? 'Video do doanh nghiệp cung cấp' : 'Seller-provided video'}
                  />
                )}
              </div>
            )}
            {!photos.length && !videoCount && !storefront?.facilities && !storefront?.growingRegions && (
              <p>
                {vi
                  ? 'Doanh nghiệp chưa bổ sung thông tin hoặc ảnh/video cơ sở.'
                  : 'The supplier has not added facility information or media.'}
              </p>
            )}
          </div>
        )}
      </details>
      {selectedPhoto !== null && (
        <PhotoViewer photos={photos} initial={selectedPhoto} onClose={() => setSelectedPhoto(null)} />
      )}
    </section>
  )
}
