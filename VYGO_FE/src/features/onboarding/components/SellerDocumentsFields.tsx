import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { AuthUser } from '../../auth/api/authApi'
import {
  popularCertificates,
  removeSellerFile,
  sellerDraftId,
  sellerVerificationLevel,
} from '../model/sellerOnboarding'
import type { SellerAttachment, SellerCertificate, SellerOnboarding } from '../model/sellerOnboarding'
import SellerCertificateDialog from './SellerCertificateDialog'
import SellerCertificateCard from './SellerCertificateCard'
import SellerFilePicker from './SellerFilePicker'
import type { BusinessIdentity } from './BusinessDocumentCheck'
import SellerVerificationSummary from './SellerVerificationSummary'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { sellerOnboardingMessages } from '../i18n/sellerOnboardingMessages'
import { usePendingUploads } from '../model/uploadActivity'
import { saveRemoteDraft } from '../api/onboardingApi'
import '../styles/seller-onboarding.css'

export default function SellerDocumentsFields({
  user,
  draft,
  approvedCertificates,
  trustLevel,
  errors,
  onChange,
  canSendCertificate,
  onSendCertificate,
  onSendLegalDocument,
  onRemoveCertificate,
  showDeclaration = true,
  onStorageError,
  busy = false,
}: {
  user: AuthUser
  draft: SellerOnboarding
  approvedCertificates?: ReadonlyMap<string, SellerCertificate>
  trustLevel?: number
  errors: Record<string, string>
  onChange: (update: Partial<SellerOnboarding>) => void
  canSendCertificate?: (certificate: SellerCertificate) => boolean
  onSendCertificate?: (draft: SellerOnboarding, certificateId: string) => Promise<void>
  onSendLegalDocument?: (draft: SellerOnboarding) => Promise<void>
  onRemoveCertificate?: (certificate: SellerCertificate) => void
  showDeclaration?: boolean
  onStorageError: () => void
  busy?: boolean
}) {
  const { locale } = useLocale()
  const copy = sellerOnboardingMessages[locale]
  const documents = new Map(draft.certificates.map((certificate) => [certificate.id, certificate]))
  for (const [id, certificate] of approvedCertificates ?? []) documents.set(id, certificate)
  const certificates = [...documents.values()]
  const farmer = draft.company.businessType === 'farmer'
  const pendingUploads = usePendingUploads(user.id)
  const [certificateModal, setCertificateModal] = useState<SellerCertificate | null>(null)
  const [addingCertificate, setAddingCertificate] = useState(false)
  const [certificateViewing, setCertificateViewing] = useState(false)
  const viewingApproved = certificateModal !== null && approvedCertificates?.has(certificateModal.id)
  const change = onChange
  const error = (key: string) =>
    errors[key] && (
      <span className="seller-error" id={`seller-${key}-error`} role="alert">
        {copy[errors[key] as 'required']}
      </span>
    )
  async function replaceFile(old: SellerAttachment | null, value: SellerAttachment | null, apply: () => void) {
    apply()
    if (old && old.id !== value?.id) await removeSellerFile(user.id, old)
  }
  async function sendLegalDocument(file: SellerAttachment, identity: Partial<BusinessIdentity>) {
    if (!onSendLegalDocument) return
    const company = { ...draft.company }
    for (const field of ['taxId', 'companyName', 'address'] as const) {
      const value = identity[field]
      if (!company[field].trim() && value) company[field] = value
    }
    const next = { ...draft, company, license: file }
    await onSendLegalDocument({ ...next, requestedLevel: sellerVerificationLevel(next) })
    if (draft.license && draft.license.id !== file.id) void removeSellerFile(user.id, draft.license)
  }
  function addCertificate(name = '') {
    if (draft.certificates.length >= 30) return
    setAddingCertificate(true)
    setCertificateViewing(false)
    setCertificateModal({ id: sellerDraftId(), name, number: '', issuer: '', scope: '', expiry: '', file: null })
  }
  async function saveCertificate(certificate: SellerCertificate) {
    const previous = draft.certificates.find((item) => item.id === certificate.id)
    const update = {
      certificates: previous
        ? draft.certificates.map((item) => (item.id === certificate.id ? certificate : item))
        : [...draft.certificates, certificate],
      declaration: false,
    }
    const next = { ...draft, ...update }
    if (onSendCertificate && canSendCertificate?.(certificate)) {
      await onSendCertificate(next, certificate.id)
    } else {
      if (!previous) {
        await saveRemoteDraft(user.id, 'Seller', { ...next, requestedLevel: sellerVerificationLevel(next) })
      }
      change(update)
    }
    if (previous?.file && previous.file.id !== certificate.file?.id) void removeSellerFile(user.id, previous.file)
  }
  return (
    <>
      <div className="seller-documents">
        {farmer && (
          <p className="seller-warning">
            {locale === 'vi'
              ? 'Hồ sơ nông dân có thể hoàn tất ở L0. Bộ giấy tờ riêng để cấp L1 đang được xây dựng.'
              : 'Farmers can complete at L0. A dedicated L1 document policy is being prepared.'}
          </p>
        )}
        <section className="seller-document-section" id="seller-license" tabIndex={-1}>
          <div className="seller-section-heading">
            <h2>
              <b>1</b>
              {copy.licenseTitle}
              {draft.requestedLevel !== '0' && ' *'}
            </h2>
            <span className="seller-tag seller-required-badge">{copy.requiredL1Badge}</span>
          </div>
          <SellerFilePicker
            userId={user.id}
            value={draft.license}
            title={copy.requiredL1}
            onApplyBusinessIdentity={(identity) =>
              change({ company: { ...draft.company, ...identity }, declaration: false })
            }
            onSubmitBusinessDocument={onSendLegalDocument && !farmer ? sendLegalDocument : undefined}
            onStorageError={onStorageError}
            onChange={(value) => {
              void replaceFile(draft.license, value, () => change({ license: value, declaration: false }))
            }}
          />
          {error('license')}
        </section>
        <section className="seller-document-section" id="seller-certificates" tabIndex={-1}>
          <div className="seller-section-heading">
            <h2>
              <b>2</b>
              {copy.certificatesTitle}
            </h2>
            <span className="seller-tag seller-upgrade-badge">{copy.certificateUpgradeBadge}</span>
          </div>
          <div className="seller-certificate-quick-add">
            <p className="seller-small-label">{copy.popular}</p>
            <div className="seller-certificate-suggestions">
              {popularCertificates.map((name) => (
                <button
                  type="button"
                  key={name}
                  disabled={
                    draft.certificates.length >= 30 ||
                    certificates.some((c) => c.name.trim().toLowerCase() === name.toLowerCase())
                  }
                  onClick={() => addCertificate(name)}
                >
                  <OverviewIcon name="plus" size={14} />
                  {name}
                </button>
              ))}
              <button
                className="seller-add-certificate"
                type="button"
                disabled={draft.certificates.length >= 30}
                onClick={() => addCertificate()}
              >
                <OverviewIcon name="plus" size={14} />
                {copy.addCertificate}
              </button>
            </div>
          </div>
          {certificates.map((certificate, index) => (
            <SellerCertificateCard
              key={certificate.id}
              userId={user.id}
              certificate={certificate}
              index={index}
              approved={approvedCertificates?.has(certificate.id)}
              onView={() => {
                setCertificateModal(certificate)
                setAddingCertificate(false)
                setCertificateViewing(true)
              }}
              onEdit={() => {
                setCertificateModal(certificate)
                setAddingCertificate(false)
                setCertificateViewing(false)
              }}
              onRemove={() => {
                if (onRemoveCertificate) {
                  onRemoveCertificate(certificate)
                  return
                }
                change({
                  certificates: draft.certificates.filter((item) => item.id !== certificate.id),
                  declaration: false,
                })
                if (certificate.file) void removeSellerFile(user.id, certificate.file)
              }}
            />
          ))}
          {error('certificates')}
        </section>
        <section className="seller-document-section">
          <div className="seller-section-heading">
            <h2>
              <b>3</b>
              {copy.codesTitle}
            </h2>
            <span className="seller-tag">{copy.optional}</span>
          </div>
          <div className="seller-form-grid seller-codes-grid">
            {(['puc', 'phc'] as const).map((key) => (
              <div className="seller-field" data-field-size="code" key={key}>
                <label htmlFor={`seller-${key}`}>{copy[key]}</label>
                <input
                  id={`seller-${key}`}
                  maxLength={200}
                  value={draft[key]}
                  onChange={(e) => change({ [key]: e.target.value })}
                />
              </div>
            ))}
          </div>
        </section>
        <SellerVerificationSummary draft={{ ...draft, certificates }} trustLevel={trustLevel} />
        {showDeclaration && (
          <>
            <label className="seller-check seller-declaration">
              <input
                id="seller-declaration"
                type="checkbox"
                checked={draft.declaration}
                aria-invalid={Boolean(errors.declaration)}
                aria-describedby={errors.declaration ? 'seller-declaration-error' : undefined}
                onChange={(e) => change({ declaration: e.target.checked })}
              />
              <span>{copy.declaration}</span>
            </label>
            {error('declaration')}
          </>
        )}
      </div>
      {certificateModal &&
        createPortal(
          <SellerCertificateDialog
            key={certificateModal.id}
            initial={certificateModal}
            userId={user.id}
            editing={!addingCertificate}
            viewing={certificateViewing}
            onClose={() => {
              setCertificateModal(null)
              setCertificateViewing(false)
            }}
            onEdit={viewingApproved ? undefined : () => setCertificateViewing(false)}
            onCreate={
              draft.certificates.length < 30 && !busy && pendingUploads === 0 ? () => addCertificate() : undefined
            }
            onSave={saveCertificate}
            automaticUpload={addingCertificate}
            saveLabel={onSendCertificate && canSendCertificate?.(certificateModal) ? copy.sendForReview : undefined}
            onStorageError={onStorageError}
          />,
          document.body,
        )}
    </>
  )
}
