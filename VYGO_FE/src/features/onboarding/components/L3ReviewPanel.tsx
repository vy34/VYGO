import { useId, useState, type ReactNode } from 'react'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import '../styles/l3-review-panel.css'
import type { L3Detail, L3Evidence, L3Review } from '../api/l3Api'
import { countries } from '../../../shared/data/countries'
import { onboardingMessages } from '../../../shared/i18n/onboardingMessages'

type Props = {
  detail: L3Detail
  review: L3Review
  vi: boolean
  editable: boolean
  busy: boolean
  ready: boolean
  approvalPreview: boolean
  issue?: { field: string; message: string }
  onChange: (value: L3Review) => void
  onView: (file: L3Evidence) => void
  evidenceControl: (preview: ReactNode) => ReactNode
  actions?: ReactNode
  decisionFields?: ReactNode
}

export default function L3ReviewPanel({
  detail,
  review,
  vi,
  editable,
  busy,
  ready,
  approvalPreview,
  issue,
  onChange,
  onView,
  evidenceControl,
  actions,
  decisionFields,
}: Props) {
  const draft = detail.draft
  const groupId = useId()
  const [today] = useState(() => new Date().toISOString().slice(0, 10))
  const category =
    onboardingMessages[vi ? 'vi' : 'en'].choices.category.find(([code]) => code === draft.category)?.[1] ??
    draft.category
  const country = countries.find((item) => item.code === draft.country)?.[vi ? 'vi' : 'en'] ?? draft.country
  const tradeDate = draft.tradeDate ? (vi ? draft.tradeDate.split('-').reverse().join('/') : draft.tradeDate) : '—'
  const files = detail.evidence.filter((file) => file.kind !== 'ReferenceCheck')
  const documentKinds: Record<string, string> = {
    Agreement: vi ? 'Hợp đồng / đơn mua' : 'Agreement / PO',
    DeliveryProof: vi ? 'Giao nhận' : 'Delivery',
    BillOfLading: vi ? 'Vận đơn' : 'Bill of lading',
    CertificateOfOrigin: 'C/O',
  }
  const reference = detail.evidence.find((file) => file.id === review.evidenceId && file.kind === 'ReferenceCheck')
  const previewReference = reference && (
    <button
      type="button"
      className="l3-review-preview"
      aria-label={vi ? `Xem bằng chứng xác nhận: ${reference.name}` : `View confirmation evidence: ${reference.name}`}
      title={vi ? 'Xem tệp' : 'View file'}
      disabled={busy || !['Clean', 'Skipped'].includes(reference.scanState)}
      onClick={() => onView(reference)}
    >
      <OverviewIcon name="eye" size={17} />
    </button>
  )
  const update = (key: keyof L3Review, value: string) => onChange({ ...review, [key]: value })
  const checks = [
    {
      result: 'identityResult',
      checked: 'identityChecked',
      label: vi ? 'Chủ thể & đối tác' : 'Entities & partner',
      description: `${detail.legalIdentity?.companyName ?? detail.companyName} ↔ ${draft.partnerCompany}`,
      kinds: ['Agreement', 'BillOfLading'],
    },
    {
      result: 'tradeResult',
      checked: 'tradeChecked',
      label: vi ? 'Chứng từ giao dịch' : 'Trade documents',
      description: [
        draft.tradeReference,
        tradeDate,
        detail.orderEvidence
          ? `${detail.orderEvidence.confirmedDeliveries} ${vi ? 'lần giao nhận đã xác nhận' : 'confirmed deliveries'}`
          : '',
      ]
        .filter(Boolean)
        .join(' · '),
      kinds: ['Agreement', 'DeliveryProof', 'BillOfLading', 'CertificateOfOrigin'],
    },
    {
      result: 'scopeResult',
      checked: 'scopeChecked',
      label: vi ? 'Mặt hàng & nơi giao dịch' : 'Products & destination',
      description: `${category} · ${country} · ${detail.orderEvidence?.items.join(', ') || draft.scope}`,
      kinds: ['DeliveryProof', 'BillOfLading', 'CertificateOfOrigin'],
    },
  ] as const
  const matched = checks.filter(
    (check) => review[check.result] === 'Matched' || (!review[check.result] && review[check.checked]),
  ).length
  const feedback = (field: string) =>
    issue?.field === field && (
      <small className="l3-review-field-error" role="alert">
        {issue.message}
      </small>
    )
  const readiness = approvalPreview
    ? vi
      ? 'Đã cấp L3 (mô phỏng)'
      : 'L3 granted (simulation)'
    : detail.state === 'Approved'
      ? vi
        ? 'Hồ sơ đã được phê duyệt.'
        : 'Application approved.'
      : detail.state === 'ReadyForApproval'
        ? vi
          ? 'Chờ phê duyệt'
          : 'Awaiting approval'
        : ready
          ? vi
            ? 'Sẵn sàng chuyển phê duyệt'
            : 'Ready for approval'
          : vi
            ? 'Chưa đủ thông tin'
            : 'Incomplete'
  return (
    <section className="l3-review-panel" aria-label={vi ? 'Đối chiếu giao dịch' : 'Trade assessment'}>
      <div className="l3-review-source">
        <section className="l3-review-card">
          <header className="l3-review-card-heading">
            <div>
              <OverviewIcon name="briefcase" size={18} />
              <h4>{vi ? 'Hồ sơ đối chiếu' : 'Source application'}</h4>
            </div>
          </header>
          <dl className="l3-review-summary">
            <div>
              <dt>{vi ? 'Doanh nghiệp' : 'Business'}</dt>
              <dd>{detail.legalIdentity?.companyName || detail.companyName || '—'}</dd>
            </div>
            <div>
              <dt>{vi ? 'Mã số thuế' : 'Tax ID'}</dt>
              <dd>{detail.legalIdentity?.taxId || '—'}</dd>
            </div>
            <div>
              <dt>{vi ? 'Đối tác' : 'Partner'}</dt>
              <dd>{draft.partnerCompany || '—'}</dd>
            </div>
            <div>
              <dt>{vi ? 'Số / ngày giao dịch' : 'Reference / date'}</dt>
              <dd>
                {detail.orderEvidence?.number || draft.tradeReference || '—'} · {tradeDate}
              </dd>
            </div>
            <div>
              <dt>{vi ? 'Nhóm hàng / quốc gia' : 'Category / country'}</dt>
              <dd>
                {category || '—'} · {country || '—'}
              </dd>
            </div>
            <div>
              <dt>{vi ? 'Nguồn dữ liệu' : 'Data source'}</dt>
              <dd>
                {detail.orderEvidence
                  ? vi
                    ? 'Đơn VYGO'
                    : 'VYGO order'
                  : vi
                    ? 'Người bán khai báo'
                    : 'Seller supplied'}
              </dd>
            </div>
            {detail.legalIdentity?.address && (
              <div className="l3-review-address">
                <dt>{vi ? 'Địa chỉ' : 'Address'}</dt>
                <dd>{detail.legalIdentity.address}</dd>
              </div>
            )}
          </dl>
          {(detail.validUntil || detail.grantedScope) && (
            <section className="l3-review-granted">
              <h5>{vi ? 'Thông tin đã cấp' : 'Granted verification'}</h5>
              {detail.grantedScope && <p>{detail.grantedScope}</p>}
              {detail.validUntil && <p>{detail.validUntil.slice(0, 10)}</p>}
            </section>
          )}
        </section>
        <section className="l3-review-card l3-review-documents">
          <header className="l3-review-card-heading">
            <div>
              <OverviewIcon name="document" size={18} />
              <h4>{vi ? 'Chứng từ đã nộp' : 'Submitted documents'}</h4>
            </div>
            <span className="l3-review-document-count">
              {files.length} {vi ? 'tệp' : files.length === 1 ? 'file' : 'files'}
            </span>
          </header>
          {files.length ? (
            <ul>
              {files.map((file) => (
                <li key={file.id}>
                  <button
                    type="button"
                    disabled={busy || !['Clean', 'Skipped'].includes(file.scanState)}
                    onClick={() => onView(file)}
                  >
                    <span>
                      <strong>{documentKinds[file.kind] ?? file.kind}</strong>
                      <small>{file.name}</small>
                    </span>
                    <OverviewIcon name="eye" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="l3-review-empty">{vi ? 'Chưa có chứng từ.' : 'No documents submitted.'}</p>
          )}
        </section>
      </div>
      <div className="l3-review-work">
        <section className="l3-review-card">
          <header className="l3-review-card-heading">
            <div>
              <span className="l3-review-step">1</span>
              <h4>{vi ? 'Đối chiếu chứng từ' : 'Assess documents'}</h4>
            </div>
            <span className="l3-review-progress" data-complete={matched === 3}>
              {matched}/3 {vi ? 'khớp' : 'matched'}
            </span>
          </header>
          <div className="l3-review-table-heading" aria-hidden="true">
            <span>{vi ? 'Tiêu chí' : 'Criterion'}</span>
            <span>{vi ? 'Kết quả' : 'Result'}</span>
          </div>
          <fieldset disabled={busy} className="l3-review-checks">
            <legend className="sr-only">{vi ? 'Kết quả đối chiếu' : 'Assessment results'}</legend>
            {checks.map((check) => (
              <div className="l3-review-check" key={check.result} data-review-field={check.result}>
                <div>
                  <strong>{check.label}</strong>
                  <p>{check.description}</p>
                </div>
                <div className="l3-review-choices" role="radiogroup" aria-label={check.label}>
                  {[
                    ['Matched', vi ? 'Khớp' : 'Matched'],
                    ['Mismatch', vi ? 'Sai lệch' : 'Mismatch'],
                    ['Insufficient', vi ? 'Chưa đủ căn cứ' : 'Insufficient'],
                  ].map(([value, label]) => (
                    <label
                      key={value}
                      data-result={value}
                      data-selected={(review[check.result] || (review[check.checked] ? 'Matched' : '')) === value}
                    >
                      <input
                        type="radio"
                        name={`${groupId}-${check.result}`}
                        disabled={!editable}
                        value={value}
                        checked={(review[check.result] || (review[check.checked] ? 'Matched' : '')) === value}
                        onChange={() =>
                          onChange({ ...review, [check.result]: value, [check.checked]: value === 'Matched' })
                        }
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                {feedback(check.result)}
              </div>
            ))}
            <div className="l3-review-notes">
              <label data-field-size="text">
                <span>{vi ? 'Yêu cầu bổ sung / lý do' : 'Requested changes / reason'}</span>
                <textarea
                  disabled={!editable}
                  maxLength={2000}
                  value={review.discrepancyNotes ?? ''}
                  onChange={(event) => update('discrepancyNotes', event.target.value)}
                  placeholder={
                    vi
                      ? 'Tối thiểu 10 ký tự khi gửi yêu cầu hoặc từ chối'
                      : 'At least 10 characters when requesting changes or rejecting'
                  }
                />
              </label>
            </div>
          </fieldset>
        </section>
        <section className="l3-review-card">
          <header className="l3-review-card-heading">
            <div>
              <span className="l3-review-step">2</span>
              <h4>{vi ? 'Xác nhận với đối tác' : 'Partner confirmation'}</h4>
            </div>
          </header>
          <div className="l3-review-contact-grid">
            <div className="l3-review-contact-edit">
              <fieldset disabled={busy || !editable}>
                <legend className="sr-only">{vi ? 'Thông tin người xác nhận' : 'Confirmation contact'}</legend>
                <label data-field-size="text" data-review-field="confirmedBy">
                  <span>{vi ? 'Người xác nhận / vai trò *' : 'Confirming person / role *'}</span>
                  <input
                    maxLength={200}
                    value={review.confirmedBy}
                    onChange={(event) => update('confirmedBy', event.target.value)}
                  />
                  {feedback('confirmedBy')}
                </label>
                <label data-field-size="standard">
                  <span>{vi ? 'Cách liên hệ *' : 'Contact method *'}</span>
                  <select
                    value={['Email', 'Phone', 'Video', 'InPerson'].includes(review.method) ? review.method : 'Other'}
                    onChange={(event) => update('method', event.target.value)}
                  >
                    <option value="Email">Email</option>
                    <option value="Phone">{vi ? 'Điện thoại' : 'Phone'}</option>
                    <option value="Video">{vi ? 'Gọi video' : 'Video call'}</option>
                    <option value="InPerson">{vi ? 'Trực tiếp' : 'In person'}</option>
                    <option value="Other">{vi ? 'Khác' : 'Other'}</option>
                  </select>
                </label>
                {!['Email', 'Phone', 'Video', 'InPerson'].includes(review.method) && (
                  <label data-field-size="standard" data-review-field="method">
                    <span>{vi ? 'Phương thức cụ thể *' : 'Specify method *'}</span>
                    <input
                      maxLength={100}
                      value={review.method === 'Other' ? '' : review.method}
                      onChange={(event) => update('method', event.target.value)}
                    />
                    {feedback('method')}
                  </label>
                )}
                <label data-field-size="standard" data-review-field="contactChannel">
                  <span>{vi ? 'Email / số đã liên hệ *' : 'Contacted email / number *'}</span>
                  <input
                    maxLength={500}
                    value={review.contactChannel}
                    onChange={(event) => update('contactChannel', event.target.value)}
                  />
                  {feedback('contactChannel')}
                </label>
                <label data-field-size="short" data-review-field="checkedOn" htmlFor={`${groupId}-checked-on`}>
                  <span>{vi ? 'Ngày liên hệ thực tế *' : 'Actual contact date *'}</span>
                  <LocalizedDateInput
                    id={`${groupId}-checked-on`}
                    dayFirst
                    max={today}
                    value={review.checkedOn ?? ''}
                    onChange={(value) => onChange({ ...review, checkedOn: value || null })}
                  />
                  {feedback('checkedOn')}
                </label>
              </fieldset>
            </div>
            <fieldset className="l3-review-contact-proof">
              <legend className="sr-only">
                {vi ? 'Nguồn và bằng chứng xác nhận' : 'Source and confirmation evidence'}
              </legend>
              <label data-field-size="text" data-review-field="independentSource">
                <span id={`${groupId}-source-label`}>
                  {vi ? 'Nguồn liên hệ độc lập *' : 'Independent contact source *'}
                </span>
                <input
                  aria-labelledby={`${groupId}-source-label`}
                  aria-describedby={draft.partnerWebsite ? `${groupId}-partner-website` : undefined}
                  disabled={busy || !editable}
                  maxLength={1000}
                  value={review.independentSource}
                  onChange={(event) => update('independentSource', event.target.value)}
                  placeholder={
                    vi ? 'URL website chính thức / danh bạ đã kiểm tra' : 'Official website / directory URL checked'
                  }
                />
                {draft.partnerWebsite && (
                  <small id={`${groupId}-partner-website`} className="l3-review-partner-website">
                    {vi ? 'Website do người bán cung cấp: ' : 'Seller supplied website: '}
                    {draft.partnerWebsite}
                  </small>
                )}
                {feedback('independentSource')}
              </label>
              <div className="l3-review-reference" data-review-field="evidenceId">
                <span>{vi ? 'Bằng chứng xác nhận *' : 'Confirmation evidence *'}</span>
                <div>
                  {evidenceControl(previewReference)}
                  {feedback('evidenceId')}
                </div>
              </div>
              <div className="l3-review-internal">
                <label data-field-size="text" data-review-field="findings">
                  <span>{vi ? 'Kết quả xác nhận' : 'Confirmation findings'}</span>
                  <textarea
                    disabled={busy || !editable}
                    rows={5}
                    maxLength={2000}
                    value={review.findings}
                    onChange={(event) => update('findings', event.target.value)}
                  />
                  {feedback('findings')}
                </label>
              </div>
            </fieldset>
          </div>
        </section>
        <section className="l3-review-card l3-review-decision">
          <header className="l3-review-card-heading">
            <div>
              <span className="l3-review-step">3</span>
              <h4>{vi ? 'Kết luận thẩm định' : 'Assessment conclusion'}</h4>
            </div>
          </header>
          <p className="l3-review-readiness" role="status" data-ready={ready || approvalPreview}>
            <OverviewIcon name={ready || approvalPreview ? 'shield' : 'info'} size={18} />
            {readiness}
          </p>
          <div className="l3-review-conclusion" data-review-field="verifiedScope" tabIndex={-1}>
            <h5>{vi ? 'Phạm vi công khai' : 'Public scope'}</h5>
            <p>{review.verifiedScope}</p>
            {feedback('verifiedScope')}
          </div>
          {decisionFields}
          {actions}
        </section>
      </div>
    </section>
  )
}
