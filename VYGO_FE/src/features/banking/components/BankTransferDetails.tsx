import { useState } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { BankPayment } from '../api/bankingApi'

const sandbox = import.meta.env.VITE_BANKHUB_SANDBOX === 'true'

export default function BankTransferDetails({ payment, vi }: { payment: BankPayment; vi: boolean }) {
  const [failedQrUrl, setFailedQrUrl] = useState<string | null>(null)
  const [copiedValue, setCopiedValue] = useState<string | null>(null)
  const qrImageUrl = payment.qrImageUrl?.replace(/-qr_only\.svg(?=\?|$)/, '-print.svg') ?? null
  const qrFailed = !!qrImageUrl && failedQrUrl === qrImageUrl
  const memo = payment.transferMemo || payment.paymentCode
  const money = (value: number) =>
    new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: 'VND' }).format(value)
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedValue(value)
    } catch {
      setCopiedValue(null)
    }
  }
  const copyButton = (value: string, label: string) => (
    <button
      type="button"
      className="bank-payment-copy"
      aria-label={copiedValue === value ? (vi ? 'Đã sao chép' : 'Copied') : label}
      title={copiedValue === value ? (vi ? 'Đã sao chép' : 'Copied') : label}
      onClick={() => {
        void copy(value)
      }}
    >
      <OverviewIcon name={copiedValue === value ? 'check' : 'copy'} size={17} />
    </button>
  )

  return (
    <>
      {sandbox && (
        <p className="bank-payment-status" role="status">
          {vi ? 'QR thử nghiệm · Chỉ dùng giao dịch mô phỏng' : 'Test QR · Use simulated transactions only'}
        </p>
      )}
      <div className="bank-payment-details">
        {qrImageUrl && !qrFailed && (
          <img
            key={qrImageUrl}
            src={qrImageUrl}
            width={600}
            height={776}
            referrerPolicy="no-referrer"
            alt={`${vi ? 'QR chuyển khoản' : 'Bank transfer QR'} · ${money(payment.remainingAmount)} · ${payment.bankName} · ${payment.accountNumber} · ${payment.accountHolder} · ${memo}`}
            onError={() => setFailedQrUrl(qrImageUrl)}
          />
        )}
        {(qrFailed || !qrImageUrl) && (
          <dl>
            <div>
              <dt>{vi ? 'Số tiền' : 'Amount'}</dt>
              <dd>
                <strong>{money(payment.remainingAmount)}</strong>
              </dd>
            </div>
            <div>
              <dt>{vi ? 'Ngân hàng' : 'Bank'}</dt>
              <dd>{payment.bankName}</dd>
            </div>
            <div>
              <dt>{vi ? 'Số tài khoản' : 'Account number'}</dt>
              <dd>
                <strong>{payment.accountNumber}</strong>
                {copyButton(payment.accountNumber, vi ? 'Sao chép số tài khoản' : 'Copy account number')}
              </dd>
            </div>
            <div>
              <dt>{vi ? 'Người nhận' : 'Recipient'}</dt>
              <dd>{payment.accountHolder}</dd>
            </div>
            <div>
              <dt>{vi ? 'Nội dung' : 'Memo'}</dt>
              <dd>
                <strong className="bank-payment-code">{memo}</strong>
                {copyButton(memo, vi ? 'Sao chép nội dung chuyển khoản' : 'Copy transfer memo')}
              </dd>
            </div>
          </dl>
        )}
      </div>
      {qrFailed && (
        <p role="status">
          {sandbox
            ? vi
              ? 'Không tải được mã QR thử nghiệm.'
              : 'Test QR code unavailable.'
            : vi
              ? 'Không tải được mã QR. Chuyển khoản theo thông tin ở trên.'
              : 'QR code unavailable. Use the transfer details above.'}
        </p>
      )}
      {payment.paidAmount > 0 && (
        <p className="bank-payment-received">
          {vi ? 'Đã nhận' : 'Received'}: <strong>{money(payment.paidAmount)}</strong>
        </p>
      )}
      <p className="bank-payment-status" role="status">
        {sandbox
          ? vi
            ? 'Tự động cập nhật khi nhận giao dịch mô phỏng.'
            : 'Updates automatically when a simulated payment is received.'
          : vi
            ? 'Tự động cập nhật khi nhận được tiền.'
            : 'Updates automatically when payment is received.'}
      </p>
    </>
  )
}
