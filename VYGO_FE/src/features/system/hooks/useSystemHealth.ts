import { useCallback, useEffect, useState } from 'react'
import { getJson } from '../../../shared/api/client'

type CheckStatus = 'checking' | 'ready' | 'unavailable'
type HealthResponse = { status: string }
type SystemHealth = { api: CheckStatus; database: CheckStatus }

export function useSystemHealth() {
  const [attempt, setAttempt] = useState(0)
  const [health, setHealth] = useState<SystemHealth>({ api: 'checking', database: 'checking' })

  useEffect(() => {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 10_000)
    let active = true
    setHealth({ api: 'checking', database: 'checking' })

    async function check(key: keyof SystemHealth, path: string) {
      let status: CheckStatus = 'unavailable'
      try {
        const response = await getJson<HealthResponse>(path, controller.signal)
        status = response.status === 'healthy' ? 'ready' : 'unavailable'
      } catch {
        // Connection failures are represented by the status and a retry action.
      }
      if (active) setHealth(current => ({ ...current, [key]: status }))
    }

    void Promise.all([
      check('api', '/health/live'),
      check('database', '/health/ready'),
    ]).finally(() => window.clearTimeout(timeout))

    return () => {
      active = false
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [attempt])

  const retry = useCallback(() => setAttempt(current => current + 1), [])
  return { health, retry, isChecking: health.api === 'checking' || health.database === 'checking' }
}
