import { useId, type ReactNode } from 'react'
import { useLocale } from '../../../shared/i18n/LocaleProvider'

export function LedgerPeriodSelect({ months, onChange }: { months: number; onChange: (months: number) => void }) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  return (
    <label className="ledger-period">
      <span>{vi ? 'Thời gian' : 'Period'}</span>
      <select value={months} onChange={(event) => onChange(Number(event.target.value))}>
        <option value={0}>{vi ? 'Tất cả' : 'All time'}</option>
        <option value={12}>{vi ? '12 tháng' : '12 months'}</option>
        <option value={6}>{vi ? '6 tháng' : '6 months'}</option>
      </select>
    </label>
  )
}

/** One ruled, numbered section of an overview ledger. */
export default function LedgerSection({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <article className="seller-ledger-section" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </article>
  )
}
