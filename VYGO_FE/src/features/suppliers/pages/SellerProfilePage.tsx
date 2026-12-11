import '../../../shared/styles/page-titles.css'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { supplierMessages } from '../i18n/supplierMessages'
import { useAuth } from '../../auth/providers/AuthProvider'
import { ApiError } from '../../../shared/api/client'
import { suppliersApi } from '../api/suppliersApi'
import type { OwnProfile, SaveProfile, SupplierFilters } from '../api/suppliersApi'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import '../styles/suppliers.css'
import '../styles/seller-profile.css'
import '../styles/storefront.css'
import { emptyStorefront, storefrontImage } from '../model/storefrontContent'
import type { StorefrontContent } from '../model/storefrontContent'
import { StorefrontDecoration, StorefrontFields, StorefrontCertificates } from '../components/StorefrontSections'
import { SellerIdentityPanel, SellerMarketsPanel, SellerStoryPanel } from '../components/SellerProfilePanels'
import SellerProfileHero from '../components/SellerProfileHero'
import SellerProfileCompletion from '../components/SellerProfileCompletion'
import StorefrontVideo from '../components/StorefrontVideo'
import StorefrontPreview from '../components/StorefrontPreview'
import { productExperienceApi } from '../../catalog/model/productContent'
import StorefrontEvidenceEditor from '../components/StorefrontEvidenceEditor'
import { defaultSupportedLanguages } from '../components/StorefrontLanguageLookup'
import {
  completionPercent,
  profileErrorText,
  profileMilestones,
  validateSellerProfile,
  valuesFrom,
} from '../model/sellerProfileForm'
import { companyAvatarDataUrl, isAcceptedAvatar } from '../model/companyAvatar'

const MAX_VIDEO_BYTES = 25 * 1024 * 1024
const MAX_GALLERY_IMAGES = 6

export default function SellerProfilePage() {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const t = supplierMessages[locale]
  const { user } = useAuth()
  const [own, setOwn] = useState<OwnProfile | null>(null)
  const [filters, setFilters] = useState<SupplierFilters | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [form, setForm] = useState<SaveProfile>({
    displayName: user?.companyName || user?.displayName || '',
    sellerType: 'Company',
    province: '',
    descriptionVi: '',
    descriptionEn: '',
    monthlyCapacityTons: null,
    categories: [],
    markets: ['VN'],
    isPublished: false,
    storefront: { ...emptyStorefront(), languages: defaultSupportedLanguages },
  })
  const [activePanel, setActivePanel] = useState(3)
  const [processingAvatar, setProcessingAvatar] = useState(false)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [processingMedia, setProcessingMedia] = useState(false)
  const [mediaError, setMediaError] = useState<string | null>(null)
  const content = form.storefront ?? emptyStorefront()
  const setContent = (next: StorefrontContent) => update('storefront', next)
  async function uploadVideo(file: File) {
    if (processingMedia || !own) return
    setMediaError(null)
    if (
      (!file.type && !/\.mp4$/i.test(file.name)) ||
      (file.type && file.type !== 'video/mp4') ||
      !file.size ||
      file.size > MAX_VIDEO_BYTES
    ) {
      setMediaError(vi ? 'Chọn video MP4, tối đa 25 MB.' : 'Choose an MP4 video up to 25 MB.')
      return
    }
    setProcessingMedia(true)
    try {
      const asset = await productExperienceApi.upload(file, 'video')
      setForm((current) => ({
        ...current,
        storefront: { ...(current.storefront ?? emptyStorefront()), videoAssetId: asset.id, youtubeUrl: null },
      }))
      setSaved(false)
    } catch (error) {
      setMediaError(
        error instanceof ApiError && error.code === 'PRODUCT_ASSET_INVALID'
          ? vi
            ? 'Video không hợp lệ. Chọn tệp MP4 tối đa 25 MB.'
            : 'Invalid video. Choose an MP4 file up to 25 MB.'
          : vi
            ? 'Chưa tải được video. Vui lòng thử lại.'
            : 'Could not upload the video. Please try again.',
      )
    } finally {
      setProcessingMedia(false)
    }
  }
  async function uploadMedia(file: File, target: 'cover' | 'gallery') {
    if (processingMedia) return
    setProcessingMedia(true)
    setMediaError(null)
    try {
      const dataUrl = await storefrontImage(file)
      setForm((current) => {
        const previous = current.storefront ?? emptyStorefront()
        return {
          ...current,
          storefront:
            target === 'cover'
              ? { ...previous, coverDataUrl: dataUrl }
              : { ...previous, gallery: [...previous.gallery, { dataUrl, caption: '' }].slice(0, MAX_GALLERY_IMAGES) },
        }
      })
      setSaved(false)
    } catch {
      setMediaError(
        vi
          ? 'Không đọc được ảnh. Chọn JPG, PNG hoặc WebP tối đa 5 MB và 25 triệu điểm ảnh.'
          : 'Unable to read image. Choose JPG, PNG or WebP up to 5 MB and 25 megapixels.',
      )
    } finally {
      setProcessingMedia(false)
    }
  }
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setLoadError(false)
    setSaved(false)
    setFailure(null)
    setErrors({})
    const profile = suppliersApi.own(controller.signal).catch((error) => {
      if (error instanceof ApiError && error.status === 404) return null
      throw error
    })
    void Promise.all([profile, suppliersApi.filters(controller.signal)])
      .then(([profile, metadata]) => {
        setOwn(profile)
        setFilters(metadata)
        if (profile) {
          const values = valuesFrom(profile, true)
          setForm(values)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [attempt])
  function update<Key extends keyof SaveProfile>(field: Key, value: SaveProfile[Key]) {
    setForm((current) => ({ ...current, [field]: value }))
    setSaved(false)
    setErrors((current) => {
      const next = { ...current }
      delete next[field]
      return next
    })
  }
  function toggle(field: 'categories' | 'markets', code: string) {
    update(field, form[field].includes(code) ? form[field].filter((value) => value !== code) : [...form[field], code])
  }
  async function selectAvatar(file?: File) {
    if (!file) return
    setAvatarError(null)
    if (!isAcceptedAvatar(file)) {
      setAvatarError(vi ? 'Chọn ảnh JPG, PNG hoặc WebP, tối đa 5 MB.' : 'Choose a JPG, PNG or WebP image up to 5 MB.')
      return
    }
    setProcessingAvatar(true)
    try {
      update('avatarDataUrl', await companyAvatarDataUrl(file))
    } catch {
      setAvatarError(
        vi
          ? 'Không đọc được ảnh. Hãy chọn ảnh khác, tối đa 25 triệu điểm ảnh.'
          : 'Unable to read this image. Choose another image up to 25 megapixels.',
      )
    } finally {
      setProcessingAvatar(false)
    }
  }
  const errorText = (code: string) => profileErrorText(code, vi, t)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || processingAvatar || processingMedia) return
    const { fieldErrors, issue } = validateSellerProfile(form, content, new Date().toISOString().slice(0, 10))
    setErrors(fieldErrors)
    setFailure(null)
    setSaved(false)
    if (issue) {
      setActivePanel(issue.panel)
      if (issue.failure) setFailure(issue.failure)
      return
    }
    setSaving(true)
    try {
      const result = await suppliersApi.save(form, own !== null)
      setOwn(result)
      setForm(valuesFrom(result))
      setSaved(true)
    } catch (error) {
      if (error instanceof ApiError) {
        setFailure(error.code)
        setErrors(
          Object.fromEntries(
            Object.entries(error.errors).map(([key, codes]) => [key.charAt(0).toLowerCase() + key.slice(1), codes[0]]),
          ),
        )
      } else setFailure('NETWORK_ERROR')
    } finally {
      setSaving(false)
    }
  }
  const milestones = profileMilestones(form, content, vi)
  const completion = completionPercent(milestones)
  const locked = saving || processingAvatar || processingMedia || own?.status === 'Suspended'
  const panelProps = { form, errors, errorText, update, vi, t }
  const selectedCategories = filters?.categories.filter((category) => form.categories.includes(category.code)) ?? []
  const selectedMarkets = filters?.markets.filter((market) => form.markets.includes(market.code)) ?? []
  if (loading)
    return (
      <div className="page-message" role="status">
        {t.loading}
      </div>
    )
  if (loadError)
    return (
      <div className="page-message" role="alert">
        <p>{t.loadProfileError}</p>
        <button className="button" onClick={() => setAttempt((value) => value + 1)}>
          {t.retry}
        </button>
      </div>
    )
  return (
    <section className={`seller-profile-editor sp-editor sp-theme-${content.theme}`}>
      <header className="sp-heading">
        <div>
          <h1 className="workspace-page-title">
            <OverviewIcon name="briefcase" size={22} />
            {t.profileTitle}
          </h1>
        </div>
        <div className="sp-heading-actions">
          {own?.status === 'Published' && (
            <Link to={`/suppliers/${own.profile.id}`}>
              <OverviewIcon name="eye" size={16} />
              {vi ? 'Xem gian hàng công khai' : 'View public storefront'}
              <OverviewIcon name="arrow" size={15} />
            </Link>
          )}
          <button className="button" type="submit" form="storefront-form" disabled={locked}>
            {saving ? t.saving : t.save}
          </button>
        </div>
      </header>
      <SellerProfileHero
        form={form}
        content={content}
        status={own?.status}
        completion={completion}
        disabled={locked}
        processingAvatar={processingAvatar}
        onSelectAvatar={(file) => {
          void selectAvatar(file)
        }}
        vi={vi}
        t={t}
      />
      {mediaError && <ToastNotice variant="error">{mediaError}</ToastNotice>}
      {avatarError && <ToastNotice variant="error">{avatarError}</ToastNotice>}
      {saved && (
        <ToastNotice variant="success">
          <OverviewIcon name="check" size={18} />
          {t.saved}
        </ToastNotice>
      )}
      {failure && (
        <ToastNotice variant="error">
          {failure === 'NETWORK_ERROR' ? t.errorText : errorText(failure)}
          {['PROFILE_CHANGED', 'PROFILE_EXISTS', 'VERSION_REQUIRED'].includes(failure) && (
            <button type="button" className="text-link" onClick={() => setAttempt((value) => value + 1)}>
              {t.loadLatest}
            </button>
          )}
        </ToastNotice>
      )}
      {own?.status === 'Suspended' && (
        <p className="error-banner" role="status">
          {t.PROFILE_SUSPENDED}
        </p>
      )}
      <div className="sp-layout">
        <form
          id="storefront-form"
          className="profile-editor-form"
          onSubmit={(event) => {
            void submit(event)
          }}
          noValidate
        >
          <div
            className="sp-panel-navigation"
            role="group"
            aria-label={vi ? 'Nhóm thông tin gian hàng' : 'Storefront sections'}
          >
            {[
              { id: 3, label: vi ? 'Trang trí' : 'Design' },
              { id: 0, label: vi ? 'Thông tin' : 'Identity' },
              { id: 1, label: vi ? 'Câu chuyện' : 'Story' },
              { id: 4, label: vi ? 'Cung ứng' : 'Supply' },
              { id: 5, label: vi ? 'Chứng nhận' : 'Credentials' },
              { id: 2, label: vi ? 'Hợp tác' : 'Trade' },
            ].map(({ label, id: index }) => (
              <button
                key={index}
                type="button"
                aria-pressed={activePanel === index}
                aria-controls={`sp-panel-${index}`}
                onClick={() => setActivePanel(index)}
              >
                {label}
              </button>
            ))}
          </div>
          <fieldset disabled={locked} className="form-fields">
            <SellerIdentityPanel
              {...panelProps}
              hidden={activePanel !== 0}
              content={content}
              onContentChange={setContent}
              video={
                <StorefrontVideo
                  assetId={content.videoAssetId}
                  youtubeUrl={content.youtubeUrl}
                  onYoutubeChange={(url) =>
                    setContent({
                      ...content,
                      youtubeUrl: url || null,
                      videoAssetId: url.trim() ? null : content.videoAssetId,
                    })
                  }
                  vi={vi}
                  busy={processingMedia}
                  canUpload={own !== null}
                  onUpload={(file) => {
                    void uploadVideo(file)
                  }}
                  onRemove={() => {
                    setContent({ ...content, videoAssetId: null, youtubeUrl: null })
                    setMediaError(null)
                  }}
                />
              }
            />
            <SellerStoryPanel {...panelProps} hidden={activePanel !== 1} locale={locale} />
            <SellerMarketsPanel
              {...panelProps}
              hidden={activePanel !== 2}
              locale={locale}
              filters={filters}
              onToggle={toggle}
              content={content}
              onContentChange={setContent}
            />
            <section
              id="sp-panel-3"
              className="sp-section"
              hidden={activePanel !== 3}
              aria-label={vi ? 'Trang trí gian hàng' : 'Storefront design'}
            >
              <StorefrontDecoration
                content={content}
                onChange={setContent}
                vi={vi}
                busy={processingMedia}
                onUpload={(file, target) => {
                  void uploadMedia(file, target)
                }}
              />
              <StorefrontEvidenceEditor content={content} vi={vi} onChange={setContent} group="media" />
            </section>
            <section
              id="sp-panel-4"
              className="sp-section"
              hidden={activePanel !== 4}
              aria-labelledby="sp-supply-title"
            >
              <header className="sp-section-heading">
                <span>04</span>
                <div>
                  <h2 id="sp-supply-title">{vi ? 'Từ vùng trồng đến đơn hàng' : 'From growing region to order'}</h2>
                  <p>
                    {vi
                      ? 'Giúp đối tác hình dung khả năng đáp ứng của bạn.'
                      : 'Help partners understand your supply capabilities.'}
                  </p>
                </div>
                <OverviewIcon name="box" size={22} />
              </header>
              <StorefrontFields content={content} onChange={setContent} vi={vi} group="supply" />
              <StorefrontEvidenceEditor content={content} vi={vi} onChange={setContent} group="supply" />
              <StorefrontEvidenceEditor content={content} vi={vi} onChange={setContent} group="experience" />
              <p className="sp-disclosure">
                {vi
                  ? 'Năng lực do người bán tự khai. Quy cách và số lượng tối thiểu được cập nhật riêng cho từng sản phẩm.'
                  : 'Capabilities are seller-declared. Specifications and minimum quantities are managed per product.'}
              </p>
              <Link className="sp-certificate-link" to="/seller/products">
                {vi ? 'Quản lý sản phẩm & quy cách' : 'Manage products & specifications'}
                <OverviewIcon name="arrow" size={16} />
              </Link>
            </section>
            <section
              id="sp-panel-5"
              className="sp-section"
              hidden={activePanel !== 5}
              aria-label={vi ? 'Chứng nhận & xác minh' : 'Certificates & verification'}
            >
              {activePanel === 5 && <StorefrontCertificates vi={vi} />}
              <StorefrontEvidenceEditor content={content} vi={vi} onChange={setContent} group="quality" />
            </section>
            <div className="profile-publish-option">
              <OverviewIcon name={form.isPublished ? 'globe' : 'eyeOff'} size={22} />
              <div>
                <label>
                  <input
                    type="checkbox"
                    name="publish"
                    checked={form.isPublished}
                    onChange={(event) => update('isPublished', event.target.checked)}
                  />
                  <strong>{t.publish}</strong>
                </label>
                <p>{t.publishHint}</p>
              </div>
            </div>
          </fieldset>
        </form>
        <aside
          className="sp-aside"
          aria-label={vi ? 'Xem trước và hoàn thiện hồ sơ' : 'Profile preview and completion'}
        >
          <StorefrontPreview
            form={form}
            content={content}
            trustLevel={own?.profile.trustLevel ?? 0}
            categories={selectedCategories}
            markets={selectedMarkets}
          />
          <SellerProfileCompletion milestones={milestones} completion={completion} onOpen={setActivePanel} vi={vi} />
          <div className="sp-trust-note">
            <OverviewIcon name="shield" size={23} />
            <div>
              <h2>{vi ? 'Niềm tin từ sự minh bạch' : 'Trust through transparency'}</h2>
              <p>
                {vi
                  ? 'Thông tin rõ ràng giúp người mua hiểu bạn hơn. Hoàn thiện xác minh để bổ sung bằng chứng cho hồ sơ.'
                  : 'Clear information helps buyers know you. Add supporting evidence through verification.'}
              </p>
              <Link to="/seller/verification">
                {vi ? 'Đến hồ sơ xác minh' : 'Go to verification'}
                <OverviewIcon name="arrow" size={15} />
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </section>
  )
}
