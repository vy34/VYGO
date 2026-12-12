import type { ReactNode } from 'react'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { Supplier } from '../api/suppliersApi'
import { emptyStorefront } from '../model/storefrontContent'
import YouTubeVideo from './YouTubeVideo'
import SupplierTrustContent from './SupplierTrustContent'

function Details({ rows }: { rows: [string, ReactNode][] }) {
  const filled = rows.filter(([, value]) => value !== null && value !== undefined && value !== '' && value !== false)
  return filled.length ? (
    <dl className="storefront-public-specs">
      {filled.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  ) : null
}

export default function PublicStorefrontSections({
  profile,
  contacts = false,
  section,
  showReviewedCertificates = true,
}: {
  profile: Supplier
  contacts?: boolean
  section?: 'about' | 'capacity' | 'experience' | 'verification' | 'contact'
  showReviewedCertificates?: boolean
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const c = { ...emptyStorefront(), ...profile.storefront }
  const safeWebsite = /^https?:\/\//i.test(c.website) ? c.website : ''
  if (contacts) {
    const contactDetails: [string, ReactNode][] = [
      [vi ? 'Điện thoại' : 'Phone', c.phone && <a href={`tel:${c.phone.replace(/[^+\d]/g, '')}`}>{c.phone}</a>],
      ['Email', c.email && <a href={`mailto:${c.email.trim()}`}>{c.email}</a>],
      [
        'Website',
        safeWebsite && (
          <a href={safeWebsite} target="_blank" rel="noopener noreferrer">
            {c.website}
            <OverviewIcon name="arrow" size={16} />
          </a>
        ),
      ],
      [vi ? 'Địa chỉ' : 'Address', c.address],
      [vi ? 'Giờ làm việc' : 'Business hours', c.workingHours],
    ]
    const filled = contactDetails.filter(([, value]) => !!value)
    return (
      <section className="sd-connect-layout" aria-label={vi ? 'Thông tin liên hệ' : 'Contact details'}>
        <div className="sd-contact-person">
          <span className="sd-contact-monogram" aria-hidden="true">
            {c.contactName.trim().charAt(0).toLocaleUpperCase(locale) || <OverviewIcon name="handshake" size={28} />}
          </span>
          <span className="sd-contact-label">{vi ? 'Đầu mối liên hệ' : 'Your contact'}</span>
          <h3>{c.contactName || profile.displayName}</h3>
          {c.contactTitle && <p>{c.contactTitle}</p>}
          {c.languages && (
            <div className="sd-contact-languages">
              <span>{vi ? 'Ngôn ngữ hỗ trợ' : 'Supported languages'}</span>
              <p>{c.languages}</p>
            </div>
          )}
        </div>
        <div className="sd-contact-channels">
          <h3>{vi ? 'Liên hệ trực tiếp' : 'Get in touch'}</h3>
          {filled.length ? (
            <dl>
              {filled.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="supplier-declaration">
              {vi
                ? 'Doanh nghiệp chưa cung cấp thông tin liên hệ trực tiếp.'
                : 'The supplier has not provided direct contact details.'}
            </p>
          )}
        </div>
      </section>
    )
  }
  return (
    <>
      {(!section || section === 'capacity') && <SupplierTrustContent profile={profile} section="capacity" />}
      {(!section || section === 'experience') && <SupplierTrustContent profile={profile} section="experience" />}
      {(!section || section === 'verification') && <SupplierTrustContent profile={profile} section="quality" />}
      {(!section || section === 'about') && (c.youtubeUrl || c.videoAssetId) && (
        <section className="supplier-detail-section sd-profile-section sd-media-section">
          <header className="sd-profile-heading">
            <span className="sd-profile-icon">
              <OverviewIcon name="eye" size={19} />
            </span>
            <h2>{vi ? 'Video giới thiệu' : 'Introduction video'}</h2>
            <span className="trust-source">{vi ? 'Doanh nghiệp cung cấp' : 'Seller-provided'}</span>
          </header>
          <div className="sd-profile-videos">
            {c.youtubeUrl && (
              <YouTubeVideo url={c.youtubeUrl} title={vi ? 'Khám phá doanh nghiệp' : 'Discover the business'} preview />
            )}
            {c.videoAssetId && (
              <video
                className="storefront-video"
                src={`${(import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')}/api/v1/suppliers/${encodeURIComponent(profile.id)}/video?v=${encodeURIComponent(c.videoAssetId)}`}
                controls
                playsInline
                preload="metadata"
                aria-label={vi ? 'Video giới thiệu nhà cung cấp' : 'Supplier introduction video'}
              />
            )}
          </div>
          {c.videoContext && <p className="supplier-declaration">{c.videoContext}</p>}
          <p className="supplier-declaration">
            {vi
              ? 'Video do doanh nghiệp cung cấp, chưa được xác minh riêng hoặc xác nhận là video thẩm định cơ sở.'
              : 'Seller-provided video; not independently verified or established as facility inspection footage.'}
          </p>
        </section>
      )}
      {(!section || section === 'about') && c.gallery.length > 0 && (
        <section className="supplier-detail-section sd-profile-section sd-gallery-section">
          <header className="sd-profile-heading">
            <span className="sd-profile-icon">
              <OverviewIcon name="grid" size={19} />
            </span>
            <h2>{vi ? 'Hình ảnh doanh nghiệp' : 'Business photos'}</h2>
            <span className="sd-photo-count">
              {c.gallery.length} {vi ? 'ảnh' : 'photos'}
            </span>
            <span className="trust-source">{vi ? 'Doanh nghiệp cung cấp' : 'Seller-provided'}</span>
          </header>
          <p className="supplier-declaration">
            {vi
              ? 'Ảnh và mô tả do doanh nghiệp cung cấp, chưa được xác minh riêng; xem báo cáo đánh giá để biết địa chỉ và phạm vi đã đối chiếu.'
              : 'Photos and captions are supplied by the seller and have not been independently verified. See the assessment report for reviewed addresses and scope.'}
          </p>
          <div className="storefront-public-gallery">
            {c.gallery.map((photo, index) => (
              <figure key={index}>
                <img
                  src={photo.dataUrl}
                  alt={photo.caption || (vi ? `Ảnh thực tế ${index + 1}` : `Business photo ${index + 1}`)}
                  loading="lazy"
                />
                <figcaption>
                  {photo.caption && <strong>{photo.caption}</strong>}
                  {photo.takenOn && (
                    <time dateTime={photo.takenOn}>
                      {new Date(`${photo.takenOn}T00:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC' })}
                    </time>
                  )}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
      {(!section || section === 'capacity') &&
        (c.growingAreaHectares ||
          c.growingRegions ||
          c.harvestCalendar ||
          c.facilities ||
          c.packaging ||
          c.leadTime) && (
          <section className="supplier-detail-section sd-profile-section sd-capabilities-section">
            <header className="sd-profile-heading">
              <h2>{vi ? 'Năng lực cung ứng' : 'Supply capabilities'}</h2>
            </header>
            <Details
              rows={[
                [
                  vi ? 'Diện tích vùng trồng' : 'Growing area',
                  c.growingAreaHectares ? `${c.growingAreaHectares.toLocaleString(locale)} ha` : null,
                ],
                [vi ? 'Vùng nguyên liệu' : 'Growing regions', c.growingRegions],
                [vi ? 'Mùa vụ' : 'Harvest calendar', c.harvestCalendar],
                [vi ? 'Cơ sở vật chất' : 'Facilities', c.facilities],
                [vi ? 'Quy cách đóng gói' : 'Packaging', c.packaging],
                [vi ? 'Thời gian chuẩn bị hàng' : 'Order lead time', c.leadTime],
              ]}
            />
            <p className="supplier-declaration">
              <OverviewIcon name="document" size={14} />
              {vi ? 'Thông tin năng lực do người bán cung cấp.' : 'Capabilities are declared by the seller.'}
            </p>
          </section>
        )}
      {showReviewedCertificates && (!section || section === 'verification') && !!profile.certificates?.length && (
        <section className="supplier-detail-section">
          <h2>{vi ? 'Chứng nhận đã xác minh' : 'Verified certificates'}</h2>
          <p className="supplier-declaration">
            {vi
              ? 'Chứng nhận chỉ áp dụng cho cơ sở, hoạt động và sản phẩm trong phạm vi ghi nhận; không mặc định bao phủ mọi sản phẩm của doanh nghiệp.'
              : 'Certificates apply only to the stated facilities, activities and products; they do not automatically cover every product.'}
          </p>
          {profile.certificates.map((certificate, index) => (
            <article key={index} className="sp-evidence-card">
              <OverviewIcon name="award" size={27} />
              <div>
                <h3>{certificate.name}</h3>
                <span className="sp-evidence-status is-verified">{vi ? 'VYGO đã đối chiếu' : 'Reviewed by VYGO'}</span>
                <Details
                  rows={[
                    [vi ? 'Đơn vị cấp' : 'Issuer', certificate.issuer],
                    [vi ? 'Số chứng nhận' : 'Certificate number', certificate.number],
                    [vi ? 'Phạm vi' : 'Scope', certificate.scope],
                    [
                      vi ? 'Hạn theo nguồn đối chiếu' : 'Source expiry',
                      certificate.noExpiry ? (vi ? 'Không ghi ngày hết hạn' : 'No expiry stated') : certificate.expiry,
                    ],
                    [
                      vi ? 'Đối chiếu ngày' : 'Reviewed on',
                      certificate.checkedAt ? new Date(certificate.checkedAt).toLocaleDateString(locale) : null,
                    ],
                    [
                      vi ? 'Hiệu lực xác minh đến' : 'Verification valid until',
                      certificate.validUntil ? new Date(certificate.validUntil).toLocaleDateString(locale) : null,
                    ],
                  ]}
                />
              </div>
            </article>
          ))}
        </section>
      )}
      {(!section || section === 'contact') &&
        (c.delivery ||
          c.payment ||
          c.returns ||
          c.minimumOrder ||
          c.packaging ||
          c.leadTime ||
          c.offersInvoice ||
          c.offersContract) && (
          <section className="supplier-detail-section">
            <h2>{vi ? 'Chính sách hợp tác' : 'Trading with us'}</h2>
            <Details
              rows={[
                [vi ? 'Đơn tối thiểu' : 'Minimum order', c.minimumOrder],
                [vi ? 'Đóng gói' : 'Packaging', c.packaging],
                [vi ? 'Chuẩn bị hàng' : 'Lead time', c.leadTime],
                [vi ? 'Giao nhận' : 'Delivery', c.delivery],
                [vi ? 'Thanh toán' : 'Payment', c.payment],
                [vi ? 'Khiếu nại & đổi trả' : 'Claims & returns', c.returns],
                [vi ? 'Hóa đơn' : 'Invoices', c.offersInvoice ? (vi ? 'Có cung cấp' : 'Available') : null],
                [vi ? 'Hợp đồng' : 'Sales contracts', c.offersContract ? (vi ? 'Có cung cấp' : 'Available') : null],
              ]}
            />
            <p className="supplier-declaration">
              {vi
                ? 'Điều kiện cụ thể được hai bên xác nhận cho từng đơn hàng.'
                : 'Final terms are agreed by both parties for each order.'}
            </p>
          </section>
        )}
    </>
  )
}
