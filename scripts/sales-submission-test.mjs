import assert from 'node:assert/strict'
import { salesSubmission, pendingSalesSubmission } from '../VYGO_FE/src/features/trade/model/salesSubmission.ts'

for (const [kind, buyer, action] of [
  ['Quotation', false, 'SendQuote'], ['Order', true, 'PlaceOrder'], ['Order', false, 'Submit'],
  ['Contract', false, 'Submit'], ['Payment', true, 'SubmitPayment'], ['Delivery', false, 'Confirm'],
  ['Issue', false, 'Confirm'], ['Invoice', false, 'Confirm'], ['Credit', false, 'Confirm'],
  ['Receipt', true, 'Confirm'], ['Inspection', true, 'Confirm'],
  ['Return', true, 'SubmitDocument'], ['Return', false, 'SubmitDocument'],
  ['Advance', true, 'SubmitDocument'], ['Advance', false, 'Confirm'], ['Refund', false, 'SubmitDocument'],
]) {
  const doc = { kind, isBuyer: buyer, state: 'Draft', allowedActions: [action] }
  assert.equal(salesSubmission(kind, buyer).action, action, `${kind}/${buyer}`)
  assert.equal(pendingSalesSubmission(doc), action)
  assert.equal(pendingSalesSubmission({ ...doc, state: 'Confirmed' }), null, 'Completed retries do not act again')
}
assert.equal(salesSubmission('Order', true, true).action, 'Submit')
for (const kind of ['Contract', 'Order']) {
  assert.equal(pendingSalesSubmission({ kind, isBuyer: false, state: 'ChangesRequested', allowedActions: ['Edit', 'Submit'] }), 'Submit', 'Corrections are sent after saving')
}
assert.equal(pendingSalesSubmission({ kind: 'Order', isBuyer: true, state: 'AwaitingSeller', allowedActions: [] }), null)
assert.equal(pendingSalesSubmission({ kind: 'Payment', isBuyer: true, state: 'Approved', allowedActions: [] }), null)
for (const isBuyer of [true, false]) {
  assert.equal(pendingSalesSubmission({ kind: 'Return', isBuyer, state: 'Approved', allowedActions: ['Confirm'] }), null)
}
assert.equal(pendingSalesSubmission({ kind: 'Quotation', isBuyer: false, state: 'Approved', allowedActions: ['SendQuote'] }), 'SendQuote')
assert.throws(() => pendingSalesSubmission({ kind: 'Payment', isBuyer: true, state: 'Draft', allowedActions: [] }), /SALES_ACTION_FORBIDDEN/)
console.log('PASS: all sales forms submit directly with role-specific actions and completed retries are safe')
