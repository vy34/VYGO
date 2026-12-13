import { request } from '../../../shared/api/client'

type AndroidPushBridge = {
  onmessage: ((event: MessageEvent) => void) | null
  postMessage: (message: string) => void
}

export function registerAndroidNotificationPush(locale: 'vi' | 'en') {
  const { VYGO_ORDER_PUSH: bridge } = window as Window & { VYGO_ORDER_PUSH?: AndroidPushBridge }
  if (!bridge) return

  const controller = new AbortController()
  let registeredToken: string | undefined
  const register = () => bridge.postMessage('register')
  bridge.onmessage = ({ data }) => {
    if (controller.signal.aborted || typeof data !== 'string' || !data || data === registeredToken) return
    registeredToken = data
    void request('/api/v1/mobile/notification-push', {
      method: 'PUT',
      body: { token: data, locale },
      signal: controller.signal,
    }).catch(() => {
      if (registeredToken === data) registeredToken = undefined
    })
  }
  window.addEventListener('focus', register)
  register()
  return () => {
    controller.abort()
    window.removeEventListener('focus', register)
    bridge.onmessage = null
  }
}
