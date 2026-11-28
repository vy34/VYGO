import { request, setAccessToken } from '../../../shared/api/client'

export type UserRole = 'Buyer' | 'Seller' | 'Admin'
export type AuthUser = {
  id: string
  displayName: string
  companyName?: string | null
  email: string
  roles: UserRole[]
  emailConfirmed?: boolean
  emailVerificationRequired?: boolean
}
export type AccountSession = { id: string; createdAt: string; expiresAt: string; isCurrent: boolean }
export const needsEmailVerification = (user: AuthUser) =>
  user.emailVerificationRequired === true && !user.emailConfirmed
export type AuthSession = { accessToken: string; expiresAt: string; user: AuthUser }
export type RegisterInput = {
  displayName: string
  companyName: string
  email: string
  password: string
  role: 'Buyer' | 'Seller'
}

let refreshPromise: Promise<AuthSession> | null = null

export const authApi = {
  sendVerification: (email: string) =>
    request('/api/v1/auth/resend-verification', { method: 'POST', body: { email }, auth: false }),
  forgotPassword: (email: string) =>
    request('/api/v1/auth/forgot-password', { method: 'POST', body: { email }, auth: false }),
  verifyResetCode: (email: string, token: string) =>
    request<{ token: string; expiresAt: string }>('/api/v1/auth/verify-reset-code', {
      method: 'POST',
      body: { email, token },
      auth: false,
    }),
  verifyEmail: (email: string, token: string) =>
    request<void>('/api/v1/auth/verify-email', { method: 'POST', body: { email, token }, auth: false }),
  resetPassword: (email: string, token: string, password: string) =>
    request<void>('/api/v1/auth/reset-password', { method: 'POST', body: { email, token, password }, auth: false }),
  sessions: () => request<AccountSession[]>('/api/v1/auth/sessions'),
  revokeSession: (id?: string) => request<void>(`/api/v1/auth/sessions${id ? `/${id}` : ''}`, { method: 'DELETE' }),
  register: (body: RegisterInput) =>
    request<AuthSession>('/api/v1/auth/register', { method: 'POST', body, auth: false }),
  login: (body: { email: string; password: string }) =>
    request<AuthSession>('/api/v1/auth/login', { method: 'POST', body, auth: false }),
  logout: () => request<void>('/api/v1/auth/logout', { method: 'POST', auth: false }),
  refresh: () => {
    refreshPromise ??= request<AuthSession>('/api/v1/auth/refresh', { method: 'POST', auth: false })
      .then((session) => {
        setAccessToken(session.accessToken)
        return session
      })
      .finally(() => {
        refreshPromise = null
      })
    return refreshPromise
  },
}

export function workspacePath(user: AuthUser) {
  if (user.roles.includes('Admin')) return '/admin'
  if (user.roles.includes('Seller')) return '/seller'
  return '/buyer'
}
