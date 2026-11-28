export type AuthNavigationState = { from?: string; reason?: 'login-required' }

// Only allow internal destinations. Authentication pages must not redirect to themselves.
export function safeReturnPath(value: unknown): string | null {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\\\s\u0000-\u001f\u007f]/.test(value)
  )
    return null
  try {
    const url = new URL(value, 'https://vygo.local')
    const decodedPath = decodeURIComponent(url.pathname)
    if (
      url.origin !== 'https://vygo.local' ||
      decodedPath.startsWith('//') ||
      decodedPath.includes('\\') ||
      /^\/(login|register)(\/|$)/i.test(decodedPath)
    )
      return null
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return null
  }
}

export function readAuthNavigation(state: unknown): AuthNavigationState {
  if (!state || typeof state !== 'object') return {}
  const { from, reason } = state as Record<string, unknown>
  return { from: safeReturnPath(from) ?? undefined, reason: reason === 'login-required' ? reason : undefined }
}
