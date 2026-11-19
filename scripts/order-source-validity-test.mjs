import assert from 'node:assert/strict'
import { orderSourceEffective } from '../VYGO_FE/src/features/trade/model/orderSourceValidity.ts'

const now = Date.parse('2026-11-15T12:00:00Z')
const quote = { kind: 'Quotation', validUntil: '2026-11-15T12:00:01Z' }
assert.equal(orderSourceEffective(quote, now), true)
assert.equal(orderSourceEffective({ ...quote, validUntil: '2026-11-15T12:00:00Z' }, now), false)
assert.equal(orderSourceEffective({ ...quote, validUntil: '2026-11-14T12:00:00Z' }, now), false)
const contract = { kind: 'Contract', effectiveFrom: '2026-11-15', effectiveUntil: '2026-11-15', validUntil: '2026-11-01T12:00:00Z' }
assert.equal(orderSourceEffective(contract, now), true)
assert.equal(orderSourceEffective({ ...contract, effectiveUntil: null }, now), true)
assert.equal(orderSourceEffective({ ...contract, effectiveFrom: '2026-11-16' }, now), false)
assert.equal(orderSourceEffective({ ...contract, effectiveUntil: '2026-11-14' }, now), false)
assert.equal(orderSourceEffective({ ...contract, effectiveFrom: null }, now), false)
assert.equal(orderSourceEffective({ kind: 'Order' }, now), false)
console.log('PASS: source validity checks quotation expiry and inclusive contract terms')
