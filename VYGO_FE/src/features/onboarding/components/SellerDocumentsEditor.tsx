import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { createPortal } from 'react-dom'
import type { AuthUser } from '../../auth/api/authApi'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { sellerOnboardingMessages } from '../../../shared/i18n/sellerOnboardingMessages'
import { completeOnboarding, onboardingError, useOnboardingSave } from '../api/onboardingApi'
import { readSellerOnboarding, saveSellerOnboarding, sellerVerificationLevel } from '../model/sellerOnboarding'
import type { SellerOnboarding } from '../model/sellerOnboarding'
import { usePendingUploads } from '../model/uploadActivity'
import { validateSellerDocuments } from '../model/validateSellerDocuments'
import OnboardingSaveStatus from './OnboardingSaveStatus'
import SellerDocumentsFields from './SellerDocumentsFields'
import '../styles/seller-documents-editor.css'
import { request } from '../../../shared/api/client'
import type { VerificationCase } from '../api/onboardingApi'
import { certificateState, certificateStates, sameCertificate } from '../../suppliers/model/certificateRegister'
import { canSubmitDocumentCertificate, needsLegalSubmission } from '../model/documentSubmission'

export default function SellerDocumentsEditor({
  user,
  onClose,
  onSubmitted,
}: {
  user: AuthUser
  onClose: () => void
  onSubmitted: () => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const copy = sellerOnboardingMessages[locale]
  const [owner] = useState(user)
  const [stored, setDraft] = useState(() => readSellerOnboarding(user))
  const draft = { ...stored, requestedLevel: sellerVerificationLevel(stored) }
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [storageError, setStorageError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [cases, setCases] = useState<VerificationCase[]>([])
  const [caseState, setCaseState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [caseAttempt, setCaseAttempt] = useState(0)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [now, setNow] = useState(Date.now)
  const uploads = usePendingUploads(user.id)
  const remoteSave = useOnboardingSave(user.id, 'Seller', draft, !busy)
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const closingDisabled = busy || uploads > 0 || remoteSave.status === 'saving'
  const selectedCertificates = draft.certificates.filter(
    (certificate) => selectedIds.includes(certificate.id) && canSubmitDocumentCertificate(certificate, cases, now),
  )
  const legalChanged = needsLegalSubmission(draft, cases)
  useEffect(() => {
    const controller = new AbortController()
    void request<VerificationCase[]>('/api/v1/onboarding/verification', { signal: controller.signal })
      .then((records) => {
        if (controller.signal.aborted) return
        setCases(records)
        setSelectedIds(
          readSellerOnboarding(owner)
            .certificates.filter(
              (certificate) =>
                canSubmitDocumentCertificate(certificate, records, Date.now()) &&
                certificateState(certificate, records, Date.now()) === 'draft',
            )
            .map((certificate) => certificate.id),
        )
        setCaseState('ready')
      })
      .catch(() => {
        if (!controller.signal.aborted) setCaseState('error')
      })
    return () => controller.abort()
  }, [owner, caseAttempt])
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    const element = dialog.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    element?.showModal()
    heading.current?.focus()
    return () => {
      element?.close()
      document.body.style.overflow = overflow
      previous?.focus({ preventScroll: true })
    }
  }, [])

  function change(update: Partial<SellerOnboarding>) {
    const next = { ...draft, ...update }
    if (update.certificates) {
      const changedIds = update.certificates
        .filter((certificate) => {
          const previous = draft.certificates.find((item) => item.id === certificate.id)
          return (
            (!previous || !sameCertificate(previous, certificate)) &&
            canSubmitDocumentCertificate(certificate, cases, Date.now())
          )
        })
        .map((certificate) => certificate.id)
      setSelectedIds((current) =>
        [...new Set([...current, ...changedIds])].filter((id) =>
          next.certificates.some((certificate) => certificate.id === id),
        ),
      )
    }
    setDraft(next)
    setErrors({})
    setError('')
    if (!saveSellerOnboarding(user, next)) setStorageError(true)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || uploads || caseState !== 'ready') return
    if (!selectedCertificates.length && !legalChanged) return
    const invalid = validateSellerDocuments({
      ...draft,
      certificates: selectedCertificates,
      requestedLevel: selectedCertificates.length ? '2' : '1',
    })
    if (!draft.license) invalid.license = 'fileRequired'
    setErrors(invalid)
    if (Object.keys(invalid).length) {
      document.getElementById(`seller-${Object.keys(invalid)[0]}`)?.focus()
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await completeOnboarding(
        user.id,
        'Seller',
        draft,
        selectedCertificates.map((certificate) => certificate.id),
      )
      saveSellerOnboarding(user, { ...(result.onboarding.draft as SellerOnboarding), completed: true })
      onSubmitted()
    } catch (cause) {
      setError(onboardingError(cause, vi))
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="seller-onboarding verification-document-editor"
      id="verification-document-editor"
      aria-labelledby="verification-editor-title"
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        if (!closingDisabled) onClose()
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget || closingDisabled) return
        const bounds = event.currentTarget.getBoundingClientRect()
        if (
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom
        )
          onClose()
      }}
    >
      <section className="seller-panel seller-verification-panel" aria-labelledby="verification-editor-title">
        <div className="seller-panel-heading">
          <h2 id="verification-editor-title" tabIndex={-1} ref={heading}>
            {vi ? 'Cập nhật giấy tờ' : 'Update documents'}
          </h2>
          <button
            className="verification-editor-close"
            type="button"
            disabled={closingDisabled}
            onClick={onClose}
            aria-label={vi ? 'Đóng form' : 'Close form'}
          >
            <OverviewIcon name="close" size={20} />
          </button>
        </div>
        <OnboardingSaveStatus {...remoteSave} />
        {storageError && <ToastNotice variant="warning">{copy.storageError}</ToastNotice>}
        {error && <ToastNotice variant="error">{error}</ToastNotice>}
        <form
          onSubmit={(event) => {
            void submit(event)
          }}
          noValidate
        >
          <fieldset disabled={busy} className="onboarding-form-fields">
            <SellerDocumentsFields
              user={user}
              draft={draft}
              errors={errors}
              onChange={change}
              onStorageError={() => setStorageError(true)}
              busy={busy}
            />
            <section className="verification-submit-selection" aria-labelledby="verification-submit-selection-title">
              <h3 id="verification-submit-selection-title">{vi ? 'Nội dung gửi lần này' : 'Documents to submit'}</h3>
              {caseState === 'loading' && (
                <p role="status">{vi ? 'Đang tải trạng thái hồ sơ…' : 'Loading submission statuses…'}</p>
              )}
              {caseState === 'error' && (
                <ToastNotice variant="error">
                  {vi ? 'Chưa tải được trạng thái hồ sơ.' : 'Could not load submission statuses.'}{' '}
                  <button
                    type="button"
                    className="seller-text-button"
                    onClick={() => {
                      setCaseState('loading')
                      setCaseAttempt((value) => value + 1)
                    }}
                  >
                    {vi ? 'Thử lại' : 'Retry'}
                  </button>
                </ToastNotice>
              )}
              {caseState === 'ready' && (
                <>
                  <p>
                    {legalChanged
                      ? vi
                        ? 'Giấy tờ pháp lý mới sẽ được gửi xét duyệt.'
                        : 'New legal documents will be submitted for review.'
                      : vi
                        ? 'Giữ nguyên hồ sơ pháp lý đã gửi.'
                        : 'Your existing legal submission is preserved.'}
                  </p>
                  {draft.certificates.map((certificate) => {
                    const state = certificateState(certificate, cases, now)
                    const eligible = canSubmitDocumentCertificate(certificate, cases, now)
                    return (
                      <label className="verification-submit-certificate" key={certificate.id}>
                        <input
                          type="checkbox"
                          checked={eligible && selectedIds.includes(certificate.id)}
                          disabled={!eligible}
                          onChange={(event) => {
                            setSelectedIds((current) =>
                              event.target.checked
                                ? [...current, certificate.id]
                                : current.filter((id) => id !== certificate.id),
                            )
                            change({ declaration: false })
                          }}
                        />
                        <span>
                          {certificate.name}
                          <small>{certificateStates[state][vi ? 0 : 1]}</small>
                        </span>
                      </label>
                    )
                  })}
                  {!selectedCertificates.length && !legalChanged && (
                    <p role="status">
                      {vi
                        ? 'Chưa có giấy tờ mới để gửi. Thêm hoặc chọn chứng nhận cần thẩm định.'
                        : 'No new documents to submit. Add or select a certificate for review.'}
                    </p>
                  )}
                </>
              )}
            </section>
            <div className="seller-actions">
              <button className="seller-secondary" type="button" disabled={closingDisabled} onClick={onClose}>
                {vi ? 'Đóng' : 'Close'}
              </button>
              <button
                className="seller-primary"
                type="submit"
                disabled={
                  busy ||
                  uploads > 0 ||
                  remoteSave.status === 'conflict' ||
                  caseState !== 'ready' ||
                  (!selectedCertificates.length && !legalChanged)
                }
              >
                {uploads
                  ? copy.savingFile
                  : busy
                    ? vi
                      ? 'Đang gửi…'
                      : 'Submitting…'
                    : selectedCertificates.length
                      ? vi
                        ? `Gửi ${selectedCertificates.length} chứng nhận`
                        : `Submit ${selectedCertificates.length} certificates`
                      : vi
                        ? 'Gửi giấy tờ pháp lý'
                        : 'Submit legal documents'}
              </button>
            </div>
          </fieldset>
        </form>
      </section>
    </dialog>,
    document.body,
  )
}
