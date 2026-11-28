import { randomUuid } from '../../../shared/lib/randomUuid'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useRef, useState } from 'react'
import { commissionPaymentsApi } from '../api/commissionPaymentsApi'
import type { CommissionBank } from '../api/commissionPaymentsApi'
import { salesError } from '../model/salesLabels'
import { formatMoney } from '../model/money'
import SalesActionDialog from './SalesActionDialog'
import CommissionTransferQr from './CommissionTransferQr'
import '../styles/commission-payments.css'

export default function ManualCommissionPayment({
  orderId,
  orderNumber,
  bank,
  outstanding,
  vi,
  onClose,
  onSaved,
}: {
  orderId: string
  orderNumber: string
  bank: CommissionBank
  outstanding: number
  vi: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const [amount, setAmount] = useState(String(outstanding))
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const command = useRef({ payload: '', key: randomUuid() })
  const transferMemo = `VYGO HH ${orderNumber}`
  return (
    <SalesActionDialog
      modal
      label={vi ? 'Thanh toán hoa hồng VYGO' : 'Pay VYGO commission'}
      busy={busy}
      onClose={onClose}
    >
      <form
        className="commission-payment-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (busy) return
          if (!files.length) {
            setError(vi ? 'Bắt buộc đính kèm minh chứng chuyển khoản.' : 'Attach transfer evidence.')
            return
          }
          const payload = JSON.stringify({
            amount,
            version: bank.version,
            files: files.map((file) => [file.name, file.size, file.lastModified]),
          })
          if (command.current.payload !== payload) command.current = { payload, key: randomUuid() }
          const body = new FormData()
          body.append('requestKey', command.current.key)
          body.append('amount', amount)
          body.append('bankVersion', bank.version)
          files.forEach((file) => body.append('files', file))
          setBusy(true)
          setError('')
          void commissionPaymentsApi
            .submit(orderId, body)
            .then(onSaved)
            .catch((reason) => setError(salesError(reason, vi)))
            .finally(() => setBusy(false))
        }}
      >
        {error && <ToastNotice variant="error">{error}</ToastNotice>}
        <p>
          {vi
            ? 'Chuyển khoản vào tài khoản dưới đây, sau đó gửi minh chứng để VYGO đối soát.'
            : 'Transfer to the account below, then submit proof for VYGO to reconcile.'}
        </p>
        <div className="commission-transfer-details">
          <div className="commission-payment-fields">
            <h3>{vi ? 'Thông tin chuyển khoản' : 'Transfer details'}</h3>
            <dl className="commission-transfer-account">
              <dt>{vi ? 'Ngân hàng' : 'Bank'}</dt>
              <dd>{bank.bankName}</dd>
              <dt>{vi ? 'Số tài khoản' : 'Account number'}</dt>
              <dd>
                <strong>{bank.accountNumber}</strong>
              </dd>
              <dt>{vi ? 'Chủ tài khoản' : 'Account holder'}</dt>
              <dd>{bank.accountHolder}</dd>
              <dt>{vi ? 'Nội dung chuyển khoản' : 'Transfer memo'}</dt>
              <dd>
                <strong>{transferMemo}</strong>
              </dd>
              <dt>{vi ? 'Còn phải trả' : 'Outstanding'}</dt>
              <dd>{formatMoney(outstanding, bank.currency, vi)}</dd>
            </dl>
            <fieldset disabled={busy} className="sales-fieldset commission-payment-evidence">
              <legend>{vi ? 'Xác nhận chuyển khoản' : 'Transfer confirmation'}</legend>
              <label data-field-size="short">
                <span>{vi ? 'Số tiền đã chuyển' : 'Amount transferred'}</span>
                <input
                  type="number"
                  required
                  min={bank.currency === 'VND' ? 1 : 0.01}
                  max={outstanding}
                  step={bank.currency === 'VND' ? 1 : 0.01}
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
              </label>
              <label data-field-size="standard">
                <span>{vi ? 'Minh chứng thanh toán *' : 'Payment proof *'}</span>
                <input
                  type="file"
                  multiple
                  required
                  accept="application/pdf,image/png,image/jpeg"
                  onChange={(event) => {
                    const selected = Array.from(event.target.files ?? [])
                    if (
                      selected.length > 10 ||
                      selected.some(
                        (file) =>
                          !['application/pdf', 'image/png', 'image/jpeg'].includes(file.type) ||
                          file.size <= 4 ||
                          file.size > 5_000_000,
                      )
                    ) {
                      setError(
                        vi
                          ? 'Chọn tối đa 10 tệp PDF, PNG, JPEG; tối đa 5 MB/tệp.'
                          : 'Select up to 10 PDF, PNG or JPEG files, 5 MB each.',
                      )
                      setFiles([])
                      event.target.value = ''
                      return
                    }
                    setFiles(selected)
                    setError('')
                  }}
                />
              </label>
              <small className="commission-payment-file-hint">
                {vi ? 'PDF, PNG hoặc JPEG · Tối đa 10 tệp, 5 MB/tệp' : 'PDF, PNG or JPEG · Up to 10 files, 5 MB each'}
              </small>
            </fieldset>
          </div>
          <CommissionTransferQr bank={bank} amount={amount} outstanding={outstanding} memo={transferMemo} vi={vi} />
        </div>
        <p className="commission-payment-notice">
          {vi
            ? 'Gửi minh chứng chưa làm giảm công nợ. Phí chỉ được ghi nhận đã trả sau khi VYGO xác nhận thực nhận.'
            : 'Submitting proof does not reduce the balance. VYGO must confirm actual receipt first.'}
        </p>
        <footer className="sales-action-footer">
          <button type="button" disabled={busy} onClick={onClose}>
            {vi ? 'Hủy' : 'Cancel'}
          </button>
          <button type="submit" disabled={busy} data-tone="primary">
            {busy ? (vi ? 'Đang gửi…' : 'Submitting…') : vi ? 'Gửi thanh toán' : 'Submit payment'}
          </button>
        </footer>
      </form>
    </SalesActionDialog>
  )
}
