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
import { StorefrontPhotos } from '../components/StorefrontSections'
import {
  SellerContactPanel,
  SellerGeneralPanel,
  SellerMarketsPanel,
  SellerSupplyPanel,
} from '../components/SellerProfilePanels'
import SellerProfileHero from '../components/SellerProfileHero'
import StorefrontVideo from '../components/StorefrontVideo'
import { productExperienceApi } from '../../catalog/model/productContent'
import { defaultSupportedLanguages } from '../components/StorefrontLanguageLookup'
import {
  PROFILE_PANEL,
  completionPercent,
  profileErrorText,
  validateSellerProfile,
  valuesFrom,
} from '../model/sellerProfileForm'
import { companyAvatarDataUrl, isAcceptedAvatar } from '../model/companyAvatar'

const MAX_VIDEO_BYTES = 25 * 1024 * 1024
const MAX_GALLERY_IMAGES = 6

const profilePanels = [
  { id: PROFILE_PANEL.general, vi: 'Thông tin chung', en: 'Overview' },
  { id: PROFILE_PANEL.contact, vi: 'Liên hệ', en: 'Contact' },
  { id: PROFILE_PANEL.media, vi: 'Ảnh & video', en: 'Photos & video' },
  { id: PROFILE_PANEL.supply, vi: 'Cung ứng', en: 'Supply' },
  { id: PROFILE_PANEL.markets, vi: 'Thị trường & hợp tác', en: 'Markets & terms' },
]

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
  const [activePanel, setActivePanel] = useState<number>(PROFILE_PANEL.general)
  const [processingAvatar, setProcessingAvatar] = useState(false)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [processingMedia, setProcessingMedia] = useState(false)
  const [mediaError, setMediaError] = useState<string | null>(null)
  const content = form.storefront ?? emptyStorefront()
  const setContent = (next: StorefrontContent) =>
    update('storefront', next, next.taxId !== content.taxId ? 'taxId' : 'storefront')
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
  function update<Key extends keyof SaveProfile>(field: Key, value: SaveProfile[Key], errorField: string = field) {
    setForm((current) => ({ ...current, [field]: value }))
    setSaved(false)
    setErrors((current) => {
      const next = { ...current }
      delete next[errorField]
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
      if (issue.panel === PROFILE_PANEL.general && fieldErrors.taxId) {
        requestAnimationFrame(() => document.getElementById('storefront-taxId')?.focus())
      }
      return
    }
    setSaving(true)
    try {
      const result = await suppliersApi.save(
        { ...form, storefront: { ...content, taxId: content.taxId.trim() } },
        own !== null,
      )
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
  const completion = completionPercent(form, content)
  const locked = saving || processingAvatar || processingMedia || own?.status === 'Suspended'
  const panelProps = { form, errors, errorText, update, vi, t }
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
              {vi ? 'Xem hồ sơ công khai' : 'View public profile'}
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
          aria-label={vi ? 'Các mục trong hồ sơ' : 'Profile sections'}
        >
          {profilePanels.map(({ id, ...labels }) => (
            <button
              key={id}
              type="button"
              aria-pressed={activePanel === id}
              aria-controls={`sp-panel-${id}`}
              onClick={() => setActivePanel(id)}
            >
              {labels[locale]}
            </button>
          ))}
        </div>
        <fieldset disabled={locked} className="form-fields">
          <SellerGeneralPanel
            {...panelProps}
            hidden={activePanel !== PROFILE_PANEL.general}
            locale={locale}
            content={content}
            onContentChange={setContent}
          />
          <SellerContactPanel
            hidden={activePanel !== PROFILE_PANEL.contact}
            vi={vi}
            content={content}
            onContentChange={setContent}
          />
          <section
            id={`sp-panel-${PROFILE_PANEL.media}`}
            className="sp-section"
            hidden={activePanel !== PROFILE_PANEL.media}
            aria-labelledby="sp-media-title"
          >
            <header className="sp-section-heading">
              <h2 id="sp-media-title">{vi ? 'Ảnh và video giới thiệu' : 'Profile photos and video'}</h2>
            </header>
            <StorefrontPhotos
              content={content}
              onChange={setContent}
              vi={vi}
              busy={processingMedia}
              onUpload={(file, target) => {
                void uploadMedia(file, target)
              }}
            />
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
          </section>
          <SellerSupplyPanel
            {...panelProps}
            hidden={activePanel !== PROFILE_PANEL.supply}
            locale={locale}
            filters={filters}
            onToggle={toggle}
            content={content}
            onContentChange={setContent}
          />
          <SellerMarketsPanel
            {...panelProps}
            hidden={activePanel !== PROFILE_PANEL.markets}
            locale={locale}
            filters={filters}
            onToggle={toggle}
            content={content}
            onContentChange={setContent}
          />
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
    </section>
  )
}
