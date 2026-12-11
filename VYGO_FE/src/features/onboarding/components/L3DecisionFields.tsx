import { useId } from 'react'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import { L3FieldLabel } from './L3DraftField'

type Props = {
  vi: boolean
  busy: boolean
  reason: string
  onReasonChange: (value: string) => void
  /** Shows the expiry date input (approval or approval simulation). */
  showExpiry: boolean
  until: string
  maximumValidUntil: string | null | undefined
  onUntilChange: (value: string) => void
}

/** Admin decision inputs: reason / requested changes and the L3 expiry date. */
export default function L3DecisionFields({
  vi,
  busy,
  reason,
  onReasonChange,
  showExpiry,
  until,
  maximumValidUntil,
  onUntilChange,
}: Props) {
  const expiryDateId = useId()
  return (
    <fieldset disabled={busy}>
      <legend>{vi ? 'Quyết định' : 'Decision'}</legend>
      <label data-field-size="text">
        <L3FieldLabel
          label={
            vi ? 'Lý do / yêu cầu bổ sung (tối thiểu 10 ký tự)' : 'Reason / requested changes (at least 10 characters)'
          }
        />
        <textarea maxLength={2000} value={reason} onChange={(e) => onReasonChange(e.target.value)} />
      </label>
      {showExpiry && (
        <label data-field-size="short" htmlFor={expiryDateId}>
          <L3FieldLabel label={vi ? 'Ngày hết hạn L3 (UTC)' : 'L3 expiry date (UTC)'} />
          <LocalizedDateInput
            id={expiryDateId}
            dayFirst
            max={maximumValidUntil ?? undefined}
            value={until}
            onChange={onUntilChange}
          />
        </label>
      )}
    </fieldset>
  )
}
