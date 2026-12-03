import type { ReactNode } from 'react'
import RfqFormDialog from './RfqFormDialog'

/** Wraps a sales document in a dialog when it is opened as a modal form. */
export default function SalesDocumentFrame({
  modal,
  title,
  onClose,
  headerAction,
  children,
}: {
  modal: boolean
  title: string
  onClose: () => void
  headerAction?: ReactNode
  children: ReactNode
}) {
  return modal ? (
    <RfqFormDialog className="quotation-form-dialog" title={title} onClose={onClose} headerAction={headerAction}>
      {children}
    </RfqFormDialog>
  ) : (
    <>{children}</>
  )
}
