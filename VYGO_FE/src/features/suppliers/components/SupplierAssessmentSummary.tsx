import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { suppliersApi } from '../api/suppliersApi'
import type { Supplier, SupplierTrustReport } from '../api/suppliersApi'
import { trustDate } from '../model/trustPresentation'
import { TrustBadge } from './SupplierCard'
import SupplierTrustReportPanel from './SupplierTrustReportPanel'
import PublicStorefrontSections from './PublicStorefrontSections'
import '../styles/supplier-assessment.css'

function AssessmentDialog({
  profile,
  onRefresh,
  onClose,
}: {
  profile: Supplier
  onRefresh: (report: SupplierTrustReport) => void
  onClose: () => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const dialog = useRef<HTMLDialogElement>(null)
  const [report, setReport] = useState<SupplierTrustReport | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useLayoutEffect(() => {
    const element = dialog.current!
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    element.showModal()
    return () => {
      element.close()
      document.body.style.overflow = previous
    }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    void suppliersApi
      .trustReport(profile.id, AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]))
      .then((latest) => {
        if (!controller.signal.aborted) {
          setReport(latest)
          onRefresh(latest)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [profile.id, onRefresh, attempt])
  return (
    <dialog
      ref={dialog}
      id="supplier-assessment-dialog"
      className="assessment-report-dialog"
      aria-labelledby="assessment-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <header className="assessment-dialog-heading">
        <span className="assessment-dialog-symbol">
          <OverviewIcon name="document" size={24} />
        </span>
        <div>
          <p>{vi ? 'BÁO CÁO ĐÁNH GIÁ NHÀ CUNG CẤP' : 'SUPPLIER ASSESSMENT REPORT'}</p>
          <h2 id="assessment-dialog-title">{profile.displayName}</h2>
        </div>
        <button
          type="button"
          className="assessment-dialog-close"
          autoFocus
          onClick={onClose}
          aria-label={vi ? 'Đóng báo cáo' : 'Close report'}
        >
          <OverviewIcon name="close" size={21} />
        </button>
      </header>
      <div className="assessment-dialog-body">
        {error ? (
          <div className="assessment-dialog-state" role="alert">
            <OverviewIcon name="info" size={28} />
            <h3>{vi ? 'Chưa mở được báo cáo hiện tại' : 'Current report unavailable'}</h3>
            <p>
              {vi
                ? 'Hồ sơ có thể đã thay đổi hoặc không còn công khai. Hãy thử tải lại để xem kết quả mới nhất.'
                : 'The profile may have changed or become unavailable. Retry to view the latest results.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setError(false)
                setAttempt((value) => value + 1)
              }}
            >
              {vi ? 'Thử lại' : 'Retry'}
            </button>
          </div>
        ) : report ? (
          <>
            <SupplierTrustReportPanel
              profile={{ ...profile, trustLevel: report.level, trustReport: report }}
              headingId="assessment-report-heading"
              onRefresh={(latest) => {
                setReport(latest)
                onRefresh(latest)
              }}
            />
            <PublicStorefrontSections profile={profile} section="verification" showReviewedCertificates={false} />
          </>
        ) : (
          <div className="assessment-dialog-state" role="status">
            <OverviewIcon name="refresh" size={25} />
            <p>{vi ? 'Đang lấy kết quả thẩm định mới nhất…' : 'Loading the latest assessment results…'}</p>
          </div>
        )}
      </div>
    </dialog>
  )
}

export default function SupplierAssessmentSummary({
  profile,
  onRefresh,
}: {
  profile: Supplier
  onRefresh: (report: SupplierTrustReport) => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [open, setOpen] = useState(false)
  const report = profile.trustReport
  const checks = report?.checks ?? []
  const reviewed = checks
    .map((check) => check.reviewedAt)
    .filter((value): value is string => !!value && Number.isFinite(Date.parse(value)))
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0]
  return (
    <>
      <section
        className="assessment-summary"
        aria-label={vi ? 'Tóm tắt đánh giá nhà cung cấp' : 'Supplier assessment summary'}
      >
        <div className="assessment-summary-heading">
          <div>
            <div className="sd-section-kicker">
              <span>05 /</span>
              {vi ? 'XÁC MINH HỒ SƠ' : 'PROFILE VERIFICATION'}
            </div>
            <h2>{vi ? 'Đánh giá nhà cung cấp' : 'Supplier assessment'}</h2>
          </div>
          <button
            className="assessment-open-report"
            type="button"
            onClick={() => setOpen(true)}
            aria-haspopup="dialog"
            aria-controls="supplier-assessment-dialog"
          >
            <OverviewIcon name="document" size={17} />
            <span>{vi ? 'Xem báo cáo đánh giá' : 'View assessment report'}</span>
            <OverviewIcon name="arrow" size={17} />
          </button>
        </div>
        <dl className="storefront-public-specs">
          <div>
            <dt>{vi ? 'Cấp xác minh' : 'Verification level'}</dt>
            <dd>
              <button
                className="assessment-badge-button"
                type="button"
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
                aria-controls="supplier-assessment-dialog"
                aria-label={
                  vi
                    ? `Xem căn cứ cấp L${report?.level ?? profile.trustLevel}`
                    : `View evidence for level L${report?.level ?? profile.trustLevel}`
                }
              >
                <TrustBadge level={report?.level ?? profile.trustLevel} featured />
              </button>
            </dd>
          </div>
          <div>
            <dt>{vi ? 'Đối chiếu gần nhất' : 'Latest review'}</dt>
            <dd>
              {reviewed ? (
                <time dateTime={reviewed}>{trustDate(reviewed, locale)}</time>
              ) : vi ? (
                'Chưa công bố'
              ) : (
                'Not published'
              )}
            </dd>
          </div>
        </dl>
      </section>
      {open && <AssessmentDialog profile={profile} onRefresh={onRefresh} onClose={() => setOpen(false)} />}
    </>
  )
}
