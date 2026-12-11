import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { NavigateFunction } from 'react-router'

type LeaveRequest = { proceed: () => void }

/**
 * Asks before leaving an editable RFQ: blocks page unload, intercepts plain link clicks and the
 * hosting dialog's `rfq-request-close` event. Disabled for read-only documents.
 */
export function useRfqLeaveGuard(
  root: RefObject<HTMLElement | null>,
  readOnly: boolean,
  busy: boolean,
  navigate: NavigateFunction,
  onCancel: () => void,
) {
  const [leaveRequest, setLeaveRequest] = useState<LeaveRequest | null>(null)
  const allowUnload = useRef(false)

  useEffect(() => {
    if (readOnly) return
    const guard = (e: BeforeUnloadEvent) => {
      if (!allowUnload.current) e.preventDefault()
    }
    window.addEventListener('beforeunload', guard)
    const linkGuard = (e: MouseEvent) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !(e.target instanceof Element)) return
      const link = e.target.closest<HTMLAnchorElement>('a[href]')
      if (!link || link.download || (link.target && link.target !== '_self')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (busy) return
      const destination = new URL(link.href)
      setLeaveRequest({
        proceed: () => {
          if (destination.origin === window.location.origin)
            navigate(destination.pathname + destination.search + destination.hash)
          else {
            allowUnload.current = true
            window.location.assign(destination.href)
          }
        },
      })
    }
    const dialog = root.current?.closest('dialog')
    const closeGuard = (event: Event) => {
      event.preventDefault()
      if (!busy) setLeaveRequest({ proceed: onCancel })
    }
    dialog?.addEventListener('rfq-request-close', closeGuard)
    document.addEventListener('click', linkGuard, true)
    return () => {
      window.removeEventListener('beforeunload', guard)
      document.removeEventListener('click', linkGuard, true)
      dialog?.removeEventListener('rfq-request-close', closeGuard)
    }
  }, [root, readOnly, busy, navigate, onCancel])

  return { leaveRequest, setLeaveRequest }
}
