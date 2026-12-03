import { useEffect } from 'react'
import { Link, useLocation } from 'react-router'
import AccountEmailStatus from '../../auth/components/AccountEmailStatus'
import { useAuth } from '../../auth/providers/AuthProvider'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import '../../../shared/styles/page-titles.css'
import MemberPanel from '../../trade/components/MemberPanel'
import ProductEmailRecipient from '../../catalog/components/ProductEmailRecipient'
import AccountReminders from './AccountReminders'
import ReceivingBankAccounts from '../../banking/components/ReceivingBankAccounts'
import { readBuyerOnboarding } from '../../onboarding/model/buyerOnboarding'
import { readSellerOnboarding } from '../../onboarding/model/sellerOnboarding'

export default function WorkspaceAccount({
  showBanking = false,
  role = 'Buyer',
}: {
  showBanking?: boolean
  role?: 'Buyer' | 'Seller'
}) {
  const { user } = useAuth()
  const { locale, t } = useLocale()
  const vi = locale === 'vi'
  const { hash } = useLocation()
  useEffect(() => {
    if (showBanking && hash === '#banking') document.getElementById('banking')?.scrollIntoView({ block: 'start' })
  }, [showBanking, hash])
  const profileCompanyName = user
    ? role === 'Buyer'
      ? readBuyerOnboarding(user).profile.companyName
      : readSellerOnboarding(user).company.companyName
    : ''
  const companyName = profileCompanyName.trim() || user?.companyName
  const details = [
    [t.displayName, user?.displayName],
    [t.accountEmail, user?.email],
    [vi ? 'Doanh nghiệp' : 'Company', companyName],
    [t.accountRoles, user?.roles.map((role) => t[role]).join(', ')],
  ]

  return (
    <div className="ss-account">
      <header className="ss-page-heading">
        <div>
          <h1 className="workspace-page-title">
            <OverviewIcon name="briefcase" size={22} />
            {vi ? 'Tài khoản & gói sử dụng' : 'Account & membership'}
          </h1>
          <p>
            {vi ? 'Thông tin đăng nhập và quyền lợi tài khoản.' : 'Your account information and membership benefits.'}
          </p>
        </div>
      </header>
      <div className="ss-account-grid">
        <section
          className="ss-account-card ss-account-details"
          aria-label={vi ? 'Thông tin tài khoản' : 'Account details'}
        >
          <dl>
            {details.map(([label, value], index) => (
              <div key={label} data-field-size={index === 1 || index === 3 ? 'standard' : 'text'}>
                <dt>{label}</dt>
                <dd>{value || '—'}</dd>
              </div>
            ))}
            <AccountEmailStatus />
          </dl>
          {user?.roles.includes('Buyer') && <ProductEmailRecipient />}
        </section>
        <section className="ss-account-card ss-account-membership" aria-labelledby="account-membership-title">
          <svg className="ss-account-botanical" viewBox="0 0 260 300" fill="none" aria-hidden="true">
            <g stroke="currentColor" strokeWidth="1">
              <path d="M120 300C115 224 161 153 188 33M138 222C95 215 51 185 42 142c48 4 83 29 96 80ZM157 176C191 172 225 145 235 103c-45 8-70 32-78 73ZM174 117C146 106 125 78 129 43c31 14 46 38 45 74ZM186 50C176 24 185 5 208 0c4 25-5 42-22 50ZM125 271C87 267 49 246 27 213c47-4 83 17 98 58Z" />
              <path d="m138 222-96-80m115 34 78-73m-61 14-45-74m-4 228-98-58" opacity=".5" />
            </g>
          </svg>
          <div className="ss-account-card-heading">
            <OverviewIcon name="award" size={20} />
            <h2 id="account-membership-title">{vi ? 'Gói đang sử dụng' : 'Your membership'}</h2>
          </div>
          <MemberPanel presentation="account" />
          <div className="ss-account-plan-footer">
            <p>
              {vi
                ? 'Khám phá các gói và chọn quyền lợi phù hợp với doanh nghiệp của bạn.'
                : 'Explore plans and find the benefits that fit your business.'}
            </p>
            <Link className="ss-account-plan-link" to="/plans">
              {vi ? 'So sánh quyền lợi các gói' : 'Compare membership benefits'}
              <OverviewIcon name="arrow" size={16} />
            </Link>
          </div>
        </section>
        <AccountReminders key={user?.id} />
        {showBanking && <ReceivingBankAccounts />}
      </div>
    </div>
  )
}
