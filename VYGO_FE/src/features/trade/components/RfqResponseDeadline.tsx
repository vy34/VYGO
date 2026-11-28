import { useEffect, useState } from 'react'
import { useLocale } from '../../../shared/i18n/LocaleProvider'

export default function RfqResponseDeadline({ value }: { value?: string | null }) {
  const { locale } = useLocale()
  const [now, setNow] = useState(Date.now)
  const deadline = value ? Date.parse(value) : NaN
  const expired = deadline <= now

  useEffect(() => {
    const remaining = deadline - Date.now()
    if (!Number.isFinite(remaining)) return
    if (remaining <= 0) {
      if (now < deadline) setNow(Date.now())
      return
    }
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(remaining, 2_147_483_647))
    return () => window.clearTimeout(timer)
  }, [deadline, now])

  if (!value) return <span>{locale === 'vi' ? 'Không giới hạn' : 'No deadline'}</span>

  return (
    <div className="rfq-response-deadline">
      <time dateTime={value}>{new Date(value).toLocaleDateString(locale)}</time>
      {expired && <strong className="rfq-response-expired">{locale === 'vi' ? 'Đã hết hạn' : 'Expired'}</strong>}
    </div>
  )
}
