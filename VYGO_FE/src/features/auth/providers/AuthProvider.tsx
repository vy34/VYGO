import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, setAccessToken, setAuthHandlers } from '../../../shared/api/client'
import { authApi, needsEmailVerification } from '../api/authApi'
import type { AuthSession, AuthUser } from '../api/authApi'
import { registerAndroidNotificationPush } from '../api/androidNotificationPush'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { hydrateOnboarding, setOnboardingAccount } from '../../onboarding/api/onboardingApi'

type AuthContextValue = {
  user: AuthUser | null
  loading: boolean
  bootstrapError: boolean
  onboardingLoading: boolean
  onboardingError: boolean
  acceptSession: (session: AuthSession) => void
  clearSession: () => void
  logout: () => Promise<void>
  retry: () => void
}
const AuthContext = createContext<AuthContextValue | null>(null)

function persistAndroidSession() {
  const { VYGO_SESSION } = window as Window & { VYGO_SESSION?: { postMessage(message: string): void } }
  VYGO_SESSION?.postMessage('persist')
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { locale } = useLocale()
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [bootstrapError, setBootstrapError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [onboardingOwner, setOnboardingOwner] = useState<string | null>(null)
  const [onboardingError, setOnboardingError] = useState(false)
  const awaitingEmailVerification = user !== null && needsEmailVerification(user)
  const notificationUserId = !awaitingEmailVerification ? user?.id : null
  useEffect(() => {
    if (notificationUserId) return registerAndroidNotificationPush(locale)
  }, [notificationUserId, locale])
  useEffect(() => {
    if (!user || awaitingEmailVerification) {
      setOnboardingOwner(null)
      return
    }
    let active = true
    setOnboardingError(false)
    void hydrateOnboarding(user)
      .then(() => {
        if (active) setOnboardingOwner(user.id)
      })
      .catch(() => {
        if (active) setOnboardingError(true)
      })
    return () => {
      active = false
    }
    // Refresh tokens do not reload or overwrite an in-progress form.
  }, [user?.id, awaitingEmailVerification, attempt])
  const acceptSession = useCallback((session: AuthSession) => {
    persistAndroidSession()
    setOnboardingAccount(session.user.id)
    setAccessToken(session.accessToken)
    setUser(session.user)
    setBootstrapError(false)
  }, [])
  const clear = useCallback(() => {
    persistAndroidSession()
    setOnboardingAccount(null)
    setAccessToken(null)
    setUser(null)
  }, [])

  useEffect(
    () =>
      setAuthHandlers(async () => {
        acceptSession(await authApi.refresh())
      }, clear),
    [acceptSession, clear],
  )

  useEffect(() => {
    let active = true
    setLoading(true)
    setBootstrapError(false)
    void authApi
      .refresh()
      .then((session) => {
        if (active) acceptSession(session)
      })
      .catch((error) => {
        if (!active) return
        clear()
        setBootstrapError(!(error instanceof ApiError && error.status === 401))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [attempt, acceptSession, clear])

  const logout = useCallback(async () => {
    await authApi.logout()
    clear()
  }, [clear])
  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        bootstrapError,
        onboardingLoading: !!user && onboardingOwner !== user.id,
        onboardingError,
        acceptSession,
        clearSession: clear,
        logout,
        retry: () => setAttempt((current) => current + 1),
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('AuthProvider is required')
  return context
}
