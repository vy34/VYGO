import assert from 'node:assert/strict'
import { randomUuid } from '../VYGO_FE/src/shared/lib/randomUuid.ts'

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
assert.match(randomUuid(), uuidV4, 'Native UUID is valid')

const descriptor = Object.getOwnPropertyDescriptor(crypto, 'randomUUID')
try {
  // HTTP LAN origins expose getRandomValues but omit randomUUID.
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
  const ids = Array.from({ length: 1000 }, () => randomUuid())
  for (const id of ids) assert.match(id, uuidV4, 'HTTP fallback produces a valid UUID v4')
  assert.equal(new Set(ids).size, ids.length, 'Fallback generates independent IDs')
} finally {
  if (descriptor) Object.defineProperty(crypto, 'randomUUID', descriptor)
  else delete crypto.randomUUID
}
console.log('PASS: native and HTTP fallback UUIDs, valid v4 format, unique request keys')
