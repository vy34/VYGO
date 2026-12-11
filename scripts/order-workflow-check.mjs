import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from '../VYGO_FE/node_modules/typescript/lib/typescript.js'

// Workflow decisions are tested in SalesOrderGuidanceTests against the backend.
// This script checks the localized presentation of that API contract.
const source = await readFile(new URL('../VYGO_FE/src/features/trade/model/orderGuidance.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
const { orderTaskLabel, responsibleLabel, guidanceStageLabel } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
const shipping = { code: 'UNFULFILLED_QUANTITY', item: 'Coffee', quantity: 6, unit: 'tons', amount: null }
assert.match(orderTaskLabel(shipping, 'VND', false), /Coffee: 6 tons/)
assert.match(orderTaskLabel({ code: 'PAYMENT_CONFIRMATION', amount: 4000 }, 'VND', false), /4,000/)
assert.match(orderTaskLabel({ code: 'OPEN_CASE', detail: 'Replace packaging' }, 'VND', false), /Replace packaging/)
assert.equal(responsibleLabel('Seller', false), 'Seller')
assert.equal(responsibleLabel('VYGO', true), 'VYGO')
assert.equal(guidanceStageLabel('Completed', false), 'Order settled')
assert.equal(guidanceStageLabel('Stopped', false), 'Stopped')
assert.match(orderTaskLabel({ code: 'UNKNOWN' }, 'VND', false), /Review/)
assert.notEqual(orderTaskLabel(shipping, 'VND', true), orderTaskLabel(shipping, 'VND', false))
console.log('Passed order guidance presentation checks; workflow decisions covered by backend integration tests.')
