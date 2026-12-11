import { quotationPrintHtml } from './printQuotation'
import { salesDocumentPrintHtml } from './printSalesDocument'
import type { SalesDoc } from '../api/salesTypes'

export function openSalesPrintWindow() {
  const win = window.open('', '_blank', 'noopener=false,width=1100,height=800')
  if (win) win.opener = null
  return win
}

export function printSales(doc: SalesDoc, vi: boolean, win = openSalesPrintWindow()) {
  if (!win) return false
  win.document.write(doc.kind === 'Quotation' ? quotationPrintHtml(doc, vi) : salesDocumentPrintHtml(doc, vi))
  win.document.close()
  win.focus()
  win.print()
  return true
}
