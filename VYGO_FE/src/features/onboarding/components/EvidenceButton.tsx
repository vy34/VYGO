import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { getSellerFile } from '../model/sellerOnboarding'
import type { SellerAttachment } from '../model/sellerOnboarding'
import DocumentPreview from './DocumentPreview'

export default function EvidenceButton({ file, title }: { file: SellerAttachment | null; title?: string }) {
  const { locale } = useLocale()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )
  if (!file) return null
  async function open() {
    if (!file) return
    setBusy(true)
    setError(false)
    try {
      const original = await getSellerFile(file.id.split('/')[0], file)
      if (!original) throw new Error('Missing original')
      setUrl(URL.createObjectURL(original))
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button
        className="verification-file-button"
        type="button"
        onClick={() => {
          void open()
        }}
        disabled={busy}
      >
        <OverviewIcon name="document" size={21} />
        <span>
          <strong>{title || (locale === 'vi' ? 'Tài liệu đính kèm' : 'Attached document')}</strong>
          <small title={file.name}>{file.name}</small>
        </span>
        <span className="verification-file-action">
          {busy ? (locale === 'vi' ? 'Đang mở…' : 'Opening…') : locale === 'vi' ? 'Xem tài liệu' : 'View document'}
          <OverviewIcon name="arrow" size={16} />
        </span>
      </button>
      {error && (
        <ToastNotice variant="error">
          {locale === 'vi' ? 'Chưa mở được tệp. Vui lòng thử lại.' : 'Could not open the file. Please retry.'}
        </ToastNotice>
      )}
      {url && <DocumentPreview url={url} type={file.type} name={file.name} onClose={() => setUrl('')} />}
    </>
  )
}
