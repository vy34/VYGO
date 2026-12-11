import { useEffect, useRef, useState } from 'react'
import type { NavigateFunction } from 'react-router'

type LeaveRequest = { proceed: () => void }

const isPlainPrimaryClick = (event: MouseEvent, anchor: HTMLAnchorElement) =>
  !anchor.download &&
  anchor.target !== '_blank' &&
  event.button === 0 &&
  !event.ctrlKey &&
  !event.metaKey &&
  !event.shiftKey &&
  anchor.href !== location.href

/**
 * While `editing`, blocks page unload and intercepts in-page link clicks so the user can confirm
 * discarding changes. `requestLeave` runs `proceed` immediately when nothing is being edited.
 */
export function useUnsavedChangesGuard(editing: boolean, busy: boolean, navigate: NavigateFunction) {
  const [leaveRequest, setLeaveRequest] = useState<LeaveRequest | null>(null)
  const allowUnload = useRef(false)

  useEffect(() => {
    if (!editing) return
    const prevent = (e: BeforeUnloadEvent) => {
      if (!allowUnload.current) e.preventDefault()
    }
    window.addEventListener('beforeunload', prevent)
    const leave = (e: MouseEvent) => {
      const anchor = e.target instanceof Element ? e.target.closest('a[href]') : null
      if (!(anchor instanceof HTMLAnchorElement) || !isPlainPrimaryClick(e, anchor)) return
      e.preventDefault()
      e.stopPropagation()
      if (busy) return
      const destination = new URL(anchor.href)
      setLeaveRequest({
        proceed: () => {
          if (destination.origin === window.location.origin)
            void navigate(destination.pathname + destination.search + destination.hash)
          else {
            allowUnload.current = true
            window.location.assign(destination.href)
          }
        },
      })
    }
    document.addEventListener('click', leave, true)
    return () => {
      window.removeEventListener('beforeunload', prevent)
      document.removeEventListener('click', leave, true)
    }
  }, [editing, busy, navigate])

  function requestLeave(proceed: () => void) {
    if (busy) return
    if (editing) setLeaveRequest({ proceed })
    else proceed()
  }

  return { leaveRequest, setLeaveRequest, requestLeave }
}
