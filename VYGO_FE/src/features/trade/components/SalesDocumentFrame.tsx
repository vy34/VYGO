import type { ReactNode } from 'react'
import RfqFormDialog from './RfqFormDialog'

/** Wraps a sales document in a dialog when it is opened as a modal form. */
export default function SalesDocumentFrame({
  modal,
  title,
  onClose,
  children,
}: {
  modal: boolean
  title: string
  onClose: () => void
  children: ReactNode
}) {
  return modal ? (
    <RfqFormDialog className="quotation-form-dialog" title={title} onClose={onClose}>
      {children}
    </RfqFormDialog>
  ) : (
    <>{children}</>
  )
}
