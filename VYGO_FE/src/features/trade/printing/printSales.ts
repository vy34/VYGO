import { quotationPrintHtml } from './printQuotation'
import { salesDocumentPrintHtml } from './printSalesDocument'
import type { SalesDoc } from '../api/salesApi'

export function printSales(doc: SalesDoc, vi: boolean) {
  const win = window.open('', '_blank', 'noopener=false,width=1100,height=800')
  if (!win) return false
  win.opener = null
  win.document.write(doc.kind === 'Quotation' ? quotationPrintHtml(doc, vi) : salesDocumentPrintHtml(doc, vi))
  win.document.close()
  win.focus()
  win.print()
  return true
}
