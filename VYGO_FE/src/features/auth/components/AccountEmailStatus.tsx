import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../providers/AuthProvider'

export default function AccountEmailStatus() {
  const { user } = useAuth()
  const { locale } = useLocale()
  const vi = locale === 'vi'

  if (!user) return null

  return (
    <div data-field-size="standard">
      <dt>{vi ? 'Trạng thái email' : 'Email status'}</dt>
      <dd>
        {user.emailConfirmed ? (
          vi ? (
            'Đã xác minh'
          ) : (
            'Verified'
          )
        ) : (
          <Link to="/verify-email">{vi ? 'Xác minh email' : 'Verify email'}</Link>
        )}
      </dd>
    </div>
  )
}
