import { useRef } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { OwnProfile, SaveProfile } from '../api/suppliersApi'
import type { supplierMessages } from '../i18n/supplierMessages'
import type { StorefrontContent } from '../model/storefrontContent'

type Props = {
  form: SaveProfile
  content: StorefrontContent
  status: OwnProfile['status'] | undefined
  completion: number
  disabled: boolean
  processingAvatar: boolean
  onSelectAvatar: (file?: File) => void
  vi: boolean
  t: (typeof supplierMessages)['vi']
}

/** Editorial storefront banner with live name, tagline, completion and the company photo picker. */
export default function SellerProfileHero({
  form,
  content,
  status,
  completion,
  disabled,
  processingAvatar,
  onSelectAvatar,
  vi,
  t,
}: Props) {
  const avatarInput = useRef<HTMLInputElement>(null)
  return (
    <div className={`sp-storefront-intro sp-theme-${content.theme}`}>
      <div className="sp-editorial-hero">
        <svg
          className="sp-landscape-lines"
          viewBox="0 0 1200 520"
          preserveAspectRatio="none"
          fill="none"
          aria-hidden="true"
        >
          <path d="M-80 410C120 210 235 540 510 365S865 130 1300 285" />
          <path d="M-80 430C120 230 235 560 510 385S865 150 1300 305" />
          <path d="M-80 450C120 250 235 580 510 405S865 170 1300 325" />
          <circle cx="970" cy="126" r="94" />
        </svg>
        <div className="sp-storefront-identity">
          <span className="sp-eyebrow">{vi ? 'GIAN HÀNG CỦA BẠN' : 'YOUR STOREFRONT'}</span>
          <h2>{form.displayName.trim() || (vi ? 'Tên gian hàng của bạn' : 'Your storefront name')}</h2>
          <p className="sp-editorial-meta">
            <span>{t[form.sellerType]}</span>
            {form.province.trim() && (
              <>
                <span aria-hidden="true">/</span>
                <OverviewIcon name="pin" size={13} />
                <span>{form.province}</span>
              </>
            )}
          </p>
          <p className="sp-tagline">
            {content.tagline || (vi ? 'Được vun trồng bằng sự tận tâm.' : 'Cultivated with care.')}
          </p>
          <div className="sp-storefront-toolbar">
            <div className="sp-summary-status">
              <span className={`profile-status ${status === 'Published' ? 'published' : ''}`}>
                <span className="sp-status-dot" />
                {status === 'Published' ? t.published : status === 'Suspended' ? t.suspended : t.draft}
              </span>
              <span>
                {vi ? 'Thông tin đã hoàn thiện' : 'Information completed'} <strong>{completion}%</strong>
              </span>
              <progress
                className="sp-summary-progress"
                value={completion}
                max={100}
                aria-label={vi ? 'Mức độ hoàn thiện thông tin gian hàng' : 'Storefront information completed'}
              />
            </div>
          </div>
        </div>
        <div className="sp-storefront-cover sp-storefront-cover-illustrated">
          <img src="/images/connection/rice-watercolor.png" alt="" />
        </div>
        <div className="sp-avatar-editor">
          <input
            ref={avatarInput}
            className="sp-avatar-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={vi ? 'Chọn ảnh đại diện công ty' : 'Choose company photo'}
            disabled={disabled}
            onChange={(event) => {
              onSelectAvatar(event.target.files?.[0])
              event.target.value = ''
            }}
          />
          <button
            type="button"
            className="sp-storefront-mark"
            aria-label={vi ? 'Chọn hoặc đổi ảnh đại diện công ty' : 'Choose or change company photo'}
            aria-busy={processingAvatar}
            disabled={disabled}
            onClick={() => avatarInput.current?.click()}
          >
            {form.avatarDataUrl ? (
              <img src={form.avatarDataUrl} alt={vi ? 'Ảnh đại diện công ty' : 'Company photo'} />
            ) : (
              <OverviewIcon name="sprout" size={30} />
            )}
            <span className="sp-avatar-edit">
              <OverviewIcon name="edit" size={12} />
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
