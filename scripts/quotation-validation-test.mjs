import assert from 'node:assert/strict'
import { validateQuotation, quotationErrorTab } from '../VYGO_FE/src/features/trade/model/quotationValidation.ts'

const valid = {
  currency: 'USD', exchangeRate: 25000, validUntil: '2030-01-01T00:00:00Z', paymentTerms: 'Within 10 days', destination: 'Buyer warehouse',
  incoterm: 'FCA', incotermPlace: 'Seller warehouse', lines: [{ name: 'Coffee', unit: 'tons', quantity: 1, unitPrice: 20, taxTreatment: 'Rate', taxRate: 0, discountRate: 0 }],
}
const now = Date.parse('2026-11-14T00:00:00Z')
assert.deepEqual(validateQuotation(valid, true, false, now), {})
for (const [key, value] of [['validUntil', null], ['paymentTerms', ' '], ['exchangeRate', null], ['destination', ''], ['incotermPlace', '']]) {
  assert.ok(validateQuotation({ ...valid, [key]: value }, true, false, now)[key], `Missing ${key} has an error`)
}
for (const [key, value] of [['name', ''], ['unit', ''], ['quantity', 0], ['unitPrice', 0], ['taxTreatment', 'Unspecified'], ['discountRate', 101], ['taxRate', -1]]) {
  assert.ok(validateQuotation({ ...valid, lines: [{ ...valid.lines[0], [key]: value }] }, true, false, now)[`lines.0.${key}`], `Line ${key} has an error`)
}
assert.equal(validateQuotation({ ...valid, currency: 'VND', exchangeRate: null }, true, false, now).exchangeRate, undefined)
assert.ok(validateQuotation(valid, true, true, now).validUntil)
assert.equal(quotationErrorTab('destination'), 'delivery')
assert.equal(quotationErrorTab('lines.2.unitPrice'), 'lines')
assert.equal(quotationErrorTab('paymentTerms'), null)
console.log('PASS: required quotation fields, conditional currency/Incoterm rules, numeric bounds and error tabs')
