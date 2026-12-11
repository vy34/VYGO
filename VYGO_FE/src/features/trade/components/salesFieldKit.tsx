import type { ReactNode } from 'react'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import { formatCalendarDate } from '../../../shared/i18n/calendarDate'
import type { SalesInput } from '../api/salesTypes'

type Options = {
  input: SalesInput | null
  lockedPrice: boolean
  quotationDialog: boolean
  readOnlyQuotation: boolean
  quotationErrors: Record<string, string>
  update: <K extends keyof SalesInput>(key: K, value: SalesInput[K]) => void
}

/**
 * Renderers for sales document header fields. `quoteControl` adds the quotation required marker and the
 * `data-quotation-field` hook used to focus invalid fields; `field` renders a labelled input or date picker.
 */
export function salesFieldKit({
  input,
  lockedPrice,
  quotationDialog,
  readOnlyQuotation,
  quotationErrors,
  update,
}: Options) {
  function quoteControl(key: string, children: ReactNode, required = true) {
    return quotationDialog ? (
      <span className="quotation-control" data-quotation-field={key} data-invalid={!!quotationErrors[key]}>
        {required && !readOnlyQuotation && (
          <span className="quotation-required" aria-hidden="true">
            *
          </span>
        )}
        {children}
      </span>
    ) : (
      children
    )
  }
  const field = (label: string, key: keyof SalesInput, type = 'text', size = 'standard') => {
    const deliveryDate = key === 'neededOn' || key === 'shipByOn' || key === 'quotedDeliveryOn'
    const dateId = deliveryDate ? `sales-delivery-${key}` : undefined
    const value = String(input?.[key] ?? '')
    const readOnly =
      lockedPrice &&
      [
        'paymentTerms',
        'shipByOn',
        'deliveryMethod',
        'packaging',
        'incoterm',
        'incotermPlace',
        'documentDiscount',
        'fee',
        'feeTaxRate',
      ].includes(key)
    return (
      <label data-field-size={size} htmlFor={dateId} className={deliveryDate ? 'sales-delivery-date' : undefined}>
        <span>{label}</span>
        {quoteControl(
          key,
          deliveryDate && !readOnly ? (
            <LocalizedDateInput
              id={`sales-delivery-${key}`}
              dayFirst
              value={value}
              onChange={(date) => update(key, date || null)}
            />
          ) : (
            <input
              id={dateId}
              type={deliveryDate ? 'text' : type}
              readOnly={readOnly}
              value={deliveryDate ? formatCalendarDate(value, 'vi') : value}
              onChange={(e) =>
                update(
                  key,
                  type === 'number'
                    ? ((key === 'deliveryLeadDays' && e.target.value === '' ? null : Number(e.target.value)) as never)
                    : type === 'date'
                      ? ((e.target.value || null) as never)
                      : (e.target.value as never),
                )
              }
              step={type === 'number' ? (key === 'deliveryLeadDays' ? 1 : '0.000001') : undefined}
              min={type === 'number' ? 0 : undefined}
            />
          ),
          ['destination', 'shipByOn', 'quotedDeliveryOn', 'deliveryLeadDays'].includes(key) ||
            (key === 'incotermPlace' && !!input?.incoterm),
        )}
      </label>
    )
  }
  return { field, quoteControl }
}

export type SalesFieldKit = ReturnType<typeof salesFieldKit>
