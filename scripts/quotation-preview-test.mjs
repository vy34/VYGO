import assert from 'node:assert/strict'
import { quotationPreview } from '../VYGO_FE/src/features/trade/model/quotationPreview.ts'

const input = (currency, lines, documentDiscount = 0, fee = 0, feeTaxRate = 0) => ({ currency, lines, documentDiscount, fee, feeTaxRate })
const line = (quantity, unitPrice, discountRate = 0, taxRate = 0, taxTreatment = 'Rate') => ({ quantity, unitPrice, discountRate, taxRate, taxTreatment })

assert.deepEqual(quotationPreview(input('VND', [line(1, 20, 2, 2)])), {
  gross: 20, discount: 0, fee: 0, tax: 0, total: 20, lines: [{ total: 20 }],
})
assert.deepEqual(quotationPreview(input('USD', [line(1, 20, 2, 2)])), {
  gross: 20, discount: .4, fee: 0, tax: .39, total: 19.99, lines: [{ total: 19.99 }],
})
const allocated = quotationPreview(input('USD', [line(1, 1, 0, 10), line(1, 2, 0, 10)], .1, .5, 10))
assert.equal(allocated.discount, .1)
assert.equal(allocated.tax, .34)
assert.equal(allocated.total, 3.74)
assert.deepEqual(allocated.lines, [{ total: 1.07 }, { total: 2.12 }])
assert.equal(quotationPreview(input('USD', [line(1, 1.005)])).gross, 1.01, 'decimal midpoint rounds away from zero')
assert.equal(quotationPreview(input('VND', [line(1, .5)])).gross, 1)
assert.equal(quotationPreview(input('USD', [line(1, 100, 0, 10, 'Exempt')])).tax, 0)
assert.equal(quotationPreview(input('VND', [line(1, 1)], 2)), null, 'discount cannot exceed goods amount')
assert.equal(quotationPreview(input('VND', [line(1, Infinity)])), null)
assert.equal(quotationPreview(input('VND', [line(-1, 1)])), null)
assert.equal(quotationPreview(input('VND', [])).total, 0)
console.log('PASS: quotation totals, line and document discounts, fees, tax treatments, currency rounding, invalid drafts')
