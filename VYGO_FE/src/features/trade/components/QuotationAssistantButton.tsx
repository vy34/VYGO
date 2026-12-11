import { useId, useLayoutEffect, useRef, useState } from 'react'
import { assistantApi, quotationAssistantError } from '../api/assistantApi'
import type { QuotationDraft } from '../api/assistantApi'
import type { SalesInput } from '../api/salesTypes'
import '../styles/assistant.css'

export default function QuotationAssistantButton({
  vi,
  rfqId,
  input,
  disabled,
  busy,
  onBusyChange,
  onApply,
}: {
  vi: boolean
  rfqId: string
  input: SalesInput
  disabled: boolean
  busy: boolean
  onBusyChange: (busy: boolean) => void
  onApply: (draft: QuotationDraft) => void
}) {
  const controller = useRef<AbortController | null>(null)
  const [error, setError] = useState('')
  const [applied, setApplied] = useState(false)
  const errorId = useId()

  useLayoutEffect(
    () => () => {
      if (!controller.current) return
      controller.current.abort()
      controller.current = null
      onBusyChange(false)
    },
    [onBusyChange],
  )

  async function generate() {
    if (disabled || controller.current) return
    setApplied(false)
    setError('')

    // The API numbers only the named lines, so keep their positions in the form.
    const namedLines = input.lines.flatMap((line, index) => {
      const name = line.name?.trim()
      if (!name) return []
      return [
        {
          index,
          item: {
            productId: line.productId ?? null,
            name,
            quantity: Number(line.quantity) || 0,
            unit: line.unit ?? 'kg',
            specifications: line.specifications ?? '',
          },
        },
      ]
    })
    if (!namedLines.length) {
      setError(vi ? 'Hãy nhập tên hàng cho ít nhất một dòng.' : 'Enter an item name on at least one line.')
      return
    }

    const current = new AbortController()
    controller.current = current
    onBusyChange(true)
    try {
      const result = await assistantApi.draftQuotation(
        rfqId,
        {
          language: vi ? 'vi' : 'en',
          currency: input.currency,
          lines: namedLines.map(({ item }) => item),
        },
        current.signal,
      )
      if (current.signal.aborted) return
      onApply({
        ...result,
        lines: result.lines.flatMap((line) => {
          const index = namedLines[line.index]?.index
          return index === undefined ? [] : [{ ...line, index }]
        }),
      })
      setApplied(true)
    } catch (reason) {
      if (!current.signal.aborted) setError(quotationAssistantError(reason, vi))
    } finally {
      if (!current.signal.aborted) {
        controller.current = null
        onBusyChange(false)
      }
    }
  }

  const label = vi ? 'Tự điền báo giá' : 'Autofill quotation'
  const busyLabel = vi ? 'Đang điền…' : 'Filling…'
  return (
    <div className="quotation-assistant-action">
      <button
        type="button"
        aria-label={busy ? busyLabel : label}
        title={label}
        aria-describedby={error ? errorId : undefined}
        aria-busy={busy}
        aria-disabled={busy || undefined}
        disabled={disabled}
        onClick={() => void generate()}
      >
        <span className="quotation-assistant-icon" aria-hidden="true">
          ✦
        </span>
        {busy ? busyLabel : vi ? 'Tự điền' : 'Autofill'}
      </button>
      <span className="rfq-visually-hidden" role="status">
        {busy ? busyLabel : applied ? (vi ? 'Đã điền báo giá.' : 'Quotation filled in.') : ''}
      </span>
      {error && (
        <span id={errorId} className="quotation-assistant-error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}
