import { useEffect, useState } from 'react'
import { l3Api } from '../api/l3Api'
import type { L3OrderPage } from '../api/l3Api'
import { mergeL3OrderPages } from '../model/l3Actions'

/**
 * VYGO orders a seller can cite as L3 trade evidence, loaded page by page while the draft source is VYGO.
 * The list restarts when the source or the signed-in user changes.
 */
export function useL3Orders(
  admin: boolean,
  source: string | undefined,
  userId: string | undefined,
  attempt: number,
  locale: string,
  onError: (error: unknown) => void,
) {
  const [orders, setOrders] = useState<L3OrderPage | null>(null)
  const [orderPage, setOrderPage] = useState(1)
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [orderLoadAttempt, setOrderLoadAttempt] = useState(0)
  useEffect(() => {
    setOrderPage(1)
    setOrders(null)
  }, [source, userId])
  useEffect(() => {
    if (admin || source !== 'VYGO') return
    const controller = new AbortController()
    setOrdersLoading(true)
    void l3Api
      .orders(orderPage, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        setOrders((current) => mergeL3OrderPages(current, result))
      })
      .catch((e) => {
        if (!controller.signal.aborted) onError(e)
      })
      .finally(() => {
        if (!controller.signal.aborted) setOrdersLoading(false)
      })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admin, source, orderPage, orderLoadAttempt, userId, attempt, locale])
  const loadMore = (nextPage: number) => {
    setOrderPage(nextPage)
    setOrderLoadAttempt((value) => value + 1)
  }
  return { orders, ordersLoading, loadMore }
}
