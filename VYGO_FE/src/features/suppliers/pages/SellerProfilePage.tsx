import '../../../shared/styles/page-titles.css'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { supplierMessages } from '../../../shared/i18n/supplierMessages'
import { useAuth } from '../../auth/providers/AuthProvider'
import { ApiError } from '../../../shared/api/client'
import { suppliersApi, tagName } from '../api/suppliersApi'
import type { OwnProfile, SaveProfile, SellerType, SupplierFilters } from '../api/suppliersApi'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import '../styles/suppliers.css'
import '../styles/seller-profile.css'
import '../styles/storefront.css'
import { emptyStorefront, storefrontImage } from '../model/storefrontContent'
import type { StorefrontContent } from '../model/storefrontContent'
import { StorefrontDecoration, StorefrontFields, StorefrontCertificates } from '../components/StorefrontSections'
import StorefrontVideo from '../components/StorefrontVideo'
import StorefrontPreview from '../components/StorefrontPreview'
import { productExperienceApi } from '../../catalog/model/productContent'
import { youtubeVideoId } from '../model/youtubeUrl'
import StorefrontEvidenceEditor from '../components/StorefrontEvidenceEditor'
import { publicWebUrl } from '../model/storefrontContent'
import { defaultSupportedLanguages } from '../components/StorefrontLanguageLookup'

const valuesFrom = (saved: OwnProfile, prefillLanguages = false): SaveProfile => ({
  avatarDataUrl: saved.profile.avatarDataUrl ?? null,
  storefront: {
    ...emptyStorefront(),
    ...saved.profile.storefront,
    languages: saved.profile.storefront?.languages?.trim() || (prefillLanguages ? defaultSupportedLanguages : ''),
  },
  displayName: saved.profile.displayName,
  sellerType: saved.profile.sellerType,
  province: saved.profile.province,
  descriptionVi: saved.profile.descriptionVi,
  descriptionEn: saved.profile.descriptionEn,
  monthlyCapacityTons: saved.profile.monthlyCapacityTons,
  categories: saved.profile.categories.map((x) => x.code),
  markets: saved.profile.markets.map((x) => x.code),
  isPublished: saved.status === 'Published',
  expectedVersion: saved.version,
})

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
  const avatarInput = useRef<HTMLInputElement>(null)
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
      file.size > 25 * 1024 * 1024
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
              : { ...previous, gallery: [...previous.gallery, { dataUrl, caption: '' }].slice(0, 6) },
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
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024 || !file.size) {
      setAvatarError(vi ? 'Chọn ảnh JPG, PNG hoặc WebP, tối đa 5 MB.' : 'Choose a JPG, PNG or WebP image up to 5 MB.')
      return
    }
    setProcessingAvatar(true)
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      try {
        if (bitmap.width * bitmap.height > 25_000_000) throw new Error('Image too large')
        const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(bitmap.width * scale))
        canvas.height = Math.max(1, Math.round(bitmap.height * scale))
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Canvas unavailable')
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, canvas.width, canvas.height)
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        update('avatarDataUrl', canvas.toDataURL('image/jpeg', 0.85))
      } finally {
        bitmap.close()
      }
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
  const errorText = (code: string) =>
    code === 'STOREFRONT_YOUTUBE_INVALID'
      ? vi
        ? 'Nhập link video YouTube hợp lệ.'
        : 'Enter a valid YouTube video link.'
      : code.startsWith('STOREFRONT')
        ? vi
          ? 'Kiểm tra các mục bắt buộc, công suất và ngày chứng từ (không ở tương lai). Website và liên kết bằng chứng cần bắt đầu bằng https:// hoặc http://, không kèm tài khoản/mật khẩu.'
          : 'Check required entries, capacity and evidence dates (not in the future). Websites and evidence links must use https:// or http:// without embedded credentials.'
        : code === 'AVATAR_INVALID'
          ? vi
            ? 'Ảnh đại diện không hợp lệ. Hãy chọn lại ảnh.'
            : 'Invalid company photo. Please choose another image.'
          : code === 'AVATAR_UNAVAILABLE'
            ? vi
              ? 'Chưa xử lý được ảnh đại diện. Vui lòng thử lại.'
              : 'Unable to process the company photo. Please try again.'
            : (t[code as keyof typeof t] ?? t.profileError)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || processingAvatar || processingMedia) return
    const validation: Record<string, string> = {}
    if (form.displayName.trim().length < 2) validation.displayName = 'NAME_LENGTH'
    if (form.province.trim().length < 2) validation.province = 'PROVINCE_REQUIRED'
    if (
      form.descriptionVi.trim().length < 20 ||
      form.descriptionVi.length > 2000 ||
      (form.descriptionEn?.length ?? 0) > 2000
    )
      validation.descriptionVi = 'DESCRIPTION_LENGTH'
    if (!form.categories.length) validation.categories = 'CATEGORY_REQUIRED'
    if (
      form.monthlyCapacityTons !== null &&
      (!Number.isFinite(form.monthlyCapacityTons) ||
        form.monthlyCapacityTons <= 0 ||
        form.monthlyCapacityTons > 1_000_000_000)
    )
      validation.monthlyCapacityTons = 'CAPACITY_INVALID'
    const invalidContent =
      (content.foundedYear !== null &&
        (!Number.isInteger(content.foundedYear) || content.foundedYear < 1800 || content.foundedYear > 2100)) ||
      (content.growingAreaHectares !== null &&
        (!Number.isFinite(content.growingAreaHectares) ||
          content.growingAreaHectares <= 0 ||
          content.growingAreaHectares > 1_000_000_000)) ||
      (!!content.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(content.email))
    let invalidWebsite = false
    if (content.website.trim()) {
      try {
        const url = new URL(content.website)
        invalidWebsite = !['https:', 'http:'].includes(url.protocol) || !!url.username || !!url.password
      } catch {
        invalidWebsite = true
      }
    }
    setErrors(validation)
    setFailure(null)
    setSaved(false)
    if (content.youtubeUrl?.trim() && !youtubeVideoId(content.youtubeUrl)) {
      setActivePanel(0)
      setFailure('STOREFRONT_YOUTUBE_INVALID')
      return
    }
    if (invalidContent || invalidWebsite) {
      setActivePanel(content.growingAreaHectares !== null && content.growingAreaHectares <= 0 ? 4 : 0)
      setFailure('STOREFRONT_INVALID')
      return
    }
    if (Object.keys(validation).length) {
      setActivePanel(
        validation.displayName || validation.province || validation.monthlyCapacityTons
          ? 0
          : validation.descriptionVi
            ? 1
            : 2,
      )
      return
    }
    const today = new Date().toISOString().slice(0, 10)
    if (!/^[0-9-]*$/.test(content.taxId)) {
      setActivePanel(0)
      setFailure('STOREFRONT_INVALID')
      return
    }
    if (
      content.capacities.some(
        (row) =>
          !row.productGroup.trim() ||
          !Number.isFinite(row.monthlyTons) ||
          row.monthlyTons < 0.001 ||
          row.monthlyTons > 1e9,
      )
    ) {
      setActivePanel(4)
      setFailure('STOREFRONT_INVALID')
      return
    }
    if (
      content.experiences.some(
        (row) =>
          !row.title.trim() ||
          !row.description.trim() ||
          (row.evidenceUrl.trim() && !publicWebUrl(row.evidenceUrl)) ||
          (row.deliveredOn && row.deliveredOn > today),
      )
    ) {
      setActivePanel(1)
      setFailure('STOREFRONT_INVALID')
      return
    }
    if (
      content.qualityReports.some(
        (row) =>
          !row.name.trim() ||
          !row.laboratory.trim() ||
          !row.scope.trim() ||
          (!row.assetId && !publicWebUrl(row.reportUrl)) ||
          (row.reportUrl.trim() && !publicWebUrl(row.reportUrl)) ||
          (row.testedOn && row.testedOn > today),
      )
    ) {
      setActivePanel(5)
      setFailure('STOREFRONT_INVALID')
      return
    }
    if (content.gallery.some((row) => row.takenOn && row.takenOn > today)) {
      setActivePanel(3)
      setFailure('STOREFRONT_INVALID')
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
  const fieldError = (key: string) =>
    errors[key] && (
      <span className="field-error" id={`profile-${key}-error`}>
        {errorText(errors[key])}
      </span>
    )
  const milestones = [
    {
      label: vi ? 'Thông tin gian hàng' : 'Storefront details',
      complete: form.displayName.trim().length >= 2 && form.province.trim().length >= 2,
      panel: 0,
      target: 'profile-name',
    },
    {
      label: vi ? 'Câu chuyện của bạn' : 'Your story',
      complete: form.descriptionVi.trim().length >= 20 && form.descriptionVi.length <= 2000,
      panel: 1,
      target: 'profile-description',
    },
    {
      label: vi ? 'Nhóm nông sản' : 'Product categories',
      complete: form.categories.length > 0,
      panel: 2,
      target: 'profile-categories',
    },
    {
      label: vi ? 'Ảnh bìa & dấu ấn riêng' : 'Cover & identity',
      complete: !!content.coverDataUrl && !!content.tagline.trim(),
      panel: 3,
      target: 'storefront-tagline',
    },
    {
      label: vi ? 'Thông tin liên hệ' : 'Business contacts',
      complete: !!content.address.trim() && !!(content.email?.trim() || content.phone.trim()),
      panel: 0,
      target: 'storefront-address',
    },
    {
      label: vi ? 'Năng lực cung ứng' : 'Supply capabilities',
      complete: !!content.growingRegions.trim() && !!content.leadTime.trim(),
      panel: 4,
      target: 'storefront-growingRegions',
    },
    {
      label: vi ? 'Chính sách hợp tác' : 'Trade policies',
      complete: !!content.payment.trim() && !!content.delivery.trim(),
      panel: 2,
      target: 'storefront-payment',
    },
    {
      label: vi ? 'Vai trò & pháp nhân' : 'Role & legal identity',
      complete: !!content.taxId && !!content.legalForm && !!content.businessRole,
      panel: 0,
      target: 'storefront-taxId',
    },
    {
      label: vi ? 'Công suất theo nhóm hàng' : 'Capacity by product group',
      complete:
        content.capacities.length > 0 &&
        content.capacities.every((row) => !!row.productGroup.trim() && row.monthlyTons > 0),
      panel: 4,
      target: 'capacity-0-productGroup',
    },
    {
      label: vi ? 'Kinh nghiệm cung ứng' : 'Supply experience',
      complete:
        !!content.exportMarkets.trim() &&
        content.experiences.some((row) => !!row.title.trim() && !!row.evidenceUrl.trim()),
      panel: 4,
      target: 'storefront-exportMarkets',
    },
  ]
  const completion = Math.round((milestones.filter((item) => item.complete).length / milestones.length) * 100)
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
          <button
            className="button"
            type="submit"
            form="storefront-form"
            disabled={saving || processingAvatar || processingMedia || own?.status === 'Suspended'}
          >
            {saving ? t.saving : t.save}
          </button>
        </div>
      </header>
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
                <span className={`profile-status ${own?.status === 'Published' ? 'published' : ''}`}>
                  <span className="sp-status-dot" />
                  {own?.status === 'Published' ? t.published : own?.status === 'Suspended' ? t.suspended : t.draft}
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
              disabled={saving || processingAvatar || processingMedia || own?.status === 'Suspended'}
              onChange={(event) => {
                void selectAvatar(event.target.files?.[0])
                event.target.value = ''
              }}
            />
            <button
              type="button"
              className="sp-storefront-mark"
              aria-label={vi ? 'Chọn hoặc đổi ảnh đại diện công ty' : 'Choose or change company photo'}
              aria-busy={processingAvatar}
              disabled={saving || processingAvatar || processingMedia || own?.status === 'Suspended'}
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
          <fieldset
            disabled={saving || processingAvatar || processingMedia || own?.status === 'Suspended'}
            className="form-fields"
          >
            <section
              id="sp-panel-0"
              className="sp-section"
              hidden={activePanel !== 0}
              aria-labelledby="sp-identity-title"
            >
              <header className="sp-section-heading">
                <span>01</span>
                <div>
                  <h2 id="sp-identity-title">{vi ? 'Dấu ấn gian hàng' : 'Your business identity'}</h2>
                </div>
                <OverviewIcon name="briefcase" size={21} />
              </header>
              <div className="profile-form-grid">
                <div className="form-field" data-field-size="text">
                  <label htmlFor="profile-name">
                    <span>{t.businessName}</span>
                    <span className="form-required" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <input
                    id="profile-name"
                    value={form.displayName}
                    maxLength={200}
                    autoComplete="organization"
                    required
                    aria-invalid={Boolean(errors.displayName)}
                    aria-describedby={errors.displayName ? 'profile-displayName-error' : undefined}
                    onChange={(event) => update('displayName', event.target.value)}
                  />
                  {fieldError('displayName')}
                </div>
                <div className="form-field" data-field-size="standard">
                  <label htmlFor="profile-type">
                    <span>{t.sellerType}</span>
                    <span className="form-required" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <select
                    required
                    id="profile-type"
                    value={form.sellerType}
                    onChange={(event) => update('sellerType', event.target.value as SellerType)}
                  >
                    {(['Farmer', 'Cooperative', 'Company'] as const).map((type) => (
                      <option value={type} key={type}>
                        {t[type]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-field" data-field-size="standard">
                  <label htmlFor="profile-province">
                    <span>{t.province}</span>
                    <span className="form-required" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <input
                    id="profile-province"
                    value={form.province}
                    maxLength={100}
                    required
                    aria-invalid={Boolean(errors.province)}
                    aria-describedby={errors.province ? 'profile-province-error' : undefined}
                    onChange={(event) => update('province', event.target.value)}
                  />
                  {fieldError('province')}
                </div>
                <div className="form-field" data-field-size="short">
                  <label htmlFor="profile-capacity">
                    {t.capacity} ({t.tons})
                  </label>
                  <input
                    id="profile-capacity"
                    type="number"
                    min="0.001"
                    step="0.001"
                    max="1000000000"
                    inputMode="decimal"
                    value={form.monthlyCapacityTons ?? ''}
                    onChange={(event) =>
                      update('monthlyCapacityTons', event.target.value === '' ? null : Number(event.target.value))
                    }
                    aria-invalid={Boolean(errors.monthlyCapacityTons)}
                    aria-describedby={errors.monthlyCapacityTons ? 'profile-monthlyCapacityTons-error' : undefined}
                  />
                  {fieldError('monthlyCapacityTons')}
                </div>
              </div>
              <div className="sp-subsection-heading">
                <h3>{vi ? 'Hiện diện rõ ràng, kết nối dễ dàng' : 'Easy to find. Easy to reach.'}</h3>
              </div>
              <StorefrontFields content={content} onChange={setContent} vi={vi} group="contact" />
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
            <section id="sp-panel-1" className="sp-section" hidden={activePanel !== 1} aria-labelledby="sp-story-title">
              <header className="sp-section-heading">
                <span>02</span>
                <div>
                  <h2 id="sp-story-title">{vi ? 'Câu chuyện & thế mạnh' : 'Your story & strengths'}</h2>
                  <p>
                    {vi
                      ? 'Chia sẻ về nông sản, vùng trồng và điều làm bạn khác biệt.'
                      : 'Share your products, growing regions and what makes you distinct.'}
                  </p>
                </div>
                <OverviewIcon name="sprout" size={21} />
              </header>
              <div className="form-field" data-field-size="text">
                <label htmlFor="profile-description">
                  <span>{t.descriptionVi}</span>
                  <span className="form-required" aria-hidden="true">
                    *
                  </span>
                </label>
                <textarea
                  id="profile-description"
                  value={form.descriptionVi}
                  rows={5}
                  maxLength={2000}
                  required
                  onChange={(event) => update('descriptionVi', event.target.value)}
                  aria-invalid={Boolean(errors.descriptionVi)}
                  aria-describedby={errors.descriptionVi ? 'profile-descriptionVi-error' : 'profile-description-hint'}
                />
                <span id="profile-description-hint" className="field-hint">
                  {t.descriptionHint}
                </span>
                {fieldError('descriptionVi')}
              </div>
              <div className="sp-character-count">{form.descriptionVi.length.toLocaleString(locale)} / 2.000</div>
              <div className="form-field" data-field-size="text">
                <label htmlFor="profile-description-en">{t.descriptionEn}</label>
                <textarea
                  id="profile-description-en"
                  value={form.descriptionEn ?? ''}
                  rows={3}
                  maxLength={2000}
                  onChange={(event) => update('descriptionEn', event.target.value)}
                />
              </div>
            </section>
            <section id="sp-panel-2" className="sp-section" hidden={activePanel !== 2} aria-labelledby="sp-reach-title">
              <header className="sp-section-heading">
                <span>03</span>
                <div>
                  <h2 id="sp-reach-title">{vi ? 'Nông sản & thị trường' : 'Products & markets'}</h2>
                  <p>
                    {vi
                      ? 'Giúp người mua tìm thấy nguồn cung phù hợp.'
                      : 'Help the right buyers discover your business.'}
                  </p>
                </div>
                <OverviewIcon name="globe" size={21} />
              </header>
              <fieldset
                className="profile-option-group"
                id="profile-categories"
                tabIndex={-1}
                aria-describedby={errors.categories ? 'profile-categories-error' : undefined}
              >
                <legend>
                  {t.categories}{' '}
                  <span className="form-required" aria-hidden="true">
                    *
                  </span>
                </legend>
                <div>
                  {filters?.categories.map((category) => (
                    <label key={category.code}>
                      <input
                        type="checkbox"
                        name="profile-category"
                        value={category.code}
                        checked={form.categories.includes(category.code)}
                        onChange={() => toggle('categories', category.code)}
                      />
                      <span>{tagName(category, locale)}</span>
                    </label>
                  ))}
                </div>
                {fieldError('categories')}
              </fieldset>
              <fieldset className="profile-option-group">
                <legend>{t.markets}</legend>
                <div>
                  {filters?.markets.map((market) => (
                    <label key={market.code}>
                      <input
                        type="checkbox"
                        name="profile-market"
                        value={market.code}
                        checked={form.markets.includes(market.code)}
                        onChange={() => toggle('markets', market.code)}
                      />
                      <span>{tagName(market, locale)}</span>
                    </label>
                  ))}
                </div>
                {fieldError('markets')}
              </fieldset>
              <div className="sp-subsection-heading">
                <h3>{vi ? 'Rõ ràng từ lần hợp tác đầu tiên' : 'Clarity from your first order'}</h3>
                <p>
                  {vi
                    ? 'Các điều kiện chung giúp đối tác chủ động trao đổi.'
                    : 'Give partners a starting point for trade discussions.'}
                </p>
              </div>
              <StorefrontFields content={content} onChange={setContent} vi={vi} group="policies" />
              <Link className="sp-certificate-link" to="/seller/products">
                {vi ? 'Sắp xếp danh mục sản phẩm' : 'Manage your product catalogue'}
                <OverviewIcon name="arrow" size={16} />
              </Link>
            </section>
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
          <section className="sp-completion">
            <div className="sp-completion-title">
              <h2>{vi ? 'Sẵn sàng kết nối' : 'Ready to connect'}</h2>
              <strong>{completion}%</strong>
            </div>
            <progress
              value={completion}
              max={100}
              aria-label={vi ? 'Mức độ hoàn thiện gian hàng' : 'Required profile information completed'}
            />
            <p>
              {vi
                ? 'Hoàn thiện 7 nhóm nội dung để đối tác hiểu bạn hơn. Mức độ hoàn thiện không phải cấp xác minh.'
                : 'Complete these 7 sections to introduce your business. Profile completeness is separate from verification.'}
            </p>
            <ul>
              {milestones.map((item) => (
                <li key={item.target} className={item.complete ? 'is-complete' : ''}>
                  <span>{item.complete ? <OverviewIcon name="check" size={12} /> : null}</span>
                  <a
                    href={`#${item.target}`}
                    onClick={(event) => {
                      event.preventDefault()
                      setActivePanel(item.panel)
                      requestAnimationFrame(() => document.getElementById(item.target)?.focus())
                    }}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </section>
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
