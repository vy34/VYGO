import { request, setAccessToken } from '../../shared/api/client'

export type UserRole = 'Buyer' | 'Seller' | 'Admin'
export type AuthUser = { id: string; displayName: string; companyName?: string | null; email: string; roles: UserRole[] }
export type AuthSession = { accessToken: string; expiresAt: string; user: AuthUser }
export type RegisterInput = { displayName: string; companyName: string; email: string; password: string; role: 'Buyer' | 'Seller' }

let refreshPromise: Promise<AuthSession> | null = null

export const authApi = {
  register: (body: RegisterInput) => request<AuthSession>('/api/v1/auth/register', { method: 'POST', body, auth: false }),
  login: (body: { email: string; password: string }) => request<AuthSession>('/api/v1/auth/login', { method: 'POST', body, auth: false }),
  logout: () => request<void>('/api/v1/auth/logout', { method: 'POST', auth: false }),
  refresh: () => {
    refreshPromise ??= request<AuthSession>('/api/v1/auth/refresh', { method: 'POST', auth: false })
      .then(session => { setAccessToken(session.accessToken); return session })
      .finally(() => { refreshPromise = null })
    return refreshPromise
  },
}

export function workspacePath(user: AuthUser) {
  if (user.roles.includes('Admin')) return '/admin'
  if (user.roles.includes('Seller')) return '/seller'
  return '/buyer'
}
