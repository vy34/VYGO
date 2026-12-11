import { useEffect } from 'react'

/** Warns before closing the tab or following a link or L3 navigation button while L3 entries are unsaved. */
export function useL3UnsavedGuard(unsaved: boolean, vi: boolean) {
  useEffect(() => {
    if (!unsaved) return
    const listener = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    const click = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('a[href], [data-l3-navigation] button')) return
      if (
        !window.confirm(
          vi ? 'Bạn có nội dung chưa lưu. Rời màn hình này?' : 'You have unsaved entries. Leave this screen?',
        )
      ) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', listener)
    document.addEventListener('click', click, true)
    return () => {
      window.removeEventListener('beforeunload', listener)
      document.removeEventListener('click', click, true)
    }
  }, [unsaved, vi])
}
