import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from '../VYGO_FE/node_modules/typescript/lib/typescript.js'

const source = await readFile(new URL('../VYGO_FE/src/features/trade/model/orderWorkflow.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
const { orderWorkflow } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
const order = { id: 'order', state: 'Accepted', allowedActions: ['Create:Delivery', 'Create:Payment', 'Finalize'], completedAt: null }
const flow = { completionBlockers: [], documents: [], lines: [{ shipped: 10, received: 0 }], completedAt: null }
function check(name, doc, evidence, expected) {
  const result = orderWorkflow({ ...order, ...doc }, { ...flow, ...evidence })
  for (const [key, value] of Object.entries(expected)) assert.deepEqual(result[key], value, `${name}: ${key}`)
}
check('Newly committed order ships first', {}, { completionBlockers: ['UNFULFILLED_QUANTITY', 'OUTSTANDING_BALANCE'] }, { stage: 1, action: 'Create:Delivery' })
check('Early payment does not skip shipping', {}, { completionBlockers: ['UNFULFILLED_QUANTITY'] }, { stage: 1, action: 'Create:Delivery' })
check('Buyer waits for shipment', { allowedActions: ['Create:Payment'] }, { completionBlockers: ['UNFULFILLED_QUANTITY'] }, { stage: 1, action: undefined })
const delivery = { id: 'delivery', kind: 'Delivery', state: 'Draft', allowedActions: ['Confirm'] }
check('Resume a draft instead of duplicating a shipment', {}, { documents: [delivery], completionBlockers: ['UNFULFILLED_QUANTITY', 'PENDING_DOCUMENTS'] }, { target: delivery, action: undefined, message: 'pending' })
const confirmed = { ...delivery, state: 'Confirmed', allowedActions: ['Create:Receipt'] }
check('Shipment proceeds to payment without a receipt', { isBuyer: true }, { documents: [confirmed], completionBlockers: ['OUTSTANDING_BALANCE'] }, { stage: 2, action: 'Create:Payment', target: undefined })
check('Buyer waits for the remaining shipment without a receipt action', { isBuyer: true, allowedActions: ['Create:Payment'] }, { documents: [confirmed], completionBlockers: ['UNFULFILLED_QUANTITY'] }, { stage: 1, target: undefined, action: undefined })
const receipt = { id: 'receipt', kind: 'Receipt', state: 'Confirmed', allowedActions: ['Create:Inspection'] }
check('Legacy receipt drafts do not interrupt payment', { isBuyer: true }, { documents: [{ ...receipt, state: 'Draft' }], completionBlockers: ['OUTSTANDING_BALANCE'] }, { stage: 2, target: undefined, action: 'Create:Payment' })
check('Payment after fulfillment', { isBuyer: true }, { completionBlockers: ['OUTSTANDING_BALANCE'] }, { stage: 2, action: 'Create:Payment' })
check('Seller cannot declare payment even with stale allowed actions', { isBuyer: false }, { completionBlockers: ['OUTSTANDING_BALANCE'] }, { stage: 2, action: undefined })
const payment = { id: 'payment', kind: 'Payment', state: 'Approved', allowedActions: ['Confirm'] }
check('Confirm pending payment before declaring another', {}, { documents: [payment], completionBlockers: ['OUTSTANDING_BALANCE', 'PENDING_DOCUMENTS'] }, { target: payment, action: undefined })
const draftPayment = { ...payment, state: 'Draft', allowedActions: ['Edit', 'SubmitPayment'] }
check('Buyer resumes payment proof draft', { isBuyer: true }, { documents: [draftPayment], completionBlockers: ['OUTSTANDING_BALANCE', 'PENDING_DOCUMENTS'] }, { target: draftPayment, action: undefined })
check('Seller waits while buyer adds payment evidence', { isBuyer: false }, { documents: [draftPayment], completionBlockers: ['OUTSTANDING_BALANCE', 'PENDING_DOCUMENTS'] }, { target: undefined, action: undefined })
const refundable = { ...payment, state: 'Confirmed', allowedActions: ['Create:Refund'] }
check('Overpayment still blocks completion without suggesting a refund button', {}, { documents: [refundable], completionBlockers: ['OVERPAYMENT_REQUIRES_REFUND'] }, { stage: 2, message: 'refund', target: undefined })
check('Ready for bilateral completion', {}, {}, { stage: 3, action: 'Finalize' })
check('Never recommend completion while blocked', {}, { completionBlockers: ['PENDING_DOCUMENTS'] }, { action: undefined })
check('Holds take priority', { allowedActions: ['Release', 'Create:Delivery'] }, { completionBlockers: ['OPEN_HOLD_OR_CASE', 'UNFULFILLED_QUANTITY'] }, { message: 'hold', action: 'Release' })
check('Dispute without release permission', {}, { completionBlockers: ['OPEN_HOLD_OR_CASE'] }, { message: 'hold', action: undefined })
check('Order awaiting seller confirmation', { state: 'AwaitingSeller', allowedActions: ['ConfirmOrder'] }, { completionBlockers: ['ORDER_NOT_ACCEPTED'] }, { stage: 0, action: 'ConfirmOrder' })
check('Cancelled order has no next action', { state: 'Cancelled', allowedActions: [] }, { completionBlockers: ['ORDER_NOT_ACCEPTED'] }, { message: 'closed', action: undefined })
check('Completed order has no next action', { completedAt: '2026-11-14T12:00:00Z' }, {}, { stage: 3, message: 'completed', action: undefined })
console.log('Passed 20 order workflow checks.')
