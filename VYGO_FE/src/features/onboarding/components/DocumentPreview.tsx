import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'

export default function DocumentPreview({
  url,
  name,
  type,
  onClose,
  onEdit,
}: {
  url: string
  name: string
  type: string
  onClose: () => void
  onEdit?: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const format = type === 'application/pdf' ? 'PDF' : vi ? 'Hình ảnh' : 'Image'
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
          <h2 id={titleId}>{name}</h2>
          <p className="document-preview-meta">
            <span>
              {format} · {vi ? 'Bản gốc đã tải lên' : 'Uploaded original'}
            </span>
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
