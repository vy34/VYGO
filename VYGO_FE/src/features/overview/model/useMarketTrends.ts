import { useEffect, useState } from 'react'
import { marketTrendsApi, type MarketTrends } from '../api/marketTrendsApi'

export type MarketTrendsState = { status: 'loading' } | { status: 'ready'; data: MarketTrends } | { status: 'failed' }

/** Loads the public market pulse once for the home page; the hero strip and the section share it. */
export function useMarketTrends(): MarketTrendsState {
  const [state, setState] = useState<MarketTrendsState>({ status: 'loading' })
  useEffect(() => {
    const controller = new AbortController()
    marketTrendsApi
      .get(controller.signal)
      .then((data) => setState({ status: 'ready', data }))
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: 'failed' })
      })
    return () => controller.abort()
  }, [])
  return state
}
