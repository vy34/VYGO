import type { SalesDoc, SalesFlow } from '../api/salesApi'

export function orderWorkflow(doc: SalesDoc, flow: SalesFlow) {
  const blockers = flow.completionBlockers
  const completed = !!(doc.completedAt || flow.completedAt)
  const committed = ['Accepted', 'Closed'].includes(doc.state) || completed
  const shipped = committed && !blockers.includes('UNFULFILLED_QUANTITY')
  const paid = shipped && !blockers.some(code => ['OUTSTANDING_BALANCE', 'OVERPAYMENT_REQUIRES_REFUND'].includes(code))
  const done = [committed, shipped, paid, completed]
  const stage = completed ? 3 : done.findIndex(value => !value)
  const pending = flow.documents.filter(d => d.id !== doc.id && !['Cancelled', 'Superseded', 'Declined'].includes(d.state))
  let target: SalesDoc | undefined
  let action: string | undefined
  let message: 'confirm' | 'ship' | 'pay' | 'finish' | 'hold' | 'closed' | 'pending' | 'refund' | 'completed' =
    (['confirm', 'ship', 'pay', 'finish'] as const)[stage]
  if (completed) message = 'completed'
  else if (['Cancelled', 'Declined', 'Superseded'].includes(doc.state)) message = 'closed'
  else if (blockers.includes('OPEN_HOLD_OR_CASE')) {
    message = 'hold'
    if (doc.allowedActions.includes('Release')) action = 'Release'
  } else if (stage === 0) {
    action = ['ConfirmOrder', 'Accept', 'PlaceOrder', 'Submit'].find(a => doc.allowedActions.includes(a))
  } else {
    // Resume an existing document before creating another shipment or payment.
    target = pending.find(d => ['Draft', 'PendingApproval', 'Approved'].includes(d.state) && !['Issue', 'Invoice', 'Credit', 'Receipt', 'Inspection'].includes(d.kind) && (d.kind !== 'Payment' || d.state !== 'Draft' || doc.isBuyer))
    if (target) message = 'pending'
    else if (stage === 1) {
      if (!doc.isBuyer && doc.allowedActions.includes('Create:Delivery')) action = 'Create:Delivery'
    } else if (stage === 2) {
      if (blockers.includes('OVERPAYMENT_REQUIRES_REFUND')) {
        message = 'refund'
      } else if (doc.isBuyer && doc.allowedActions.includes('Create:Payment')) action = 'Create:Payment'
    } else if (!blockers.length && doc.allowedActions.includes('Finalize')) action = 'Finalize'
  }
  return { done, stage, message, action, target }
}
