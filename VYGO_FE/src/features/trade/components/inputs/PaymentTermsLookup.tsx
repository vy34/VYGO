import CodeLookup from '../../../../shared/components/forms/CodeLookup'
import { useLocale } from '../../../../shared/i18n/LocaleProvider'

const terms = [
  ['negotiated', 'Theo thỏa thuận', 'By agreement'],
  ['advance', 'Thanh toán trước 100%', '100% advance payment'],
  ['deposit', 'Đặt cọc, thanh toán phần còn lại trước khi giao', 'Deposit, balance before delivery'],
  ['T/T', 'T/T — Chuyển khoản ngân hàng', 'T/T — Bank transfer'],
  ['L/C', 'L/C — Thư tín dụng', 'L/C — Letter of credit'],
  ['D/P', 'D/P — Nhờ thu trả ngay', 'D/P — Documents against payment'],
  ['D/A', 'D/A — Nhờ thu trả chậm', 'D/A — Documents against acceptance'],
  ['Net 30', 'Net 30 — Thanh toán sau 30 ngày', 'Net 30 — Payment within 30 days'],
  ['Net 60', 'Net 60 — Thanh toán sau 60 ngày', 'Net 60 — Payment within 60 days'],
] as const

export default function PaymentTermsLookup({
  id,
  value,
  onChange,
}: {
  id: string
  value: string
  onChange: (value: string) => void
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  return (
    <CodeLookup
      id={id}
      name="paymentTerms"
      value={value}
      onChange={onChange}
      required={false}
      labelOnly
      floatingPopup
      choices={terms.map(([code, nameVi, nameEn]) => ({
        value: nameEn,
        code: `${code} ${nameVi} ${nameEn}`,
        label: vi ? nameVi : nameEn,
      }))}
      label={vi ? 'Điều kiện thanh toán mong muốn' : 'Requested payment terms'}
      placeholder={vi ? 'Tìm hoặc chọn điều kiện thanh toán' : 'Search or choose payment terms'}
      emptyLabel=""
      lookupLabel={vi ? 'Tra cứu điều kiện thanh toán' : 'Look up payment terms'}
      noResults={
        vi
          ? 'Không có gợi ý phù hợp. Bạn có thể nhập điều kiện riêng.'
          : 'No matching suggestions. You can enter your own terms.'
      }
    />
  )
}
