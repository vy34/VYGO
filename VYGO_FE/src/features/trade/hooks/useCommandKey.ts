import { randomUuid } from '../../../shared/lib/randomUuid'
import { useRef } from 'react'

/** Returns a stable idempotency key for a payload; a new key is issued when the payload changes. */
export function useCommandKey() {
  const ref = useRef({ value: '', key: '' })
  return (value: unknown) => {
    const text = JSON.stringify(value)
    if (ref.current.value !== text || !ref.current.key) ref.current = { value: text, key: randomUuid() }
    return ref.current.key
  }
}
