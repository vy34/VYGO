import { useEffect, useEffectEvent, useState } from 'react'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { readCertificate } from '../model/certificateVerification'
import type { CertificateOcrReport } from '../model/certificateVerification'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import '../styles/certificate-review.css'

export default function CertificateOcrCheck({
  fileId,
  onApply,
  compact = false,
  autoApply = false,
  onLoadingChange,
}: {
  fileId: string
  onApply?: (fields: Record<string, string>) => void
  compact?: boolean
  autoApply?: boolean
  onLoadingChange?: (state: { fileId: string; loading: boolean }) => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<{ id: string; attempt: number; report: CertificateOcrReport | null } | null>(
    null,
  )
  useEffect(() => {
    let active = true
    void readCertificate(fileId)
      .then((report) => {
        if (active) setLoaded({ id: fileId, attempt, report })
      })
      .catch(() => {
        if (active) setLoaded({ id: fileId, attempt, report: null })
      })
    return () => {
      active = false
    }
  }, [fileId, attempt])
  const loading = loaded?.id !== fileId || loaded.attempt !== attempt
  const report = !loading ? loaded?.report : null
  const applyReading = useEffectEvent((fields: Record<string, string>) => onApply?.(fields))
  useEffect(() => {
    if (autoApply && report?.status === 'Read') applyReading(report.fields)
  }, [autoApply, report])
  useEffect(() => {
    onLoadingChange?.({ fileId, loading })
  }, [fileId, loading, onLoadingChange])
  if (compact) {
    if (loading) return null
    const read = report?.status === 'Read'
    const badge = (
      <>
        <OverviewIcon name={read ? 'document' : 'search'} size={15} />
        <span>{read ? (vi ? 'Đã đọc OCR' : 'OCR read') : vi ? 'Chưa đọc được OCR' : 'OCR unavailable'}</span>
      </>
    )
    return (
      <div className="certificate-ocr-compact" role="status">
        {read && !autoApply && onApply && Object.keys(report.fields).length > 0 ? (
          <button
            type="button"
            className="certificate-ocr-tag is-read"
            title={vi ? 'Điền thông tin OCR vào biểu mẫu' : 'Apply OCR suggestions'}
            onClick={() => onApply(report.fields)}
          >
            {badge}
          </button>
        ) : (
          <span className={`certificate-ocr-tag${read ? ' is-read' : ''}`}>{badge}</span>
        )}
        {!read && (
          <button type="button" className="certificate-ocr-retry" onClick={() => setAttempt((value) => value + 1)}>
            {vi ? 'Đọc lại' : 'Retry'}
          </button>
        )}
      </div>
    )
  }
  const names: Record<string, string> = vi
    ? {
        name: 'Tên chứng nhận',
        noExpiry: 'Không ghi ngày hết hạn',
        number: 'Số chứng chỉ',
        issuer: 'Đơn vị cấp',
        companyName: 'Doanh nghiệp / Cơ sở',
        address: 'Địa chỉ',
        scope: 'Phạm vi',
        expiry: 'Hiệu lực đến',
      }
    : {
        name: 'Certificate name',
        noExpiry: 'No expiry stated',
        number: 'Certificate number',
        issuer: 'Issuer',
        companyName: 'Company / Site',
        address: 'Address',
        scope: 'Scope',
        expiry: 'Valid until',
      }
  return (
    <section className="certificate-ocr-check" aria-busy={loading}>
      <header className="certificate-ocr-heading">
        <div>
          <OverviewIcon name="document" size={18} />
          <h5>{vi ? 'Thông tin đọc từ tài liệu' : 'Details extracted from the document'}</h5>
        </div>
        <span className="certificate-ocr-state" role="status">
          {loading
            ? vi
              ? 'Đang đọc…'
              : 'Reading…'
            : report?.status === 'Read'
              ? vi
                ? 'Đã đọc OCR'
                : 'OCR read'
              : vi
                ? 'Chưa đọc được OCR'
                : 'OCR unavailable'}
        </span>
      </header>
      {!!report && (
        <>
          {!!Object.keys(report.fields).length && (
            <dl>
              {Object.entries(report.fields).map(([key, value]) => (
                <div key={key} data-field-size={key === 'number' ? 'code' : key === 'expiry' ? 'short' : 'text'}>
                  <dt>{names[key] ?? key}</dt>
                  <dd>{key === 'noExpiry' && value === 'true' ? (vi ? 'Có' : 'Yes') : value}</dd>
                </div>
              ))}
            </dl>
          )}
          {onApply && report.status === 'Read' && !!Object.keys(report.fields).length && (
            <button type="button" className="certificate-ocr-apply" onClick={() => onApply(report.fields)}>
              <OverviewIcon name="edit" size={16} />
              {vi ? 'Điền vào form từ OCR' : 'Fill form from OCR'}
            </button>
          )}
        </>
      )}
      {!loading && report?.status !== 'Read' && (
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>
          {vi ? 'Đọc OCR lại' : 'Retry OCR'}
        </button>
      )}
    </section>
  )
}
