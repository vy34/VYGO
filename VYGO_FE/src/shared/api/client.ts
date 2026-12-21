const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly traceId?: string,
    public readonly code: string = 'REQUEST_FAILED',
    public readonly errors: Record<string, string[]> = {},
  ) {
    super(`API request failed (${status})`)
    this.name = 'ApiError'
  }
}

export function isSessionExpired(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401 && error.code === 'SESSION_EXPIRED'
}

let accessToken: string | null = null
let csrfToken: { authorization: string | undefined; promise: Promise<string> } | null = null
let refreshHandler: (() => Promise<void>) | null = null
let expiredHandler: (() => void) | null = null
let refreshing: Promise<void> | null = null

async function refreshAccessToken() {
  if (!refreshHandler) throw new ApiError(401)
  const previousToken = accessToken
  refreshing ??= refreshHandler()
    .catch((error) => {
      if (accessToken === previousToken && isSessionExpired(error)) expiredHandler?.()
      throw error
    })
    .finally(() => {
      refreshing = null
    })
  await refreshing
}

// SignalR calls this again when reconnecting; never persist bearer tokens in storage.
export async function getRealtimeAccessToken(): Promise<string> {
  let expires = 0
  try {
    expires = JSON.parse(atob(accessToken!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000
  } catch {
    /* refresh missing/invalid tokens */
  }
  if (!accessToken || expires < Date.now() + 60_000) await refreshAccessToken()
  return accessToken ?? ''
}

export function setAccessToken(token: string | null) {
  accessToken = token
}
export function setAuthHandlers(refresh: () => Promise<void>, expired: () => void) {
  refreshHandler = refresh
  expiredHandler = expired
  return () => {
    refreshHandler = null
    expiredHandler = null
  }
}

async function getCsrfToken(authorization: string | undefined): Promise<string> {
  if (csrfToken && csrfToken.authorization === authorization) return csrfToken.promise
  // Antiforgery tokens are bound to the principal that requests them.
  // Match the mutation's bearer header, including anonymous auth requests.
  const promise = fetch(`${baseUrl}/api/v1/auth/csrf`, {
    credentials: 'include',
    signal: AbortSignal.timeout(15_000),
    headers: authorization ? { Authorization: authorization } : {},
  })
    .then(async (response) => {
      if (!response.ok) throw new ApiError(response.status)
      return ((await response.json()) as { token: string }).token
    })
    .catch((error) => {
      if (csrfToken?.promise === promise) csrfToken = null
      throw error
    })
  csrfToken = { authorization, promise }
  return promise
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  auth?: boolean
  signal?: AbortSignal
  responseType?: 'blob'
}

export async function request<T>(
  path: string,
  options: RequestOptions = {},
  retried = false,
  csrfRetried = false,
): Promise<T> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = { Accept: 'application/json' }
  const requestToken = options.auth === false ? null : accessToken
  if (requestToken) headers.Authorization = `Bearer ${requestToken}`
  if (method !== 'GET') {
    if (!(options.body instanceof FormData)) headers['Content-Type'] = 'application/json'
    headers['X-CSRF-TOKEN'] = await getCsrfToken(headers.Authorization)
  }
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    credentials: 'include',
    signal: options.signal ?? AbortSignal.timeout(15_000),
    body:
      options.body === undefined
        ? undefined
        : options.body instanceof FormData
          ? options.body
          : JSON.stringify(options.body),
  })
  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as {
      traceId?: string
      errorCode?: string
      errors?: Record<string, string[]>
    } | null
    if (problem?.errorCode === 'CSRF_INVALID' && !csrfRetried) {
      csrfToken = null
      return request<T>(path, options, retried, true)
    }
    if (response.status === 401 && options.auth !== false && !retried && refreshHandler) {
      // Another request may have refreshed the bearer while this request was in flight.
      if (requestToken === accessToken) await refreshAccessToken()
      return request<T>(path, options, true, csrfRetried)
    }
    if (response.status === 401 && options.auth !== false && requestToken === accessToken) expiredHandler?.()
    throw new ApiError(response.status, problem?.traceId, problem?.errorCode, problem?.errors)
  }
  if (response.status === 204) return undefined as T
  if (options.responseType === 'blob') return response.blob() as Promise<T>
  return response.json() as Promise<T>
}

export const getJson = <T>(path: string, signal?: AbortSignal) => request<T>(path, { signal })
