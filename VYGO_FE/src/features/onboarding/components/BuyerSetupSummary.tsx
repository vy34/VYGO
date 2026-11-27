import { Link } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { onboardingMessages } from '../../../shared/i18n/onboardingMessages'
import { buyerCategories, readBuyerOnboarding } from '../model/buyerOnboarding'

export default function BuyerSetupSummary() {
  const { user } = useAuth()
  const { locale } = useLocale()
  if (!user) return null
  const p = readBuyerOnboarding(user).profile
  const copy = onboardingMessages[locale]
  const search = new URLSearchParams()
  for (const category of buyerCategories(p)) search.append('category', category)
  if (p.verificationLevel !== '0')
    for (let level = Number(p.verificationLevel); level <= 3; level++) search.append('level', String(level))
  return (
    <section className="setup-summary">
      <h2>{locale === 'vi' ? 'Nhu cầu tìm nguồn hàng' : 'Your sourcing needs'}</h2>
      <dl className="verification-meta">
        <div>
          <dt>{copy.category}</dt>
          <dd>
            {buyerCategories(p)
              .map((value) => copy.choices.category.find(([code]) => code === value)?.[1] ?? value)
              .join(', ') || copy.empty}
          </dd>
        </div>
        <div>
          <dt>{copy.quantity}</dt>
          <dd>
            {p.quantity} {copy.choices.unit.find(([code]) => code === p.unit)?.[1]}
          </dd>
        </div>
        <div>
          <dt>{copy.verificationLevel}</dt>
          <dd>
            {p.verificationLevel === '0'
              ? locale === 'vi'
                ? 'Không giới hạn'
                : 'No minimum'
              : `L${p.verificationLevel}+`}
          </dd>
        </div>
        <div>
          <dt>{copy.requireVerifiedL3Scope}</dt>
          <dd>{p.requireVerifiedL3Scope ? copy.yes : copy.no}</dd>
        </div>
        <div>
          <dt>{copy.certificates}</dt>
          <dd>{p.certificates.join(', ') || copy.noCertificates}</dd>
        </div>
      </dl>
      <p>{copy.criteriaNotice}</p>
      <div className="setup-summary-actions">
        <Link to={p.requireVerifiedL3Scope ? '/buyer/matching' : `/suppliers?${search}`}>
          {locale === 'vi' ? 'Tìm theo ngành hàng & cấp xác minh' : 'Find by category & verification level'} →
        </Link>
        <Link to="/buyer/onboarding?edit=1">{locale === 'vi' ? 'Chỉnh sửa nhu cầu' : 'Edit sourcing needs'}</Link>
      </div>
    </section>
  )
}
