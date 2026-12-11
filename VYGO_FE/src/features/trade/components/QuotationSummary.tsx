export type QuotationAmounts = { gross: number; discount: number; fee: number; tax: number; total: number }

type Props = {
  vi: boolean
  estimate: boolean
  currency: string
  amounts: QuotationAmounts | null
  lateShipmentDiscount: number
  discountPercent: number
  discountedPayable: number | undefined
  money: (value: number, currency: string) => string
}

type SummaryRow = [label: string, value: number | undefined, highlighted?: boolean]

/** Totals box shown in the footer of quotation-style documents. */
export default function QuotationSummary({
  vi,
  estimate,
  currency,
  amounts,
  lateShipmentDiscount,
  discountPercent,
  discountedPayable,
  money,
}: Props) {
  const rows: SummaryRow[] = [
    [vi ? 'Tiền hàng' : 'Goods amount', amounts?.gross],
    [vi ? 'Chi phí' : 'Charges', amounts?.fee],
    [vi ? 'Tiền chiết khấu' : 'Discount', amounts?.discount],
    [vi ? 'Tiền thuế' : 'Tax', amounts?.tax],
    ...(lateShipmentDiscount > 0
      ? [
          [
            vi ? `Giảm ${discountPercent}% do giao trễ` : `${discountPercent}% late shipment discount`,
            -lateShipmentDiscount,
            true,
          ] as SummaryRow,
        ]
      : []),
    discountedPayable === undefined
      ? [vi ? 'Tổng cộng' : 'Total', amounts?.total]
      : [vi ? 'Cần thanh toán' : 'Total payable', discountedPayable],
  ]
  return (
    <div className="quotation-summary">
      <span className="quotation-summary-caption">
        {estimate ? (vi ? 'Tạm tính' : 'Estimate') : vi ? 'Tổng hợp' : 'Summary'} · {currency}
      </span>
      <dl>
        {rows.map(([label, value, highlighted]) => (
          <div key={label} className={highlighted ? 'quotation-summary-discount' : undefined}>
            <dt>{label}</dt>
            <dd>{typeof value === 'number' ? money(value, currency) : ''}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
