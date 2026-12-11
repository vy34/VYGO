import { useEffect, useRef } from 'react'
import type { Dispatch, RefObject, SetStateAction } from 'react'
import { supplierChatApi } from '../api/supplierChatApi'
import type { SupplierConversation } from '../api/supplierChatApi'

/**
 * Marks the newest incoming message as read once the conversation is visible, focused and scrolled to the bottom.
 * Re-checks on scroll, window focus and visibility changes; the receipt is shown only after the API confirms it.
 */
export function useChatReadReceipts(
  thread: SupplierConversation | null,
  activeView: boolean,
  log: RefObject<HTMLDivElement | null>,
  nearBottom: RefObject<boolean>,
  setThread: Dispatch<SetStateAction<SupplierConversation | null>>,
) {
  const reading = useRef(new Set<string>())
  useEffect(() => {
    if (!thread || !activeView) return
    const incoming = thread.messages
      .filter((message) => !message.isAutomatic && message.isBuyer !== thread.isBuyer)
      .at(-1)
    const acknowledge = async () => {
      if (
        !incoming ||
        document.hidden ||
        !document.hasFocus() ||
        !nearBottom.current ||
        reading.current.has(thread.id) ||
        incoming.id <= (thread.ownReceipt?.readThrough ?? 0)
      )
        return
      reading.current.add(thread.id)
      try {
        const receipt = await supplierChatApi.acknowledge(thread.id, incoming.id, true)
        setThread((previous) =>
          previous?.id === thread.id
            ? {
                ...previous,
                ownReceipt: {
                  deliveredThrough: Math.max(previous.ownReceipt?.deliveredThrough ?? 0, receipt.deliveredThrough),
                  readThrough: Math.max(previous.ownReceipt?.readThrough ?? 0, receipt.readThrough),
                },
              }
            : previous,
        )
      } catch {
        /* Do not claim a read until SQL confirms it. */
      } finally {
        reading.current.delete(thread.id)
      }
    }
    const onScroll = () => {
      const element = log.current
      nearBottom.current = !!element && element.scrollHeight - element.scrollTop - element.clientHeight < 32
      void acknowledge()
    }
    const frame = requestAnimationFrame(() => {
      void acknowledge()
    })
    const element = log.current
    element?.addEventListener('scroll', onScroll)
    window.addEventListener('focus', onScroll)
    document.addEventListener('visibilitychange', onScroll)
    return () => {
      cancelAnimationFrame(frame)
      element?.removeEventListener('scroll', onScroll)
      window.removeEventListener('focus', onScroll)
      document.removeEventListener('visibilitychange', onScroll)
    }
  }, [thread, activeView, log, nearBottom, setThread])
}
