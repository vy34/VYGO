import { useEffect, useState } from 'react'
import { suppliersApi } from '../api/suppliersApi'
import type { Supplier } from '../api/suppliersApi'

export default function useSupplierTranslation(original: Supplier | null, locale: 'vi' | 'en') {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ source: Supplier; profile?: Supplier; failed?: boolean } | null>(null)

  useEffect(() => {
    if (!original || locale !== 'en') return
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)])
    void suppliersApi
      .translate(original.id, signal)
      .then((profile) => {
        if (!controller.signal.aborted) setResult({ source: original, profile })
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ source: original, failed: true })
      })
    return () => controller.abort()
  }, [original, locale, attempt])

  const current = locale === 'en' && result?.source === original ? result : null
  return {
    profile: current?.profile ?? original,
    status:
      locale !== 'en' || !original
        ? 'original'
        : current?.failed
          ? 'error'
          : current?.profile
            ? 'translated'
            : 'loading',
    retry: () => {
      setResult(null)
      setAttempt((value) => value + 1)
    },
  }
}
