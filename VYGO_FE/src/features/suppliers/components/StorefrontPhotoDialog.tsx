import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import { storefrontImage } from '../model/storefrontContent'
import type { StorefrontPhoto } from '../model/storefrontContent'

export default function StorefrontPhotoDialog({
  initial,
  vi,
  onSave,
  onClose,
}: {
  initial?: StorefrontPhoto
  vi: boolean
  onSave: (photo: StorefrontPhoto) => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const id = useId()
  const [photo, setPhoto] = useState<StorefrontPhoto>(() => ({
    dataUrl: '',
    caption: '',
    location: '',
    takenOn: null,
    ...initial,
  }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fileName, setFileName] = useState('')
  useEffect(() => {
    const element = dialog.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    element?.showModal()
    return () => {
      element?.close()
      document.body.style.overflow = overflow
      previous?.focus({ preventScroll: true })
    }
  }, [])

  async function select(file: File) {
    setBusy(true)
    setError('')
    try {
      const dataUrl = await storefrontImage(file)
      setPhoto((current) => ({ ...current, dataUrl }))
      setFileName(file.name)
    } catch {
      setError(
        vi
          ? 'Không đọc được ảnh. Chọn JPG, PNG hoặc WebP tối đa 5 MB và 25 triệu điểm ảnh.'
          : 'Unable to read image. Choose JPG, PNG or WebP up to 5 MB and 25 megapixels.',
      )
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="sp-photo-dialog"
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          event.stopPropagation()
          if (!busy && !error && photo.dataUrl) onSave({ ...photo, caption: photo.caption.trim() })
        }}
      >
        <header>
          <h2 id={`${id}-title`}>
            {initial
              ? vi
                ? 'Sửa thông tin ảnh'
                : 'Edit photo details'
              : vi
                ? 'Thêm ảnh thực tế'
                : 'Add a business photo'}
          </h2>
          <button type="button" className="sp-photo-dialog-close" aria-label={vi ? 'Đóng' : 'Close'} onClick={onClose}>
            <OverviewIcon name="close" size={20} />
          </button>
        </header>
        {photo.dataUrl && (
          <img className="sp-photo-dialog-preview" src={photo.dataUrl} alt={vi ? 'Ảnh đã chọn' : 'Selected photo'} />
        )}
        <div className="seller-field sp-photo-file-field" data-field-size="standard">
          <label htmlFor={`${id}-file`}>{vi ? 'Ảnh thực tế' : 'Business photo'}</label>
          <div className="sp-photo-file-control">
            <button
              autoFocus
              type="button"
              className="seller-secondary"
              disabled={busy}
              aria-describedby={`${id}-hint`}
              onClick={() => fileInput.current?.click()}
            >
              <OverviewIcon name="plus" size={16} />
              {photo.dataUrl ? (vi ? 'Đổi ảnh' : 'Change photo') : vi ? 'Chọn ảnh' : 'Choose photo'}
            </button>
            <span title={fileName}>
              {fileName ||
                (photo.dataUrl
                  ? vi
                    ? 'Ảnh đã tải lên'
                    : 'Uploaded photo'
                  : vi
                    ? 'Chưa chọn ảnh'
                    : 'No photo selected')}
            </span>
            <input
              ref={fileInput}
              hidden
              id={`${id}-file`}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void select(file)
                event.target.value = ''
              }}
            />
          </div>
          <p id={`${id}-hint`} className="sp-photo-dialog-hint">
            {vi ? 'JPG, PNG, WebP · Tối đa 5 MB/ảnh.' : 'JPG, PNG, WebP · Up to 5 MB per image.'}
          </p>
        </div>
        {busy && <p role="status">{vi ? 'Đang xử lý ảnh…' : 'Processing image…'}</p>}
        {error && <ToastNotice variant="error">{error}</ToastNotice>}
        <div className="seller-field" data-field-size="text">
          <label htmlFor={`${id}-caption`}>{vi ? 'Chú thích' : 'Caption'}</label>
          <input
            id={`${id}-caption`}
            value={photo.caption}
            maxLength={200}
            onChange={(event) => setPhoto({ ...photo, caption: event.target.value })}
          />
        </div>
        <div className="seller-field" data-field-size="short">
          <label htmlFor={`${id}-date`}>{vi ? 'Ngày chụp' : 'Date taken'}</label>
          <LocalizedDateInput
            id={`${id}-date`}
            max={new Date().toISOString().slice(0, 10)}
            value={photo.takenOn ?? ''}
            onChange={(value) => setPhoto({ ...photo, takenOn: value || null })}
          />
        </div>
        <footer>
          <button type="submit" className="seller-primary" disabled={busy || !!error || !photo.dataUrl}>
            {vi ? 'Lưu' : 'Save'}
          </button>
          <button type="button" className="seller-secondary" onClick={onClose}>
            {vi ? 'Hủy' : 'Cancel'}
          </button>
        </footer>
      </form>
    </dialog>,
    document.body,
  )
}
