import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '../providers/AuthProvider'
import { workspacePath, needsEmailVerification } from '../api/authApi'
import type { UserRole } from '../api/authApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import LoginRequiredNotice from './LoginRequiredNotice'
import { needsBuyerOnboarding, onboardingDestination } from '../../onboarding/model/buyerOnboarding'
import { needsSellerOnboarding, sellerOnboardingDestination } from '../../onboarding/model/sellerOnboarding'

export function ProtectedRoute({ role, onboarding = false }: { role?: UserRole; onboarding?: boolean }) {
  const { user, loading, bootstrapError, onboardingLoading, onboardingError, retry } = useAuth()
  const { t } = useLocale()
  const location = useLocation()
  if (loading)
    return (
      <div className="page-message" role="status">
        {t.sessionChecking}
      </div>
    )
  if (bootstrapError || onboardingError)
    return (
      <div className="page-message" role="alert">
        <p>{t.connectionError}</p>
        <button className="button" onClick={retry}>
          {t.retry}
        </button>
      </div>
    )
  if (!user) return <LoginRequiredNotice destination={`${location.pathname}${location.search}${location.hash}`} />
  if (needsEmailVerification(user)) return <Navigate to="/verify-email" replace />
  if (onboardingLoading)
    return (
      <div className="page-message" role="status">
        {t.checking}
      </div>
    )
  if (role && !user.roles.includes(role)) return <Navigate to="/forbidden" replace />
  if (!onboarding && needsBuyerOnboarding(user))
    return <Navigate to={onboardingDestination(`${location.pathname}${location.search}${location.hash}`)} replace />
  if (!onboarding && needsSellerOnboarding(user))
    return (
      <Navigate to={sellerOnboardingDestination(`${location.pathname}${location.search}${location.hash}`)} replace />
    )
  return <Outlet />
}

export function AccountRedirect() {
  const { user } = useAuth()
  return user ? <Navigate to={workspacePath(user)} replace /> : null
}
