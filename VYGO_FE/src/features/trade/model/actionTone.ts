/** Visual emphasis only; server-provided allowedActions still controls permissions. */
export function actionTone(action: string) {
  if (['Cancel', 'Decline', 'Reject', 'Hold'].includes(action)) return 'danger'
  if (
    [
      'Submit',
      'SubmitDocument',
      'SubmitPayment',
      'Approve',
      'Publish',
      'SendQuote',
      'Accept',
      'PlaceOrder',
      'ConfirmOrder',
      'Confirm',
      'Finalize',
      'EscalateShipmentCancellation',
      'Respond',
      'Create:Order',
      'Create:Quotation',
      'Quote',
    ].includes(action)
  )
    return 'primary'
  return undefined
}
