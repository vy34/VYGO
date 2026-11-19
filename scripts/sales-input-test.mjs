import assert from 'node:assert/strict'
import { prepareSalesInput } from '../VYGO_FE/src/features/trade/model/salesInput.ts'

// Clearing an optional native date input yields an empty string, which DateOnly? rejects.
const cleared = { effectiveFrom: '', effectiveUntil: '', neededOn: '', exchangeRateDate: '', validUntil: '2026-11-16T02:30:00Z', lines: [] }
const body = JSON.parse(JSON.stringify(prepareSalesInput(cleared)))
assert.equal(body.neededOn, null)
assert.equal(body.exchangeRateDate, null)
assert.equal(body.effectiveFrom, null)
assert.equal(body.effectiveUntil, null)
assert.equal(cleared.neededOn, '')
assert.equal(body.validUntil, cleared.validUntil)
const populated = { ...cleared, effectiveFrom: '2026-12-01', effectiveUntil: '2027-11-30', neededOn: '2026-11-20', exchangeRateDate: '2026-11-15' }
assert.deepEqual(prepareSalesInput(populated), populated)
assert.equal(prepareSalesInput({ ...cleared, neededOn: null }).neededOn, null)
console.log('PASS: sales optional dates serialize as null when cleared and preserve populated dates')
