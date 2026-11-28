import { useSyncExternalStore } from 'react'

const counts = new Map<string, number>()
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export function startUpload(owner: string) {
  counts.set(owner, (counts.get(owner) ?? 0) + 1)
  listeners.forEach((listener) => listener())
  return () => {
    counts.set(owner, Math.max(0, (counts.get(owner) ?? 1) - 1))
    listeners.forEach((listener) => listener())
  }
}
export function usePendingUploads(owner: string) {
  return useSyncExternalStore(subscribe, () => counts.get(owner) ?? 0)
}
