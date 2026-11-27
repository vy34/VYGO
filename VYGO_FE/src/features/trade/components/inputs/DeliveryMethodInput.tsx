import { useId } from 'react'
import { useLocale } from '../../../../shared/i18n/LocaleProvider'

export default function DeliveryMethodInput({
  value,
  onChange,
  readOnly = false,
}: {
  value: string
  onChange: (value: string) => void
  readOnly?: boolean
}) {
  const id = useId()
  const { locale } = useLocale()
  const methods =
    locale === 'vi'
      ? [
          'Người bán giao hàng',
          'Người mua tự nhận',
          'Qua đơn vị vận chuyển',
          'Đường bộ',
          'Đường biển',
          'Đường hàng không',
        ]
      : ['Seller delivery', 'Buyer pickup', 'Third-party carrier', 'Road freight', 'Sea freight', 'Air freight']
  return (
    <>
      <input
        list={id}
        maxLength={200}
        readOnly={readOnly}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <datalist id={id}>
        {methods.map((method) => (
          <option key={method} value={method} />
        ))}
      </datalist>
    </>
  )
}
