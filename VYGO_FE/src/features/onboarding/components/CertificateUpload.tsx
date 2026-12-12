import { useEffect, useRef, useState } from 'react'
import { parseCalendarDate } from '../../../shared/i18n/calendarDate'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { onboardingError } from '../api/onboardingApi'
import { sellerOnboardingMessages } from '../i18n/sellerOnboardingMessages'
import { readCertificate } from '../model/certificateVerification'
import { removeSellerFile } from '../model/sellerOnboarding'
import type { SellerAttachment, SellerCertificate } from '../model/sellerOnboarding'
import { usePendingUploads } from '../model/uploadActivity'
import SellerFilePicker from './SellerFilePicker'
import SellerCertificateReadFields from './SellerCertificateReadFields'
import type { CertificateReadField } from './SellerCertificateReadFields'

const textFields = ['name', 'number', 'issuer', 'scope'] as const
const pause = (duration: number) => new Promise<void>((resolve) => window.setTimeout(resolve, duration))

export default function CertificateUpload({
  initial,
  userId,
  forReview,
  onSave,
  onClose,
  onBusyChange,
  onStorageError,
}: {
  initial: SellerCertificate
  userId: string
  forReview: boolean
  onSave: (certificate: SellerCertificate) => void | Promise<void>
  onClose: () => void
  onBusyChange: (busy: boolean) => void
  onStorageError: () => void
}) {
  const { locale } = useLocale()
  const copy = sellerOnboardingMessages[locale]
  const pendingUploads = usePendingUploads(userId)
  const [file, setFile] = useState<SellerAttachment | null>(null)
  const [preview, setPreview] = useState<{ certificate: SellerCertificate; fillingField?: CertificateReadField }>({
    certificate: initial,
  })
  const [progress, setProgress] = useState('')
  const [closing, setClosing] = useState(false)
  const [failure, setFailure] = useState<{ message: string; retry?: 'read' | 'save' }>()
  const active = useRef(false)
  const running = useRef(false)
  const sending = useRef(false)
  const unsubmittedFile = useRef<SellerAttachment | null>(null)
  const prepared = useRef<SellerCertificate | null>(null)

  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
      if (!sending.current && unsubmittedFile.current) void removeSellerFile(userId, unsubmittedFile.current)
    }
  }, [userId])

  async function process(file: SellerAttachment, reread = false) {
    if (running.current) return
    running.current = true
    onBusyChange(true)
    setFailure(undefined)
    try {
      if (reread) prepared.current = null
      if (!prepared.current) {
        const draft = { ...initial, file }
        setPreview({ certificate: { ...draft } })
        setProgress(copy.certificateReading)
        const report = await readCertificate(file.id)
        if (!active.current) return
        if (report.status !== 'Read') {
          setFailure({ message: copy.certificateReadFailed, retry: 'read' })
          return
        }

        const fields = report.fields
        for (const field of textFields) {
          const value = fields[field]?.trim().slice(0, 200)
          if (!value) continue
          draft[field] = value
          setPreview({ certificate: { ...draft }, fillingField: field })
          setProgress(copy.certificateFilling[field])
          await pause(320)
          if (!active.current) return
        }

        draft.expiry = parseCalendarDate(fields.expiry ?? '', 'en')
        draft.noExpiry = !draft.expiry && fields.noExpiry === 'true'
        if (draft.expiry || draft.noExpiry) {
          setPreview({ certificate: { ...draft }, fillingField: 'expiry' })
          setProgress(copy.certificateFilling.expiry)
          await pause(320)
          if (!active.current) return
        }
        setPreview({ certificate: draft })

        const now = new Date()
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
        if (draft.name.trim().length < 2 || !draft.number || draft.issuer.length < 2 || draft.scope.length < 2) {
          setFailure({ message: copy.certificateReadingIncomplete })
          return
        }
        if (!draft.noExpiry && (!draft.expiry || draft.expiry < today)) {
          setFailure({ message: draft.expiry ? copy.certificateExpired : copy.certificateReadingIncomplete })
          return
        }
        prepared.current = draft
      }

      setProgress(forReview ? copy.certificateSubmitting : copy.certificateSavingDraft)
      sending.current = true
      await onSave(prepared.current)
      unsubmittedFile.current = null
      if (!active.current) return
      setProgress(forReview ? copy.certificateSubmitted : copy.certificateDraftSaved)
      await pause(1100)
      if (active.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setClosing(true)
        await pause(220)
      }
      if (active.current) onClose()
    } catch (error) {
      if (active.current) {
        setFailure(
          sending.current
            ? { message: onboardingError(error, locale === 'vi'), retry: 'save' }
            : { message: copy.certificateReadFailed, retry: 'read' },
        )
      } else if (unsubmittedFile.current) {
        void removeSellerFile(userId, unsubmittedFile.current)
      }
    } finally {
      sending.current = false
      running.current = false
      if (active.current) {
        setProgress('')
        onBusyChange(false)
      }
    }
  }

  const status = progress || (pendingUploads ? copy.savingFile : '')
  return (
    <div className={`certificate-upload${closing ? ' is-closing' : ''}`}>
      <SellerCertificateReadFields certificate={preview.certificate} fillingField={preview.fillingField} />
      <section className="seller-certificate-dialog-file" data-field-size="standard" aria-busy={Boolean(status)}>
        <h3>{copy.certificateFile}</h3>
        <div className="certificate-upload-picker" hidden={Boolean(progress)}>
          <SellerFilePicker
            userId={userId}
            value={file}
            inline
            onStorageError={onStorageError}
            onChange={(value) => {
              if (file && file.id !== value?.id) void removeSellerFile(userId, file)
              unsubmittedFile.current = value
              prepared.current = null
              setPreview({ certificate: initial })
              setFile(value)
              setFailure(undefined)
              if (value) void process(value)
            }}
          />
        </div>
        {progress && <div className="seller-certificate-view-file">{file?.name}</div>}
      </section>
      {status ? (
        <p className="certificate-upload-progress" role="status">
          {status !== copy.certificateSubmitted && status !== copy.certificateDraftSaved && (
            <span className="certificate-ocr-loader" aria-hidden="true" />
          )}
          {status}
        </p>
      ) : (
        <>
          {failure ? (
            <p className="seller-error" role="alert">
              {failure.message}
            </p>
          ) : (
            <p>{forReview ? copy.certificateUploadForReview : copy.certificateUploadForDraft}</p>
          )}
        </>
      )}
      <footer className="seller-actions">
        {!status && file && failure?.retry && (
          <button type="button" className="seller-primary" onClick={() => void process(file, failure.retry === 'read')}>
            {failure.retry === 'read' ? copy.certificateRetryRead : copy.certificateRetrySave}
          </button>
        )}
        <button type="button" className="seller-secondary" onClick={onClose} disabled={Boolean(status)}>
          {copy.close}
        </button>
      </footer>
    </div>
  )
}
