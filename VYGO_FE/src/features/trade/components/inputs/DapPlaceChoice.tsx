import { useLocale } from '../../../../shared/i18n/LocaleProvider'

export default function DapPlaceChoice({
  separate,
  onChange,
  disabled = false,
}: {
  separate: boolean
  onChange: (separate: boolean) => void
  disabled?: boolean
}) {
  const { locale } = useLocale()
  return (
    <div className="dap-place-choice">
      <label className="sales-check">
        <input
          type="checkbox"
          checked={separate}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
        {locale === 'vi' ? 'Địa điểm DAP khác nơi nhận hàng' : 'DAP place differs from the delivery destination'}
      </label>
    </div>
  )
}
