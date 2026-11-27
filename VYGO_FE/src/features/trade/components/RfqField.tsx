import type { ReactNode } from 'react'

/** Labelled RFQ form field with optional required marker and validation anchor. */
export default function RfqField({
  title,
  size = 'standard',
  required = false,
  errorKey,
  children,
}: {
  title: string
  size?: string
  required?: boolean
  errorKey?: string
  children: ReactNode
}) {
  return (
    <label data-field-size={size} data-error-field={errorKey} data-required={required || undefined}>
      <span>{title}</span>
      {required && (
        <span className="rfq-required" aria-hidden="true">
          *
        </span>
      )}
      {children}
    </label>
  )
}
