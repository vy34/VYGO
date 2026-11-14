import { useEffect, useState } from 'react'
import { useLocale } from '../../shared/i18n/LocaleProvider'
import { readCertificate } from './certificateVerification'
import type { CertificateOcrReport } from './certificateVerification'
import OverviewIcon from '../../shared/components/OverviewIcon'

export default function CertificateOcrCheck({ fileId, onApply, compact = false, onLoadingChange }: {
  fileId: string; onApply?: (fields: Record<string, string>) => void
  compact?: boolean; onLoadingChange?: (state: { fileId: string; loading: boolean }) => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<{ id: string; attempt: number; report: CertificateOcrReport | null } | null>(null)
  useEffect(() => {
    let active = true
    void readCertificate(fileId).then(report => { if (active) setLoaded({ id: fileId, attempt, report }) })
      .catch(() => { if (active) setLoaded({ id: fileId, attempt, report: null }) })
    return () => { active = false }
  }, [fileId, attempt])
  const loading = loaded?.id !== fileId || loaded.attempt !== attempt
  const report = !loading ? loaded?.report : null
  useEffect(() => {
    onLoadingChange?.({ fileId, loading })
  }, [fileId, loading, onLoadingChange])
  if (compact) {
    if (loading) return null
    const read = report?.status === 'Read'
    const badge = <><OverviewIcon name={read ? 'document' : 'search'} size={15} /><span>{read ? (vi ? 'Đã đọc OCR' : 'OCR read') : (vi ? 'Chưa đọc được OCR' : 'OCR unavailable')}</span></>
    return <div className="certificate-ocr-compact" role="status">
      {read && onApply && Object.keys(report.fields).length > 0
        ? <button type="button" className="certificate-ocr-tag is-read" title={vi ? 'Điền thông tin OCR vào biểu mẫu' : 'Apply OCR suggestions'} onClick={() => onApply(report.fields)}>{badge}</button>
        : <span className={`certificate-ocr-tag${read ? ' is-read' : ''}`}>{badge}</span>}
      {!read && <button type="button" className="certificate-ocr-retry" onClick={() => setAttempt(value => value + 1)}>{vi ? 'Đọc lại' : 'Retry'}</button>}
    </div>
  }
  const names: Record<string, string> = vi
    ? { number: 'Số chứng chỉ', issuer: 'Đơn vị cấp', companyName: 'Doanh nghiệp / Cơ sở', address: 'Địa chỉ', scope: 'Phạm vi', expiry: 'Hiệu lực đến' }
    : { number: 'Certificate number', issuer: 'Issuer', companyName: 'Company / Site', address: 'Address', scope: 'Scope', expiry: 'Valid until' }
  return <section className="certificate-ocr-check" aria-busy={loading}>
    <p role="status">{loading ? (vi ? 'Đã lưu file · Đang đọc thông tin chứng chỉ…' : 'File saved · Reading certificate…')
      : report?.status === 'Read' ? (vi ? 'Đã đọc OCR · Chờ đối chiếu nguồn cấp' : 'OCR read · Awaiting source verification')
        : (vi ? 'Chưa đọc được OCR · Admin có thể kiểm tra bản gốc và nguồn cấp' : 'OCR unavailable · Admin can review the original and issuer source')}</p>
    {!!report && <>
      {!!Object.keys(report.fields).length && <dl>{Object.entries(report.fields).map(([key, value]) => <div key={key}><dt>{names[key] ?? key}</dt><dd>{value}</dd></div>)}</dl>}
      {onApply && !!Object.keys(report.fields).length && <button type="button" onClick={() => onApply(report.fields)}>{vi ? 'Điền thông tin OCR vào biểu mẫu' : 'Apply OCR suggestions'}</button>}
      {!!report.text && <details><summary>{vi ? 'Xem nội dung OCR' : 'View OCR text'}</summary><pre>{report.text}</pre></details>}
      <small>{vi ? 'OCR chỉ hỗ trợ đọc thông tin; kết quả xác minh cần đối chiếu nguồn cấp.' : 'OCR extracts information. Verification requires checking the issuer source.'} · {new Date(report.checkedAt).toLocaleString(locale)}</small>
    </>}
    {!loading && report?.status !== 'Read' && <button type="button" onClick={() => setAttempt(value => value + 1)}>{vi ? 'Đọc OCR lại' : 'Retry OCR'}</button>}
  </section>
}
