import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { tradeApi, tradeError, quotationProgress } from '../api/tradeApi'
import { useSupplierChat } from '../providers/SupplierChatProvider'
import type { Rfq } from '../api/tradeApi'
import { buyerSalesPaths } from '../model/buyerSalesPaths'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import ConfirmDialog from '../../../shared/components/dialogs/ConfirmDialog'
import RfqEditor from './RfqEditor'

export default function RfqDocument({
  value,
  onChanged,
  base,
}: {
  value: Rfq
  onChanged: (r: Rfq) => void
  base: string
}) {
  const { openChat } = useSupplierChat()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const actions = value.allowedActions || []
  const canEdit = value.kind !== 'Sample' && actions.includes('Edit')
  const canAmend = value.kind !== 'Sample' && actions.includes('Amend')
  const [editor, setEditor] = useState<'edit' | 'amend' | null>(params.get('edit') === '1' && canEdit ? 'edit' : null)
  const [openedAt] = useState(() => Date.now())
  const [confirmClose, setConfirmClose] = useState(false)
  const [closing, setClosing] = useState(false)
  const [closeError, setCloseError] = useState('')
  const closeKey = useRef(randomUuid())
  async function stopReceiving() {
    if (closing) return
    setConfirmClose(false)
    setClosing(true)
    setCloseError('')
    try {
      onChanged(
        await tradeApi.act(
          value.id,
          value.version,
          'Close',
          vi ? 'Bên mua ngừng nhận báo giá.' : 'Buyer stopped receiving quotations.',
          closeKey.current,
        ),
      )
    } catch (error) {
      setCloseError(tradeError(error, vi))
    } finally {
      setClosing(false)
    }
  }
  if (editor)
    return (
      <RfqEditor
        initial={value}
        amend={editor === 'amend'}
        onSaved={(r) => {
          setEditor(null)
          void navigate(`${base}/${r.id}`, { replace: true })
          onChanged(r)
        }}
        onCancel={() => {
          setEditor(null)
          void navigate(`${base}/${value.id}`, { replace: true })
        }}
      />
    )
  return (
    <>
      {closeError && <ToastNotice variant="error">{closeError}</ToastNotice>}
      {value.kind !== 'Sample' && (
        <p className="sales-notice">
          {quotationProgress(value, vi)}
          {value.quotationId && (
            <>
              {' '}
              ·{' '}
              <Link to={`${value.isBuyer ? buyerSalesPaths.Quotation : '/seller/sales'}/${value.quotationId}`}>
                {vi ? 'Xem báo giá' : 'View quotation'}
              </Link>
            </>
          )}
        </p>
      )}
      {confirmClose && (
        <ConfirmDialog
          title={vi ? 'Ngừng nhận báo giá?' : 'Stop receiving quotations?'}
          message={
            vi
              ? 'Nhà cung cấp sẽ không thể gửi báo giá mới hoặc bản điều chỉnh. Báo giá đã gửi còn hiệu lực vẫn có thể được lựa chọn.'
              : 'The supplier will no longer be able to send quotations or revisions. Existing valid quotations can still be selected.'
          }
          confirmLabel={vi ? 'Ngừng nhận báo giá' : 'Stop receiving quotations'}
          cancelLabel={vi ? 'Quay lại' : 'Go back'}
          onCancel={() => setConfirmClose(false)}
          onConfirm={() => {
            void stopReceiving()
          }}
        />
      )}
      {value.terms?.responseDeadline && Date.parse(value.terms.responseDeadline) <= openedAt && (
        <p className="sales-notice">
          {vi
            ? 'Đã hết hạn nhận báo giá mới. Báo giá đã gửi vẫn giữ hiệu lực riêng; Buyer có thể điều chỉnh/gia hạn RFQ nếu chưa có cam kết.'
            : 'The response window has closed. Existing quotations retain their own validity; the buyer may amend/extend an uncommitted RFQ.'}
        </p>
      )}
      {!value.terms && (
        <p className="sales-notice">
          {vi
            ? 'Phiếu lịch sử: điều kiện nằm trong nội dung gốc. Hệ thống không tự suy diễn thành điều khoản đã chốt.'
            : 'Legacy record: requested terms remain in the original text and are not inferred as agreed terms.'}
        </p>
      )}
      <RfqEditor
        key={`${value.id}-${value.version}`}
        initial={value}
        readOnly
        onSaved={onChanged}
        onCancel={() => {
          void navigate(base)
        }}
        viewActions={
          <>
            <button
              type="button"
              onClick={() =>
                openChat(
                  value.isBuyer
                    ? { sellerId: value.sellerId, label: value.sellerName }
                    : { rfqId: value.id, label: value.buyerName },
                )
              }
            >
              <OverviewIcon name="chat" size={16} />
              {vi ? 'Trao đổi' : 'Chat'}
            </button>
            {!value.isBuyer && value.kind !== 'Sample' && actions.includes('CreateQuotation') && (
              <button
                type="button"
                onClick={() => {
                  void navigate(`/seller/sales?rfq=${encodeURIComponent(value.id)}`)
                }}
              >
                <OverviewIcon name="document" size={16} />
                {vi ? 'Lập báo giá' : 'Create quotation'}
              </button>
            )}
            <button
              type="button"
              disabled={!value.isBuyer || value.kind === 'Sample'}
              onClick={() => {
                void navigate('/buyer/rfqs/new')
              }}
            >
              {vi ? 'Mới' : 'New'}
            </button>
            <button
              type="button"
              disabled={!canEdit && !canAmend}
              onClick={() => setEditor(canEdit ? 'edit' : 'amend')}
            >
              {vi ? 'Sửa' : 'Edit'}
            </button>
            {value.isBuyer && value.kind !== 'Sample' && actions.includes('Close') && (
              <button type="button" disabled={closing} onClick={() => setConfirmClose(true)}>
                {closing ? '…' : vi ? 'Ngừng nhận báo giá' : 'Stop receiving quotations'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void navigate(base)
              }}
            >
              {vi ? 'Đóng cửa sổ' : 'Close window'}
            </button>
          </>
        }
      />
    </>
  )
}
