import { useCallback, useEffect, useRef, useState } from 'react'
import { bankingApi, bankingError, validateBankLink } from '../api/bankingApi'
import type { BankAccount } from '../api/bankingApi'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import BankLinkDialog from './BankLinkDialog'
import '../styles/account-banking.css'

function BankIcon() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m3 9 9-6 9 6H3ZM5 10v8M10 10v8M14 10v8M19 10v8M3 21h18M3 18h18" />
    </svg>
  )
}

function AccountActions({
  account,
  busy,
  vi,
  onDefault,
  onUnlink,
}: {
  account: BankAccount
  busy: boolean
  vi: boolean
  onDefault: () => void
  onUnlink: () => void
}) {
  const menu = useRef<HTMLDetailsElement>(null)
  const act = (action: () => void) => {
    if (menu.current) menu.current.open = false
    action()
  }

  return (
    <details
      ref={menu}
      className="banking-account-menu"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
      }}
    >
      <summary
        aria-label={vi ? `Thao tác với ${account.bankName}` : `Actions for ${account.bankName}`}
        aria-disabled={busy}
        onClick={(event) => {
          if (busy) event.preventDefault()
        }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </summary>
      <div className="bank-account-actions">
        {!account.isDefault && (
          <button type="button" disabled={busy} onClick={() => act(onDefault)}>
            <OverviewIcon name="check" size={16} />
            {vi ? 'Đặt mặc định' : 'Set default'}
          </button>
        )}
        <button type="button" className="banking-unlink" disabled={busy} onClick={() => act(onUnlink)}>
          <OverviewIcon name="close" size={16} />
          {vi ? 'Hủy liên kết' : 'Unlink'}
        </button>
      </div>
    </details>
  )
}

export default function ReceivingBankAccounts({
  platform = false,
  onDefaultAccountChange,
  refreshKey = 0,
}: {
  platform?: boolean
  onDefaultAccountChange?: (account: BankAccount | null) => void
  refreshKey?: number
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const [accounts, setAccounts] = useState<BankAccount[]>([])
  const [enabled, setEnabled] = useState(false)
  const [managed, setManaged] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [pendingAction, setPendingAction] = useState<'link' | 'unlink' | 'default' | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [hostedLinkUrl, setHostedLinkUrl] = useState<string | null>(null)
  const busy = pendingAction !== null
  const refresh = useCallback(
    async (sync = false, signal?: AbortSignal) => {
      try {
        const result = await bankingApi.accounts(signal, platform)
        if (signal?.aborted) return
        setEnabled(result.enabled)
        setManaged(result.managed === true)
        setAccounts(result.accounts)
        let verifiedAccounts = result.accounts
        if (sync && result.enabled) {
          const synced = await bankingApi.sync(platform)
          if (signal?.aborted) return
          setAccounts(synced)
          verifiedAccounts = synced
        }
        onDefaultAccountChange?.(
          result.enabled
            ? (verifiedAccounts.find((account) => account.isDefault && account.status === 'Active') ?? null)
            : null,
        )
        setError('')
      } catch (e) {
        if (!signal?.aborted) {
          setError(bankingError(e, vi))
          onDefaultAccountChange?.(null)
        }
      } finally {
        if (!signal?.aborted) setLoading(false)
      }
    },
    [vi, platform, onDefaultAccountChange],
  )
  useEffect(() => {
    const c = new AbortController()
    // Returning from Hosted Link triggers server verification; the redirect itself proves nothing.
    // oxlint-disable-next-line react/set-state-in-effect -- Synchronize external bank state after the provider redirect.
    void refresh(true, c.signal)
    const onFocus = () => {
      if (!document.hidden) void refresh(true, c.signal)
    }
    const timer = window.setInterval(onFocus, 15000)
    window.addEventListener('focus', onFocus)
    return () => {
      c.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [refresh, refreshKey])
  const link = async (unlink?: string) => {
    setPendingAction(unlink ? 'unlink' : 'link')
    setError('')
    if (unlink) onDefaultAccountChange?.(null)
    try {
      const result = await bankingApi.link(unlink, platform)
      setHostedLinkUrl(validateBankLink(result.hostedLinkUrl))
    } catch (e) {
      setError(bankingError(e, vi))
      setPendingAction(null)
    }
  }
  const setDefault = (account: BankAccount) => {
    setPendingAction('default')
    onDefaultAccountChange?.(null)
    void bankingApi
      .setDefault(account.id, platform)
      .then((updated) => {
        setAccounts(updated)
        onDefaultAccountChange?.(updated.find((item) => item.isDefault && item.status === 'Active') ?? null)
      })
      .catch((e) => setError(bankingError(e, vi)))
      .finally(() => setPendingAction(null))
  }
  const unlink = (account: BankAccount) => {
    if (
      window.confirm(
        vi
          ? 'Ngừng tạo yêu cầu thanh toán mới vào tài khoản này và mở giao diện hủy liên kết? Các yêu cầu cũ vẫn được lưu để đối soát.'
          : 'Stop new payment requests for this account and open the unlink flow? Existing requests are retained for reconciliation.',
      )
    )
      void link(account.id)
  }
  const linkLabel =
    pendingAction === 'link' ? (vi ? 'Đang mở…' : 'Opening…') : vi ? 'Kết nối ngân hàng' : 'Connect bank account'
  const reload = () => {
    setRefreshing(true)
    void refresh(true).finally(() => setRefreshing(false))
  }

  return (
    <section
      id="banking"
      className="account-banking"
      aria-labelledby="account-banking-title"
      aria-busy={loading || busy || refreshing}
      onClick={(event) => {
        if (event.target instanceof Element && !event.target.closest('.banking-account-menu')) {
          event.currentTarget.querySelectorAll<HTMLDetailsElement>('.banking-account-menu[open]').forEach((menu) => {
            menu.open = false
          })
        }
      }}
    >
      {hostedLinkUrl && (
        <BankLinkDialog
          url={hostedLinkUrl}
          vi={vi}
          onClose={(expired) => {
            setHostedLinkUrl(null)
            setPendingAction(null)
            // Provider messages only end the UI flow; account status is verified by the server.
            void refresh(true).then(() => {
              if (expired)
                setError(
                  vi
                    ? 'Phiên liên kết đã hết hạn. Vui lòng kết nối lại.'
                    : 'The bank connection session expired. Please try again.',
                )
            })
          }}
        />
      )}
      <header className="account-banking-heading">
        <div className="account-banking-intro">
          <span className="account-banking-mark">
            <BankIcon />
          </span>
          <div>
            <h2 id="account-banking-title">
              {platform
                ? vi
                  ? 'Ngân hàng nhận hoa hồng VYGO'
                  : 'VYGO commission bank accounts'
                : vi
                  ? 'Ngân hàng nhận tiền'
                  : 'Receiving bank accounts'}
            </h2>
            {!platform && (
              <p>
                {vi
                  ? 'Tài khoản nhận thanh toán cho các đơn hàng của doanh nghiệp.'
                  : 'Bank accounts receiving payments for your business orders.'}
              </p>
            )}
          </div>
        </div>
        <div className="account-banking-tools">
          <button
            type="button"
            className="banking-refresh-button"
            disabled={loading || busy || refreshing}
            onClick={reload}
            aria-label={vi ? 'Làm mới tài khoản ngân hàng' : 'Refresh bank accounts'}
            title={vi ? 'Làm mới' : 'Refresh'}
          >
            <OverviewIcon name="refresh" size={17} />
          </button>
          {!managed && (
            <form
              className="banking-connect-form"
              onSubmit={(event) => {
                event.preventDefault()
                if (!busy && !refreshing && enabled) void link()
              }}
            >
              <button
                type="submit"
                className="banking-link-button"
                disabled={loading || busy || refreshing || !enabled}
              >
                <OverviewIcon name="plus" size={17} />
                {linkLabel}
              </button>
            </form>
          )}
        </div>
      </header>

      {error && (
        <div className="banking-error" role="alert">
          <OverviewIcon name="info" size={18} />
          <span>{error}</span>
          <button type="button" disabled={busy || refreshing} onClick={reload}>
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </div>
      )}
      {loading && (
        <p className="banking-service-status" role="status">
          {vi ? 'Đang tải tài khoản…' : 'Loading accounts…'}
        </p>
      )}
      {!loading && !enabled && (
        <p className="banking-service-status" role="status">
          {error
            ? vi
              ? 'Chưa tải được tài khoản ngân hàng. Vui lòng thử lại.'
              : 'Could not load your bank accounts. Please retry.'
            : vi
              ? 'Dịch vụ kết nối ngân hàng chưa được bật.'
              : 'Bank linking is not enabled yet.'}
        </p>
      )}
      {!loading &&
        enabled &&
        (accounts.length === 0 ? (
          <div className="banking-empty-state">
            <span className="banking-empty-icon">
              <BankIcon />
            </span>
            <div>
              <strong>{vi ? 'Chưa có tài khoản liên kết' : 'No linked accounts yet'}</strong>
              {!platform && (
                <p>
                  {managed
                    ? vi
                      ? 'Tài khoản nhận tiền do quản trị viên cấu hình qua SePay Webhooks.'
                      : 'Your receiving account is configured by the administrator through SePay Webhooks.'
                    : vi
                      ? 'Kết nối ngân hàng để bắt đầu nhận thanh toán từ khách hàng.'
                      : 'Connect a bank account to start receiving customer payments.'}
                </p>
              )}
            </div>
          </div>
        ) : (
          <ul className="bank-account-list">
            {accounts.map((account) => (
              <li key={account.id}>
                <div className="banking-account-details">
                  <span className="banking-account-icon">
                    <BankIcon />
                  </span>
                  <div>
                    <div className="banking-account-name">
                      <strong>{account.bankName}</strong>
                      {account.isDefault && <span className="banking-default">{vi ? 'Mặc định' : 'Default'}</span>}
                    </div>
                    <span className="banking-account-number">{account.maskedAccount}</span>
                  </div>
                </div>
                <div className="banking-account-holder">
                  <span>{vi ? 'Chủ tài khoản' : 'Account holder'}</span>
                  <strong>{account.accountHolder}</strong>
                </div>
                <span className="banking-connection" data-status={account.status}>
                  {account.status !== 'Active' && <OverviewIcon name="info" size={15} />}
                  {account.status === 'Active'
                    ? vi
                      ? 'Đang kết nối'
                      : 'Connected'
                    : account.status === 'Unlinked'
                      ? vi
                        ? 'Đã hủy liên kết'
                        : 'Unlinked'
                      : vi
                        ? 'Cần kiểm tra'
                        : 'Needs attention'}
                </span>
                {account.status === 'Active' && !managed && (
                  <AccountActions
                    account={account}
                    busy={busy}
                    vi={vi}
                    onDefault={() => setDefault(account)}
                    onUnlink={() => unlink(account)}
                  />
                )}
              </li>
            ))}
          </ul>
        ))}
      {!platform && !loading && enabled && (
        <p className="account-banking-note">
          <OverviewIcon name="info" size={16} />
          <span>
            {vi
              ? 'Tài khoản mặc định được dùng cho yêu cầu thanh toán mới. VYGO tự động đối chiếu giao dịch theo mã của đơn hàng.'
              : 'Your default account is used for new payment requests. VYGO automatically matches transfers using the order reference.'}
          </span>
        </p>
      )}
    </section>
  )
}
