import { useEffect, useState } from 'react'
import { suppliersApi } from './suppliersApi'
import type { SupplierFilters } from './suppliersApi'

export function useSupplierFilters(attempt = 0) {
  const [filters, setFilters] = useState<SupplierFilters | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setError(false)
    void suppliersApi.filters(controller.signal).then(setFilters).catch(() => {
      if (!controller.signal.aborted) setError(true)
    })
    return () => controller.abort()
  }, [attempt])
  return { filters, error }
}
