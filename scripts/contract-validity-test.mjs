import assert from 'node:assert/strict'
import { contractExpired } from '../VYGO_FE/src/features/trade/model/contractValidity.ts'

const contract = { kind: 'Contract', state: 'Accepted', effectiveUntil: '2026-11-20' }
assert.equal(contractExpired(contract, Date.parse('2026-11-20T23:59:59Z')), false, 'Expiry date is inclusive')
assert.equal(contractExpired(contract, Date.parse('2026-11-21T00:00:00Z')), true, 'Expired from next UTC date')
const now = Date.parse('2026-11-23T12:00:00Z')
assert.equal(contractExpired(contract, now), true)
assert.equal(contractExpired({ ...contract, state: 'Approved' }, now), true)
assert.equal(contractExpired({ ...contract, effectiveUntil: '2026-11-30' }, now), false)
assert.equal(contractExpired({ ...contract, effectiveUntil: null }, now), false, 'Open-ended contract')
for (const state of ['Draft', 'ChangesRequested', 'Cancelled', 'Declined', 'Closed']) {
  assert.equal(contractExpired({ ...contract, state }, now), false, `${state} retains its status`)
}
assert.equal(contractExpired({ ...contract, kind: 'Order' }, now), false, 'Order workflow is separate')
console.log('PASS: contract expiry, inclusive end date, open-ended contracts, terminal states, and order isolation')
