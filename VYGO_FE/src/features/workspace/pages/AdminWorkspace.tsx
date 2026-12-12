import '../../../shared/styles/page-titles.css'
import { useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router'
import AccountEmailStatus from '../../auth/components/AccountEmailStatus'
import { useAuth } from '../../auth/providers/AuthProvider'
import { ApiError } from '../../../shared/api/client'
import { workspaceApi } from '../api/workspaceApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import WorkspaceNavigation from '../components/WorkspaceNavigation'
import VerificationWorkspace from '../../onboarding/components/VerificationWorkspace'
import L3Workspace from '../../onboarding/components/L3Workspace'
import AdminOverviewDashboard from '../components/AdminOverviewDashboard'
import '../styles/seller-workspace.css'
import '../../onboarding/styles/seller-verification-page.css'
import '../styles/admin-workspace.css'

export default function AdminWorkspace() {
  const { user } = useAuth()
  const { t } = useLocale()
  const location = useLocation()
  const [access, setAccess] = useState<'loading' | 'ready' | 'error' | 'forbidden'>('loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setAccess('loading')
    void workspaceApi
      .checkAccess('admin', controller.signal)
      .then(() => {
        if (!controller.signal.aborted) setAccess('ready')
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setAccess(error instanceof ApiError && error.status === 403 ? 'forbidden' : 'error')
      })
    return () => controller.abort()
  }, [attempt, user?.id])
  if (access === 'loading')
    return (
      <div className="page-message" role="status">
        {t.checking}
      </div>
    )
  if (access !== 'ready')
    return (
      <div className="page-message" role="alert">
        <p>{access === 'forbidden' ? t.forbiddenText : t.connectionError}</p>
        <button className="button" onClick={() => setAttempt((value) => value + 1)}>
          {t.retry}
        </button>
      </div>
    )
  if (location.pathname === '/admin' && location.hash === '#workspace-verification')
    return <Navigate to="/admin/verification" replace />
  return (
    <section className="seller-studio admin-studio" aria-label={t.adminWorkspace}>
      <WorkspaceNavigation role="Admin" />
      <div className="ss-layout">
        <div className="ss-body">
          <Outlet />
        </div>
      </div>
    </section>
  )
}

export function AdminOverview() {
  return <AdminOverviewDashboard />
}

export function AdminVerification() {
  const { locale } = useLocale()
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const level = params.get('tab') === 'l3' ? 'l3' : 'base'
  const setLevel = (tab: 'base' | 'l3') => {
    const next = new URLSearchParams(params)
    if (tab === 'l3') next.set('tab', tab)
    else next.delete('tab')
    setParams(next)
  }
  return (
    <div className="ss-verification admin-verification">
      <header className="verification-intro">
        <h1 id="verification-heading" className="workspace-page-title">
          <OverviewIcon name="shield" size={22} />
          {locale === 'vi' ? 'Thẩm định hồ sơ người bán' : 'Seller verification reviews'}
        </h1>
      </header>
      <nav
        className="verification-tabs"
        data-l3-navigation
        aria-label={locale === 'vi' ? 'Cấp xác minh' : 'Verification level'}
      >
        <button type="button" aria-pressed={level === 'base'} onClick={() => setLevel('base')}>
          L1 / L2
        </button>
        <button type="button" aria-pressed={level === 'l3'} onClick={() => setLevel('l3')}>
          {locale === 'vi' ? 'L3 · Giao dịch' : 'L3 · Trade'}
        </button>
      </nav>
      {level === 'l3' ? (
        <L3Workspace key={user?.id} admin />
      ) : (
        <VerificationWorkspace admin renderHeader={() => null} />
      )}
    </div>
  )
}

export function AdminAccount() {
  const { user } = useAuth()
  const { locale, t } = useLocale()
  const vi = locale === 'vi'
  return (
    <div className="ss-account admin-account">
      <header className="ss-page-heading">
        <div>
          <h1 className="workspace-page-title">
            <OverviewIcon name="briefcase" size={22} />
            {vi ? 'Tài khoản quản trị' : 'Admin account'}
          </h1>
        </div>
      </header>
      <section className="ss-account-card ss-account-details">
        <dl>
          {[
            [t.displayName, user?.displayName],
            [t.accountEmail, user?.email],
            [t.accountRoles, user?.roles.map((role) => t[role]).join(', ')],
          ].map(([label, value]) => (
            <div key={label} data-field-size="standard">
              <dt>{label}</dt>
              <dd>{value || '—'}</dd>
            </div>
          ))}
          <AccountEmailStatus />
        </dl>
      </section>
    </div>
  )
}
