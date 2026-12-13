import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { AuthUser } from '../../auth/api/authApi'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { sellerOnboardingMessages } from '../i18n/sellerOnboardingMessages'
import { onboardingError, saveRemoteDraft, useOnboardingSave } from '../api/onboardingApi'
import {
  readSellerOnboarding,
  removeSellerFile,
  saveSellerOnboarding,
  sellerVerificationLevel,
} from '../model/sellerOnboarding'
import type { SellerCertificate, SellerOnboarding } from '../model/sellerOnboarding'
import { usePendingUploads } from '../model/uploadActivity'
import OnboardingSaveStatus from './OnboardingSaveStatus'
import SellerDocumentsFields from './SellerDocumentsFields'
import '../styles/seller-documents-editor.css'
import { verificationApi } from '../api/verificationApi'
import type { VerificationCase } from '../api/onboardingApi'
import { canSubmitDocumentCertificate, submitSellerDocuments } from '../model/documentSubmission'

export default function SellerDocumentsEditor({
  user,
  trustLevel,
  onClose,
  onSubmitted,
  onCertificatesChanged,
}: {
  user: AuthUser
  trustLevel: number
  onClose: () => void
  onSubmitted: () => void
  onCertificatesChanged: (removedId: string) => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const copy = sellerOnboardingMessages[locale]
  const [owner] = useState(user)
  const [stored, setDraft] = useState(() => readSellerOnboarding(user))
  const [hasLocalChanges, setHasLocalChanges] = useState(false)
  const draft = { ...stored, requestedLevel: sellerVerificationLevel(stored) }
  const [storageError, setStorageError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [removingCertificate, setRemovingCertificate] = useState(false)
  const [removeError, setRemoveError] = useState('')
  const [cases, setCases] = useState<VerificationCase[]>([])
  const approvedCertificates = new Map<string, SellerCertificate>()
  for (const record of cases) {
    if (record.requestedLevel !== 2 || record.status !== 'Approved') continue
    for (const certificate of record.snapshot.certificates) {
      if (!approvedCertificates.has(certificate.id)) approvedCertificates.set(certificate.id, certificate)
    }
  }
  const [caseState, setCaseState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [caseAttempt, setCaseAttempt] = useState(0)
  const [openedAt] = useState(() => Date.now())
  const uploads = usePendingUploads(user.id)
  const processing = busy || removingCertificate
  const canSendLegal = !!draft.license && draft.company.businessType !== 'farmer'
  const remoteSave = useOnboardingSave(user.id, 'Seller', draft, hasLocalChanges && !processing)
  const closingDisabled = processing || uploads > 0 || (hasLocalChanges && remoteSave.status === 'saving')
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const controller = new AbortController()
    void verificationApi
      .cases(false, controller.signal)
      .then((records) => {
        if (controller.signal.aborted) return
        setCases(records)
        setCaseState('ready')
      })
      .catch(() => {
        if (!controller.signal.aborted) setCaseState('error')
      })
    return () => controller.abort()
  }, [owner, caseAttempt])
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

  async function sendDocuments(current: SellerOnboarding, certificateIds: string[]) {
    setBusy(true)
    try {
      documentsSubmitted(await submitSellerDocuments(user, current, certificateIds))
    } finally {
      setBusy(false)
    }
  }

  function documentsSubmitted(saved: SellerOnboarding) {
    setDraft(saved)
    setHasLocalChanges(false)
    setCaseAttempt((value) => value + 1)
    onSubmitted()
  }

  async function removeCertificate(certificate: SellerCertificate) {
    if (processing || uploads > 0) return
    setRemovingCertificate(true)
    setRemoveError('')
    const updated = {
      ...draft,
      certificates: draft.certificates.filter((item) => item.id !== certificate.id),
      declaration: false,
    }
    try {
      updated.requestedLevel = sellerVerificationLevel(updated)
      const result = await saveRemoteDraft(user.id, 'Seller', updated)
      const saved = { ...(result.draft as SellerOnboarding), completed: result.completed }
      setDraft(saved)
      setHasLocalChanges(false)
      if (!saveSellerOnboarding(user, saved)) setStorageError(true)
      setCaseAttempt((value) => value + 1)
      onCertificatesChanged(certificate.id)
      if (certificate.file && !saved.certificates.some((item) => item.file?.id === certificate.file?.id))
        void removeSellerFile(user.id, certificate.file)
    } catch (cause) {
      setRemoveError(onboardingError(cause, vi))
    } finally {
      setRemovingCertificate(false)
    }
  }

  function change(update: Partial<SellerOnboarding>) {
    const next = { ...draft, ...update }
    setDraft(next)
    setHasLocalChanges(true)
    if (!saveSellerOnboarding(user, next)) setStorageError(true)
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
        {hasLocalChanges && <OnboardingSaveStatus {...remoteSave} />}
        {storageError && <ToastNotice variant="warning">{copy.storageError}</ToastNotice>}
        {busy && (
          <p className="seller-warning" role="status">
            {vi ? 'Đang gửi hồ sơ xét duyệt…' : 'Submitting documents for review…'}
          </p>
        )}
        {removingCertificate && (
          <p className="seller-warning" role="status">
            {vi ? 'Đang xóa chứng nhận…' : 'Removing certificate…'}
          </p>
        )}
        {removeError && (
          <p className="seller-warning" role="alert">
            {removeError}
          </p>
        )}
        {caseState === 'loading' && (
          <p className="seller-warning" role="status">
            {vi ? 'Đang tải thông tin hồ sơ…' : 'Loading profile information…'}
          </p>
        )}
        {caseState === 'error' && (
          <ToastNotice variant="error">
            {vi ? 'Chưa tải được thông tin hồ sơ.' : 'Could not load profile information.'}{' '}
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
        <div className="verification-document-fields">
          <fieldset disabled={processing} className="onboarding-form-fields">
            {caseState === 'ready' && (
              <SellerDocumentsFields
                user={user}
                draft={draft}
                approvedCertificates={approvedCertificates}
                trustLevel={trustLevel}
                errors={{}}
                onChange={change}
                onRemoveCertificate={(certificate) => void removeCertificate(certificate)}
                canSendCertificate={(certificate) =>
                  canSendLegal && canSubmitDocumentCertificate(certificate, cases, openedAt)
                }
                onSendCertificate={(next, certificateId) => sendDocuments(next, [certificateId])}
                onSendLegalDocument={(next) => sendDocuments(next, [])}
                showDeclaration={false}
                onStorageError={() => setStorageError(true)}
                busy={processing}
              />
            )}
          </fieldset>
          <div className="seller-actions">
            <button className="seller-secondary" type="button" disabled={closingDisabled} onClick={onClose}>
              {vi ? 'Đóng' : 'Close'}
            </button>
          </div>
        </div>
      </section>
    </dialog>,
    document.body,
  )
}
