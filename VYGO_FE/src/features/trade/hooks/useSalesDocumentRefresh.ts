import { useEffect } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { salesApi } from '../api/salesApi'
import type { SalesDoc } from '../api/salesTypes'

const REFRESH_INTERVAL_MS = 5000

/**
 * Keeps an open document in sync with the server while the user is only viewing it: polls, and
 * refreshes on window focus, tab visibility and bank-payment events. Paused while editing or acting.
 */
export function useSalesDocumentRefresh(
  id: string | undefined,
  doc: SalesDoc | null,
  paused: boolean,
  setDoc: Dispatch<SetStateAction<SalesDoc | null>>,
) {
  useEffect(() => {
    if (!id || !doc || doc.id !== id || paused) return
    const controller = new AbortController()
    let refreshing = false
    const refresh = async () => {
      if (document.hidden || refreshing) return
      refreshing = true
      try {
        const updated = await salesApi.get(id, controller.signal)
        if (!controller.signal.aborted) {
          // Related payments and shipments can change without changing the document version.
          setDoc((current) =>
            current === doc && JSON.stringify(current) !== JSON.stringify(updated) ? updated : current,
          )
        }
      } catch {
        // Keep the current form usable; the next refresh retries transient failures.
      } finally {
        refreshing = false
      }
    }
    const onFocus = () => {
      void refresh()
    }
    const timer = window.setInterval(onFocus, REFRESH_INTERVAL_MS)
    window.addEventListener('focus', onFocus)
    window.addEventListener('vygo:bank-payment', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('vygo:bank-payment', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [id, doc, paused, setDoc])
}
