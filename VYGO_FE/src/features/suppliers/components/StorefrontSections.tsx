import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { request } from '../../../shared/api/client'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { VerificationCase } from '../../onboarding/api/onboardingApi'
import type { StorefrontContent } from '../model/storefrontContent'
import { businessRoles } from '../model/storefrontContent'
import StorefrontCertificateEditor from './StorefrontCertificateEditor'
import StorefrontPhotoDialog from './StorefrontPhotoDialog'
import StorefrontLanguageLookup from './StorefrontLanguageLookup'

type Props = { content: StorefrontContent; vi: boolean; onChange: (next: StorefrontContent) => void }
type Field = {
  key: keyof StorefrontContent
  vi: string
  en: string
  hintVi?: string
  hintEn?: string
  size?: 'text' | 'standard' | 'short' | 'code'
  type?: string
  multiline?: boolean
  max?: number
}
const contact: Field[] = [
  { key: 'taxId', vi: 'Mã số thuế công khai', en: 'Public tax ID', size: 'code', max: 30 },
  { key: 'legalForm', vi: 'Loại hình pháp lý', en: 'Legal form' },
  { key: 'foundedYear', vi: 'Năm thành lập', en: 'Founded in', size: 'short', type: 'number' },
  { key: 'address', vi: 'Địa chỉ công khai', en: 'Public address', max: 500 },
  { key: 'contactName', vi: 'Người phụ trách', en: 'Contact person' },
  { key: 'contactTitle', vi: 'Chức vụ', en: 'Position' },
  { key: 'languages', vi: 'Ngôn ngữ hỗ trợ', en: 'Supported languages', size: 'text' },
  { key: 'phone', vi: 'Điện thoại kinh doanh', en: 'Business phone', size: 'standard', type: 'tel', max: 100 },
  { key: 'email', vi: 'Email kinh doanh', en: 'Business email', size: 'standard', type: 'email', max: 320 },
  { key: 'website', vi: 'Website', en: 'Website', type: 'url', max: 500 },
  { key: 'workingHours', vi: 'Giờ làm việc', en: 'Business hours' },
]
const supply: Field[] = [
  {
    key: 'growingAreaHectares',
    vi: 'Diện tích vùng trồng (ha)',
    en: 'Growing area (ha)',
    type: 'number',
    size: 'short',
  },
  { key: 'growingRegions', vi: 'Vùng nguyên liệu', en: 'Growing regions', multiline: true },
  { key: 'harvestCalendar', vi: 'Mùa vụ & lịch thu hoạch', en: 'Harvest calendar', multiline: true },
  {
    key: 'facilities',
    vi: 'Nhà máy, kho & địa điểm',
    en: 'Factories, warehouses & locations',
    multiline: true,
    hintVi: 'Nêu địa chỉ cơ sở, hoạt động sản xuất, sức chứa kho và thiết bị chính.',
    hintEn: 'Include facility locations, production activities, warehouse capacity and key equipment.',
  },
  { key: 'packaging', vi: 'Quy cách đóng gói', en: 'Packaging', multiline: true },
  { key: 'leadTime', vi: 'Thời gian chuẩn bị hàng', en: 'Order lead time', max: 500 },
]
const policies: Field[] = [
  {
    key: 'minimumOrder',
    vi: 'Đơn hàng tối thiểu',
    en: 'Minimum order',
    max: 500,
    hintVi: 'Ghi rõ nhóm hàng và đơn vị; ví dụ: gạo từ 5 tấn/đơn.',
    hintEn: 'Include product group and unit, e.g. rice from 5 tons per order.',
  },
  { key: 'delivery', vi: 'Giao nhận', en: 'Delivery', multiline: true },
  { key: 'payment', vi: 'Thanh toán', en: 'Payment', multiline: true },
  { key: 'returns', vi: 'Xử lý khiếu nại & đổi trả', en: 'Claims & returns', multiline: true },
]

export function StorefrontFields({
  content,
  onChange,
  vi,
  group,
}: Props & { group: 'contact' | 'supply' | 'policies' }) {
  return (
    <div className="sp-extra-fields">
      {group === 'contact' && (
        <div className="form-field" data-field-size="standard">
          <label htmlFor="storefront-businessRole">{vi ? 'Vai trò trong chuỗi cung ứng' : 'Supply chain role'}</label>
          <select
            id="storefront-businessRole"
            value={content.businessRole}
            onChange={(e) =>
              onChange({ ...content, businessRole: e.target.value as StorefrontContent['businessRole'] })
            }
          >
            <option value="">{vi ? 'Chưa khai báo' : 'Not declared'}</option>
            {businessRoles.map(([code, labelVi, labelEn]) => (
              <option key={code} value={code}>
                {vi ? labelVi : labelEn}
              </option>
            ))}
          </select>
        </div>
      )}
      {{ contact, supply, policies }[group].map((field) => {
        const id = `storefront-${field.key}`
        const value = content[field.key] as string | number | null
        const set = (text: string) =>
          onChange({
            ...content,
            [field.key]:
              field.type === 'number'
                ? text === ''
                  ? null
                  : Number(text)
                : field.key === 'email' && !text
                  ? null
                  : text,
          })
        return (
          <div className="form-field" data-field-size={field.size ?? 'text'} key={field.key}>
            <label htmlFor={id}>{vi ? field.vi : field.en}</label>
            {field.key === 'languages' ? (
              <StorefrontLanguageLookup id={id} value={content.languages} vi={vi} onChange={set} />
            ) : field.multiline ? (
              <textarea id={id} value={value ?? ''} rows={3} maxLength={1000} onChange={(e) => set(e.target.value)} />
            ) : (
              <input
                id={id}
                type={field.type ?? 'text'}
                value={value ?? ''}
                maxLength={field.max ?? 200}
                min={field.key === 'foundedYear' ? 1800 : 0.001}
                max={field.key === 'foundedYear' ? 2100 : 1_000_000_000}
                step={field.key === 'foundedYear' ? 1 : 'any'}
                onChange={(e) => set(e.target.value)}
              />
            )}
            {field.hintVi && <span className="field-hint">{vi ? field.hintVi : field.hintEn}</span>}
          </div>
        )
      })}
      {group === 'policies' && (
        <div className="sp-service-options">
          {(['offersInvoice', 'offersContract'] as const).map((key, index) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={content[key]}
                onChange={(e) => onChange({ ...content, [key]: e.target.checked })}
              />
              {vi
                ? ['Có xuất hóa đơn', 'Có hợp đồng mua bán'][index]
                : ['Invoices available', 'Sales contracts available'][index]}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

export function StorefrontDecoration({
  content,
  onChange,
  vi,
  busy,
  onUpload,
}: Props & { busy: boolean; onUpload: (file: File, target: 'cover' | 'gallery') => void }) {
  const [editingPhoto, setEditingPhoto] = useState<number | 'new' | null>(null)
  return (
    <div className="sp-decoration-fields">
      <div className="form-field" data-field-size="text">
        <label htmlFor="storefront-tagline">{vi ? 'Câu giới thiệu ngắn' : 'Your tagline'}</label>
        <input
          id="storefront-tagline"
          maxLength={160}
          value={content.tagline}
          placeholder={vi ? 'Từ vùng đất lành, đến những kết nối bền lâu.' : 'Grown with care. Connected by trust.'}
          onChange={(e) => onChange({ ...content, tagline: e.target.value })}
        />
        <span className="field-hint">
          {vi
            ? 'Tối đa 160 ký tự · Hiển thị ngay dưới tên gian hàng.'
            : 'Up to 160 characters · Displayed beneath your storefront name.'}
        </span>
      </div>
      <div className="sp-media-heading">
        <div>
          <h3>{vi ? 'Ảnh bìa gian hàng' : 'Storefront cover'}</h3>
        </div>
        {content.coverDataUrl && (
          <button type="button" className="sp-text-button" onClick={() => onChange({ ...content, coverDataUrl: null })}>
            {vi ? 'Gỡ ảnh' : 'Remove'}
          </button>
        )}
      </div>
      <label className={`sp-cover-upload sp-theme-${content.theme}`}>
        {content.coverDataUrl && <img src={content.coverDataUrl} alt={vi ? 'Ảnh bìa đã chọn' : 'Selected cover'} />}
        <span className="sp-cover-action">
          <OverviewIcon name="plus" size={20} />
          <span>
            <strong>
              {busy
                ? vi
                  ? 'Đang xử lý ảnh…'
                  : 'Processing…'
                : content.coverDataUrl
                  ? vi
                    ? 'Đổi ảnh bìa'
                    : 'Change cover'
                  : vi
                    ? 'Chọn ảnh bìa'
                    : 'Choose cover photo'}
            </strong>
            {!content.coverDataUrl && (
              <small>{vi ? 'JPG, PNG, WebP · Tối đa 5 MB' : 'JPG, PNG, WebP · Up to 5 MB'}</small>
            )}
          </span>
        </span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) onUpload(file, 'cover')
            e.target.value = ''
          }}
        />
      </label>
      <div className="sp-media-heading">
        <div>
          <h3>{vi ? 'Ảnh thực tế' : 'Business photos'}</h3>
        </div>
        <span>
          {content.gallery.length}/6 {vi ? 'ảnh' : 'photos'}
        </span>
      </div>
      <div className="sp-photo-grid">
        {content.gallery.map((photo, index) => (
          <div className="sp-photo-item" key={index}>
            <div>
              <button
                type="button"
                className="sp-photo-edit"
                disabled={busy}
                aria-haspopup="dialog"
                aria-label={vi ? `Sửa thông tin ảnh ${index + 1}` : `Edit photo ${index + 1}`}
                onClick={() => setEditingPhoto(index)}
              >
                <img
                  src={photo.dataUrl}
                  alt={photo.caption || (vi ? `Ảnh thực tế ${index + 1}` : `Business photo ${index + 1}`)}
                />
              </button>
              <button
                type="button"
                className="sp-photo-remove"
                disabled={busy}
                aria-label={vi ? `Gỡ ảnh ${index + 1}` : `Remove photo ${index + 1}`}
                onClick={() => onChange({ ...content, gallery: content.gallery.filter((_, i) => i !== index) })}
              >
                <OverviewIcon name="close" size={15} />
              </button>
            </div>
            <button
              type="button"
              className="sp-photo-caption"
              disabled={busy}
              aria-haspopup="dialog"
              onClick={() => setEditingPhoto(index)}
            >
              {photo.caption || (vi ? 'Thêm thông tin ảnh…' : 'Add photo details…')}
            </button>
          </div>
        ))}
        {content.gallery.length < 6 && (
          <button
            type="button"
            className="sp-gallery-upload"
            disabled={busy}
            aria-haspopup="dialog"
            onClick={() => setEditingPhoto('new')}
          >
            <OverviewIcon name="plus" size={24} />
            <span>{vi ? 'Thêm ảnh thực tế' : 'Add a business photo'}</span>
          </button>
        )}
      </div>
      {editingPhoto !== null && (
        <StorefrontPhotoDialog
          initial={editingPhoto === 'new' ? undefined : content.gallery[editingPhoto]}
          vi={vi}
          onClose={() => setEditingPhoto(null)}
          onSave={(photo) => {
            onChange({
              ...content,
              gallery:
                editingPhoto === 'new'
                  ? [...content.gallery, photo].slice(0, 6)
                  : content.gallery.map((item, index) => (index === editingPhoto ? photo : item)),
            })
            setEditingPhoto(null)
          }}
        />
      )}
      <p className="field-hint">
        {vi
          ? 'JPG, PNG, WebP · Tối đa 5 MB/ảnh. Hãy dùng ảnh bạn có quyền sử dụng.'
          : 'JPG, PNG, WebP · Up to 5 MB per image. Use photos you have permission to share.'}
      </p>
    </div>
  )
}

export function StorefrontCertificates({ vi }: { vi: boolean }) {
  const [cases, setCases] = useState<VerificationCase[]>([])
  const [state, setState] = useState('loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setState('loading')
    void request<VerificationCase[]>('/api/v1/onboarding/verification', { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setCases(data)
          setState('ready')
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setState('error')
      })
    return () => controller.abort()
  }, [attempt])
  const refresh = () => {
    setState('loading')
    setAttempt((value) => value + 1)
  }
  return (
    <div className="sp-certificates">
      <StorefrontCertificateEditor
        vi={vi}
        cases={cases}
        loading={state === 'loading'}
        loadError={state === 'error'}
        onRefresh={refresh}
        onSubmitted={refresh}
      />
      <p className="sp-disclosure">
        <OverviewIcon name="eye" size={18} />
        {vi
          ? 'Tên, số, đơn vị cấp và phạm vi chứng nhận được hiển thị công khai khi hồ sơ L2 được duyệt và chứng nhận còn hiệu lực. Bản gốc giấy tờ được giữ trong hồ sơ xác minh riêng.'
          : 'Certificate names, numbers, issuers and scope appear publicly after L2 approval while valid. Original documents remain in your private verification submission.'}
      </p>
      <Link className="sp-certificate-link" to="/seller/verification">
        {vi ? 'Xem chi tiết thẩm định & giấy tờ pháp lý' : 'Review verification details & legal documents'}
        <OverviewIcon name="arrow" size={16} />
      </Link>
    </div>
  )
}
