import assert from 'node:assert/strict'
import { changeIncotermLocation as change, hasSeparateDapPlace, initializeIncotermLocation as init, incotermLocationError } from '../VYGO_FE/src/features/trade/model/incotermLocation.ts'

const source = { destination: 'Buyer warehouse', incoterm: 'FCA', incotermPlace: 'Seller warehouse' }
const dap = change(source, { incoterm: 'DAP' }, false)
assert.equal(dap.incotermPlace, source.destination)
assert.equal(change(dap, { destination: 'New warehouse' }, false).incotermPlace, 'New warehouse')
assert.equal(change(dap, { destination: 'New warehouse' }, true).incotermPlace, source.destination)
assert.equal(change(dap, { incoterm: 'FOB' }, false).incotermPlace, '')
assert.equal(change(dap, { incoterm: 'FOB' }, true).incotermPlace, source.destination)
assert.equal(init({ ...dap, incotermPlace: '' }).incotermPlace, source.destination)
const legacy = { ...dap, incotermPlace: 'Separate terminal' }
assert.equal(hasSeparateDapPlace(legacy), true)
assert.deepEqual(init(legacy), legacy)
assert.equal(hasSeparateDapPlace(dap), false)
assert.equal(incotermLocationError(init({ ...dap, destination: 'x'.repeat(301), incotermPlace: '' })), 'destination')
assert.equal(incotermLocationError({ ...legacy, incotermPlace: 'x'.repeat(301) }), 'incotermPlace')
assert.equal(incotermLocationError(dap), null)
console.log('PASS: DAP location follows destination, preserves custom places, clears linked place when changing terms, and validates length.')
