import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { SalesDoc, SalesKind } from '../api/salesTypes'
import { printSales } from '../printing/printSales'
import OrderDocumentActions from './OrderDocumentActions'
import SalesDocumentActions from './SalesDocumentActions'

type Props = {
  doc: SalesDoc | null
  currentKind: SalesKind
  documentDialog: boolean
  editing: boolean
  base: string
  vi: boolean
  locale: string
  busy: boolean
  actions: string[]
  onChat: () => void
  onError: (message: string) => void
  onChoose: (action: string) => void
  onViewOrderChanges: () => void
  onCommission: () => void
}

/** Top action bar of a sales document: chat, print and the actions allowed for the current user. */
export default function SalesDocumentToolbar({
  doc,
  currentKind,
  documentDialog,
  editing,
  base,
  vi,
  locale,
  busy,
  actions,
  onChat,
  onError,
  onChoose,
  onViewOrderChanges,
  onCommission,
}: Props) {
  return (
    <div className="sales-toolbar">
      {!documentDialog && <Link to={base}>{vi ? '← Danh sách' : '← Register'}</Link>}
      {!editing && (
        <>
          {doc && ['Quotation', 'Order'].includes(doc.kind) && doc.state !== 'Cancelled' && (
            <button type="button" aria-haspopup="dialog" disabled={busy} onClick={onChat}>
              <OverviewIcon name="chat" size={16} />
              {vi ? 'Trao đổi' : 'Chat'}
            </button>
          )}
          {doc?.kind === 'Delivery' && doc.state === 'Draft' && doc.operations?.shipmentCancellation && (
            <span className="order-action-status" role="status">
              {vi
                ? 'Đơn đang chờ phản hồi yêu cầu hủy. Nếu hàng chưa giao, hãy hủy phiếu nháp.'
                : 'The order is awaiting a cancellation response. Cancel this draft if the goods have not shipped.'}
            </span>
          )}
          {!documentDialog && currentKind !== 'Payment' && (
            <button
              onClick={() => {
                if (doc && !printSales(doc, vi))
                  onError(vi ? 'Cho phép mở cửa sổ để in chứng từ.' : 'Allow the print window to open.')
              }}
            >
              {vi ? 'In / Lưu PDF' : 'Print / Save PDF'}
            </button>
          )}
          {doc &&
            (doc.kind === 'Order' ? (
              <OrderDocumentActions
                key={`${doc.id}-${doc.version}-${locale}`}
                doc={doc}
                actions={actions}
                base={base}
                vi={vi}
                busy={busy}
                onChoose={onChoose}
                onViewOrderChanges={onViewOrderChanges}
                onCommission={onCommission}
              />
            ) : (
              <SalesDocumentActions
                key={doc.id}
                kind={doc.kind}
                buyer={doc.isBuyer}
                vi={vi}
                busy={busy}
                onChoose={onChoose}
                actions={actions}
              />
            ))}
        </>
      )}
    </div>
  )
}
