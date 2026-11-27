import { Link } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import { workspacePath } from '../../auth/api/authApi'

export default function MessagePage({ forbidden = false }: { forbidden?: boolean }) {
  const { t } = useLocale()
  const { user } = useAuth()
  return (
    <section className="message-page">
      <p className="eyebrow">{forbidden ? '403' : '404'}</p>
      <h1>{forbidden ? t.forbiddenTitle : t.notFoundTitle}</h1>
      <p>{forbidden ? t.forbiddenText : t.notFoundText}</p>
      <Link className="button" to={user ? workspacePath(user) : '/'}>
        {user ? t.backToAccount : t.backHome}
      </Link>
    </section>
  )
}
