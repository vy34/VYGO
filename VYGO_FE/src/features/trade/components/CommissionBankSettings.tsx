import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { ApiError } from '../../../shared/api/client'
import { commissionPaymentsApi } from '../api/commissionPaymentsApi'
import type { CommissionBank } from '../api/commissionPaymentsApi'
import { salesError } from '../model/salesLabels'
import ReceivingBankAccounts from '../../banking/components/ReceivingBankAccounts'
import type { BankAccount } from '../../banking/api/bankingApi'
import '../styles/commission-payments.css'
import '../styles/commission-bank-settings.css'

function bankSettingsError(error: unknown, vi: boolean) {
  const messages: Record<string, [string, string]> = {
    BANK_ACCOUNT_UNAVAILABLE: [
      'Chưa có tài khoản ngân hàng mặc định của VYGO đang hoạt động. Hãy kết nối ngân hàng ở phần trên và đặt tài khoản làm mặc định.',
      'No active default VYGO bank account is available. Connect a bank account above and set it as default.',
    ],
    BANK_AUTOMATION_DISABLED: [
      'Dịch vụ kết nối ngân hàng chưa được bật. Bạn có thể nhập và lưu thông tin tài khoản bên dưới.',
      'Bank linking is not enabled. You can enter and save account details below.',
    ],
    BANK_PROVIDER_UNAVAILABLE: [
      'Chưa xác minh được tài khoản với dịch vụ ngân hàng. Hãy làm mới liên kết ngân hàng rồi thử lại.',
      'Could not verify the account with the banking service. Refresh the bank connection and try again.',
    ],
    BANK_COMPANY_REVIEW_REQUIRED: [
      'Liên kết ngân hàng của VYGO cần được kiểm tra. Hãy kiểm tra thông tin kết nối ở phần trên.',
      'VYGO’s bank connection needs review. Check the connection details above.',
    ],
  }
  return error instanceof ApiError && messages[error.code] ? messages[error.code][vi ? 0 : 1] : salesError(error, vi)
}

function BankForm({
  currency,
  vi,
  onCurrencyChange,
  linkedAccount,
  onLinkedAccountUnavailable,
}: {
  currency: string
  vi: boolean
  onCurrencyChange: (currency: string) => void
  linkedAccount: BankAccount | null
  onLinkedAccountUnavailable: () => void
}) {
  const [bank, setBank] = useState<CommissionBank | null>(null)
  const [draft, setDraft] = useState({ bankName: '', accountNumber: '', accountHolder: '' })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [retry, setRetry] = useState(0)
  const [canReload, setCanReload] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    void commissionPaymentsApi
      .bank(currency, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setBank(value)
          setDraft({
            bankName: value?.bankName ?? '',
            accountNumber: value?.accountNumber ?? '',
            accountHolder: value?.accountHolder ?? '',
          })
          setError('')
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          setError(bankSettingsError(reason, vi))
          setCanReload(true)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [currency, vi, retry])
  function useLinkedBank() {
    if (loading || busy || !linkedAccount) return
    setBusy(true)
    setError('')
    setCanReload(false)
    setSaved(false)
    void commissionPaymentsApi
      .useLinkedBank(bank?.version ?? '')
      .then((value) => {
        setBank(value)
        setDraft({ bankName: value.bankName, accountNumber: value.accountNumber, accountHolder: value.accountHolder })
        setSaved(true)
      })
      .catch((reason) => {
        setError(bankSettingsError(reason, vi))
        if (
          reason instanceof ApiError &&
          [
            'BANK_ACCOUNT_UNAVAILABLE',
            'BANK_AUTOMATION_DISABLED',
            'BANK_PROVIDER_UNAVAILABLE',
            'BANK_COMPANY_REVIEW_REQUIRED',
          ].includes(reason.code)
        )
          onLinkedAccountUnavailable()
      })
      .finally(() => setBusy(false))
  }
  return (
    <form
      className="commission-bank-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (busy || loading) return
        setBusy(true)
        setError('')
        setCanReload(false)
        setSaved(false)
        void commissionPaymentsApi
          .saveBank(currency, draft, bank?.version ?? '')
          .then((value) => {
            setBank(value)
            setSaved(true)
          })
          .catch((reason) => setError(bankSettingsError(reason, vi)))
          .finally(() => setBusy(false))
      }}
    >
      <header className="commission-bank-details-heading">
        <div>
          <h2 id="commission-bank-details-title">
            {vi ? 'Thông tin tài khoản nhận phí' : 'Commission receiving account'}
          </h2>
          {currency === 'VND' && (
            <p id="commission-linked-account-hint">
              {linkedAccount
                ? `${linkedAccount.bankName} · ${linkedAccount.maskedAccount}`
                : vi
                  ? 'Kết nối ngân hàng ở phần trên và đặt tài khoản đang hoạt động làm mặc định để sử dụng.'
                  : 'Connect a bank account above and set an active account as default to use this option.'}
            </p>
          )}
        </div>
        {currency === 'VND' && (
          <button
            type="button"
            className="commission-bank-use-linked"
            disabled={loading || busy || !linkedAccount}
            aria-describedby="commission-linked-account-hint"
            onClick={useLinkedBank}
          >
            {vi ? 'Dùng tài khoản mặc định' : 'Use the default linked account'}
          </button>
        )}
      </header>
      <div className="commission-bank-form-body">
        {loading && <p role="status">{vi ? 'Đang tải tài khoản…' : 'Loading account…'}</p>}
        {error && (
          <ToastNotice variant="error" onDismiss={() => setError('')}>
            {error}
            {canReload && (
              <button
                type="button"
                onClick={() => {
                  setError('')
                  setLoading(true)
                  setRetry((value) => value + 1)
                }}
              >
                {vi ? 'Tải lại' : 'Reload'}
              </button>
            )}
          </ToastNotice>
        )}
        <label data-field-size="short">
          <span>{vi ? 'Tiền tệ' : 'Currency'}</span>
          <select
            disabled={loading || busy}
            value={currency}
            onChange={(event) => onCurrencyChange(event.target.value)}
          >
            {['VND', 'USD', 'EUR'].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <fieldset disabled={loading || busy} className="sales-fieldset">
          {(['bankName', 'accountNumber', 'accountHolder'] as const).map((key) => (
            <label data-field-size={key === 'accountNumber' ? 'code' : 'text'} key={key}>
              <span>
                {key === 'bankName'
                  ? vi
                    ? 'Ngân hàng'
                    : 'Bank'
                  : key === 'accountNumber'
                    ? vi
                      ? 'Số tài khoản'
                      : 'Account number'
                    : vi
                      ? 'Chủ tài khoản'
                      : 'Account holder'}
              </span>
              <input
                required
                maxLength={key === 'accountNumber' ? 50 : 200}
                value={draft[key]}
                onChange={(event) => {
                  setDraft((value) => ({ ...value, [key]: event.target.value }))
                  setSaved(false)
                }}
              />
            </label>
          ))}
          <div className="commission-bank-footer">
            <span>
              {vi
                ? 'Thông tin dùng cho yêu cầu thanh toán hoa hồng mới.'
                : 'These details apply to new commission payment requests.'}
            </span>
            <button type="submit" data-tone="primary">
              {busy ? (vi ? 'Đang lưu…' : 'Saving…') : vi ? 'Lưu tài khoản' : 'Save account'}
            </button>
          </div>
        </fieldset>
        {saved && <ToastNotice variant="success">{vi ? 'Đã lưu tài khoản.' : 'Account saved.'}</ToastNotice>}
      </div>
    </form>
  )
}
export default function CommissionBankSettings({ vi }: { vi: boolean }) {
  const [currency, setCurrency] = useState('VND')
  const [linkedAccount, setLinkedAccount] = useState<BankAccount | null>(null)
  const [bankRefresh, setBankRefresh] = useState(0)
  return (
    <section className="commission-bank-settings">
      <div className="commission-card commission-bank-linked-card">
        <ReceivingBankAccounts platform onDefaultAccountChange={setLinkedAccount} refreshKey={bankRefresh} />
      </div>
      <section className="commission-card commission-bank-details" aria-labelledby="commission-bank-details-title">
        <BankForm
          key={currency}
          currency={currency}
          vi={vi}
          onCurrencyChange={setCurrency}
          linkedAccount={linkedAccount}
          onLinkedAccountUnavailable={() => {
            setLinkedAccount(null)
            setBankRefresh((value) => value + 1)
          }}
        />
      </section>
    </section>
  )
}
