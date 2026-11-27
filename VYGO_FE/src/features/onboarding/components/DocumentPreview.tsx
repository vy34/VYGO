import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'

export default function DocumentPreview({
  url,
  name,
  type,
  businessDocument = false,
  verification,
  onClose,
  onEdit,
}: {
  url: string
  name: string
  type: string
  businessDocument?: boolean
  verification?: { status: string; matchPercent: number | null }
  onClose: () => void
  onEdit?: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const matched = verification?.status === 'Matched' && verification.matchPercent === 100
  const pending = verification?.status === 'Pending'
  const title = businessDocument
    ? vi
      ? 'Giấy chứng nhận Đăng ký Doanh nghiệp'
      : 'Enterprise Registration Certificate'
    : name
  const format = businessDocument ? 'ĐKKD / ERC' : type === 'application/pdf' ? 'PDF' : vi ? 'Hình ảnh' : 'Image'
  useEffect(() => {
    const dialog = ref.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog?.showModal()
    return () => {
      dialog?.close()
      document.body.style.overflow = overflow
      previous?.focus({ preventScroll: true })
    }
  }, [])
  return createPortal(
    <dialog
      ref={ref}
      className="document-preview"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return
        const rect = event.currentTarget.getBoundingClientRect()
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        )
          onClose()
      }}
    >
      <header>
        <span className="document-preview-icon">
          <OverviewIcon name="document" size={22} />
        </span>
        <div>
          <h2 id={titleId}>{title}</h2>
          <p className="document-preview-meta">
            <span>
              {format} · {vi ? 'Bản gốc đã tải lên' : 'Uploaded original'}
            </span>
            {verification && (
              <span
                className={`document-preview-status${matched ? ' is-matched' : pending ? ' is-pending' : ' is-attention'}`}
                role="status"
              >
                <OverviewIcon name={matched ? 'shield' : 'document'} size={15} />
                {matched
                  ? vi
                    ? 'Đã đối chiếu OCR · Khớp 100%'
                    : 'OCR compared · 100% match'
                  : pending
                    ? vi
                      ? 'Đang đối chiếu OCR'
                      : 'OCR comparison in progress'
                    : vi
                      ? 'Cần kiểm tra kết quả OCR'
                      : 'OCR result needs review'}
              </span>
            )}
          </p>
        </div>
        <button type="button" autoFocus onClick={onClose} aria-label={vi ? 'Đóng bản xem' : 'Close preview'}>
          <OverviewIcon name="close" size={22} />
        </button>
      </header>
      <div className="document-preview-body">
        <div className={`document-preview-page${type === 'application/pdf' ? ' is-pdf' : ''}`}>
          {type.startsWith('image/') ? (
            <img src={url} alt={name} />
          ) : (
            <object
              data={`${url.split('#')[0]}#toolbar=0&navpanes=0&view=FitH`}
              type="application/pdf"
              aria-label={name}
            >
              <p>
                {vi
                  ? 'Trình duyệt chưa hỗ trợ xem PDF. Dùng nút mở bản gốc bên dưới.'
                  : 'PDF preview is unavailable. Open the original below.'}
              </p>
            </object>
          )}
        </div>
      </div>
      <footer className={onEdit ? 'has-edit-action' : undefined}>
        {businessDocument && matched && (
          <div className="document-preview-attestation">
            <div className="document-preview-attestation-copy">
              <p>{vi ? 'Tài liệu được đối chiếu tự động bởi:' : 'Document automatically compared by:'}</p>
              <strong>VYGO TRADE TRUST VERIFICATION ENGINE</strong>
              <small>
                {vi
                  ? 'Đối chiếu dữ liệu OCR với Cổng thông tin Quốc gia.'
                  : 'OCR data compared against the National Portal.'}
              </small>
            </div>
            <div
              className="document-preview-stamp"
              role="img"
              aria-label={vi ? 'VYGO · Đã đối chiếu OCR · Khớp 100%' : 'VYGO · OCR compared · 100% match'}
            >
              <span>
                VYGO
                <br />
                TRADE TRUST
              </span>
              <b aria-hidden="true">★</b>
              <strong>{vi ? 'ĐÃ ĐỐI CHIẾU' : 'OCR COMPARED'}</strong>
              <small>OCR · 100%</small>
            </div>
          </div>
        )}
        <div className="document-preview-privacy">
          <span>
            <OverviewIcon name="shield" size={16} />
            {vi
              ? 'Bản gốc được lưu riêng tư trong hồ sơ của bạn.'
              : 'The original is stored privately in your profile.'}
          </span>
          <a href={url} target="_blank" rel="noopener noreferrer" title={name}>
            {vi ? 'Mở bản gốc' : 'Open original'} ↗
          </a>
        </div>
        {onEdit ? (
          <div className="document-preview-actions">
            <button type="button" className="document-preview-edit" onClick={onEdit}>
              <OverviewIcon name="edit" size={16} />
              {vi ? 'Chỉnh sửa' : 'Edit'}
            </button>
            <button type="button" className="document-preview-close" onClick={onClose}>
              {vi ? 'Đóng bản xem' : 'Close preview'}
            </button>
          </div>
        ) : (
          <button type="button" className="document-preview-close" onClick={onClose}>
            {vi ? 'Đóng bản xem' : 'Close preview'}
          </button>
        )}
      </footer>
    </dialog>,
    document.body,
  )
}
