import { useEffect, useRef, useState } from 'react'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { assistantApi, quotationAssistantError } from '../api/assistantApi'
import type { PriceSuggestion, QuotationDraft } from '../api/assistantApi'
import type { SalesInput } from '../api/salesApi'
import { formatMoney } from '../model/money'
import { unitLabel } from '../model/salesDraft'
import '../styles/assistant.css'

const confidenceLabel = (value: PriceSuggestion['confidence'], vi: boolean) =>
  ({
    High: vi ? 'Tin cậy cao' : 'High confidence',
    Medium: vi ? 'Tin cậy vừa' : 'Medium confidence',
    Low: vi ? 'Tin cậy thấp' : 'Low confidence',
    None: vi ? 'Chưa có dữ liệu' : 'No data',
  })[value]

/**
 * Quotation assistant for sellers: asks the API to draft the quotation from the RFQ, shows the suggested price
 * range of each line with its evidence, and lets the seller apply the draft (or one price) to the form. Nothing is
 * saved or sent until the seller saves the quotation as usual.
 */
export default function QuotationAssistantPanel({
  vi,
  input,
  disabled,
  onApply,
}: {
  vi: boolean
  input: SalesInput
  disabled: boolean
  /** `line` applies only that line's price; otherwise the whole draft is applied. Indexes match `input.lines`. */
  onApply: (draft: QuotationDraft, line?: number) => void
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<QuotationDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [applied, setApplied] = useState(false)
  const [aiEnabled, setAiEnabled] = useState(true)
  const controller = useRef<AbortController | null>(null)
  const rfqId = input.rfqId
  useEffect(() => {
    void assistantApi.quotationAiEnabled().then(setAiEnabled)
  }, [])
  // The parent keys this panel by RFQ, so choosing another RFQ starts from a clean state.
  useEffect(() => () => controller.current?.abort(), [])
  if (!rfqId) return null
  const money = (value: number | null) => (value == null ? '—' : formatMoney(value, draft?.currency ?? 'VND', vi))

  async function generate() {
    controller.current?.abort()
    const current = new AbortController()
    controller.current = current
    setBusy(true)
    setError('')
    setApplied(false)
    // Only named lines are sent; remember where each one sits in the form.
    const positions = input.lines.flatMap((line, index) => (line.name?.trim() ? [index] : []))
    try {
      const result = await assistantApi.draftQuotation(
        rfqId,
        {
          language: vi ? 'vi' : 'en',
          currency: input.currency,
          lines: positions.map((index) => {
            const line = input.lines[index]
            return {
              productId: line.productId ?? null,
              name: line.name!.trim(),
              quantity: Number(line.quantity) || 0,
              unit: line.unit ?? 'kg',
              specifications: line.specifications ?? '',
            }
          }),
        },
        current.signal,
      )
      if (current.signal.aborted) return
      setDraft({
        ...result,
        lines: result.lines.map((line) => ({ ...line, index: positions[line.index] ?? line.index })),
      })
    } catch (reason) {
      if (!current.signal.aborted) setError(quotationAssistantError(reason, vi))
    } finally {
      if (!current.signal.aborted) setBusy(false)
    }
  }

  return (
    <section className="quotation-assistant" aria-label={vi ? 'Trợ lý báo giá' : 'Quotation assistant'}>
      <header>
        <div>
          <strong>
            <span aria-hidden="true">✦ </span>
            {vi ? 'Trợ lý báo giá' : 'Quotation assistant'}
          </strong>
          <p>
            {aiEnabled
              ? vi
                ? 'Soạn nháp báo giá từ RFQ và gợi ý khoảng giá dựa trên lịch sử bán của bạn và giá tham chiếu.'
                : 'Drafts the quotation from the RFQ and suggests price ranges from your sales history and reference prices.'
              : vi
                ? 'Gợi ý khoảng giá dựa trên lịch sử bán của bạn và giá tham chiếu (chưa bật AI soạn nội dung).'
                : 'Suggests price ranges from your sales history and reference prices (AI writing is not enabled).'}
          </p>
        </div>
        <div className="quotation-assistant-actions">
          {draft && (
            <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
              {open ? (vi ? 'Thu gọn' : 'Collapse') : vi ? 'Xem gợi ý' : 'Show suggestions'}
            </button>
          )}
          <button
            type="button"
            data-tone="primary"
            disabled={disabled || busy}
            onClick={() => {
              setOpen(true)
              void generate()
            }}
          >
            {busy
              ? vi
                ? 'Đang soạn…'
                : 'Drafting…'
              : draft
                ? vi
                  ? 'Soạn lại'
                  : 'Draft again'
                : vi
                  ? 'Soạn nháp từ RFQ'
                  : 'Draft from RFQ'}
          </button>
        </div>
      </header>
      {error && <ToastNotice variant="error">{error}</ToastNotice>}
      {open && draft && (
        <div className="quotation-assistant-body">
          <p className="quotation-assistant-source">
            <span data-ai={draft.aiGenerated}>
              {draft.aiGenerated ? (vi ? 'Soạn bởi AI' : 'Written by AI') : vi ? 'Chỉ từ dữ liệu' : 'Data only'}
            </span>
            {vi
              ? 'Giá được tính từ dữ liệu của chính bạn; AI chỉ chọn giá trong khoảng gợi ý. Hãy kiểm tra trước khi gửi.'
              : 'Prices come from your own data; the AI only picks inside the suggested range. Review before sending.'}
          </p>
          {draft.warnings.length > 0 && (
            <ul className="quotation-assistant-warnings">
              {draft.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}
          <div className="quotation-assistant-table">
            <table>
              <thead>
                <tr>
                  <th>{vi ? 'Hàng hóa' : 'Item'}</th>
                  <th>{vi ? 'Khoảng giá gợi ý' : 'Suggested range'}</th>
                  <th>{vi ? 'Đề xuất' : 'Proposed'}</th>
                  <th>{vi ? 'Cơ sở' : 'Evidence'}</th>
                  <th aria-label={vi ? 'Thao tác' : 'Action'} />
                </tr>
              </thead>
              <tbody>
                {draft.lines.map((line) => (
                  <tr key={line.index}>
                    <td>
                      <strong>{line.name}</strong>
                      <small>
                        {line.quantity.toLocaleString(vi ? 'vi-VN' : 'en-GB')} {unitLabel(line.unit, vi)}
                      </small>
                    </td>
                    <td>
                      {line.price.low == null ? (
                        <span className="quotation-assistant-muted">{vi ? 'Không có' : 'None'}</span>
                      ) : (
                        <>
                          {money(line.price.low)} – {money(line.price.high)}
                          <small>/{unitLabel(line.unit, vi)}</small>
                        </>
                      )}
                    </td>
                    <td>
                      <strong>{money(line.unitPrice)}</strong>
                    </td>
                    <td>
                      <span className="quotation-assistant-confidence" data-level={line.price.confidence}>
                        {confidenceLabel(line.price.confidence, vi)}
                      </span>
                      <small>{line.rationale}</small>
                      {line.price.history.count > 0 && (
                        <small className="quotation-assistant-muted">
                          {vi ? 'Gần nhất' : 'Latest'}: {money(line.price.history.last)}
                          {line.price.history.lastAt &&
                            ` · ${new Date(line.price.history.lastAt).toLocaleDateString(vi ? 'vi-VN' : 'en-GB')}`}
                        </small>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        disabled={disabled || line.unitPrice == null}
                        onClick={() => onApply(draft, line.index)}
                      >
                        {vi ? 'Dùng giá' : 'Use price'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details>
            <summary>{vi ? 'Ghi chú gửi khách hàng và điều khoản' : 'Note to the buyer and terms'}</summary>
            <dl className="quotation-assistant-terms">
              <dt>{vi ? 'Ghi chú' : 'Note'}</dt>
              <dd>{draft.notes || '—'}</dd>
              <dt>{vi ? 'Điều khoản thanh toán' : 'Payment terms'}</dt>
              <dd>{draft.paymentTerms || '—'}</dd>
              <dt>{vi ? 'Đóng gói' : 'Packaging'}</dt>
              <dd>{draft.packaging || '—'}</dd>
              <dt>{vi ? 'Thời gian chuẩn bị hàng' : 'Lead time'}</dt>
              <dd>{draft.deliveryLeadDays == null ? '—' : `${draft.deliveryLeadDays} ${vi ? 'ngày' : 'days'}`}</dd>
              <dt>{vi ? 'Hiệu lực báo giá' : 'Validity'}</dt>
              <dd>
                {draft.validityDays} {vi ? 'ngày' : 'days'}
              </dd>
            </dl>
          </details>
          {draft.internalSummary && (
            <p className="quotation-assistant-internal">
              <strong>{vi ? 'Ghi chú nội bộ (không gửi khách): ' : 'Internal (not sent): '}</strong>
              {draft.internalSummary}
            </p>
          )}
          <footer>
            {applied && (
              <span role="status">
                {vi
                  ? 'Đã điền vào báo giá. Kiểm tra lại trước khi lưu.'
                  : 'Applied to the quotation. Review before saving.'}
              </span>
            )}
            <button
              type="button"
              data-tone="primary"
              disabled={disabled}
              onClick={() => {
                onApply(draft)
                setApplied(true)
              }}
            >
              {vi ? 'Áp dụng toàn bộ vào báo giá' : 'Apply all to the quotation'}
            </button>
          </footer>
        </div>
      )}
    </section>
  )
}
