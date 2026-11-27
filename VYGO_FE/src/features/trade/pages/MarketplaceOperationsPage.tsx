import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import '../../../shared/styles/page-titles.css'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { request } from '../../../shared/api/client'
import { salesError } from '../model/salesLabels'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import CodeLookup from '../../../shared/components/forms/CodeLookup'
import FeeStatementsPanel from '../components/FeeStatementsPanel'
import CommissionBankSettings from '../components/CommissionBankSettings'
import CommissionLedgerPanel from '../components/CommissionLedgerPanel'
import CommissionCollectionPanel from '../components/CommissionCollectionPanel'
import CustomerDebtsPanel from '../components/CustomerDebtsPanel'
import '../styles/sales.css'
import '../../../shared/styles/list-pages.css'
import '../styles/sales-navigation.css'
import '../styles/marketplace-operations.css'

type Policy = { id: string; rate: number; terms: string; acceptedAt: string | null }
export default function MarketplaceOperationsPage() {
  const { user } = useAuth()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const admin = !!user?.roles.includes('Admin')
  const [sellers, setSellers] = useState<{ id: string; name: string }[]>([])
  const [seller, setSeller] = useState(admin ? '' : (user?.id ?? ''))
  const [lookup, setLookup] = useState('')
  const [query, setQuery] = useState('')
  const [selectedSeller, setSelectedSeller] = useState<{ id: string; name: string } | null>(null)
  const sellerChoices =
    selectedSeller && !sellers.some((item) => item.id === selectedSeller.id) ? [selectedSeller, ...sellers] : sellers
  const [policies, setPolicies] = useState<Policy[]>([])
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [rate, setRate] = useState('')
  const [terms, setTerms] = useState('')
  const [searchParams] = useSearchParams()
  const [tab, setTab] = useState<'payments' | 'policies' | 'statements' | 'bank' | 'debts'>(() =>
    admin && searchParams.get('tab') === 'debts'
      ? 'debts'
      : admin && searchParams.get('tab') === 'bank'
        ? 'bank'
        : 'payments',
  )
  useEffect(() => {
    if (!admin) return
    const c = new AbortController()
    const timer = window.setTimeout(() => {
      void request<{ id: string; name: string }[]>(
        `/api/v1/marketplace/operations/sellers?${new URLSearchParams({ search: query })}`,
        { signal: c.signal },
      )
        .then(setSellers)
        .catch((e) => {
          if (!c.signal.aborted) setError(salesError(e, vi))
        })
    }, 250)
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [admin, retry, query, vi])
  useEffect(() => {
    if (!seller) return
    const c = new AbortController()
    const path = admin
      ? `/api/v1/admin/marketplace/sellers/${seller}/commission-policies`
      : '/api/v1/marketplace/commission-policies'
    void request<Policy[]>(path, { signal: c.signal })
      .then(setPolicies)
      .catch((e) => {
        if (!c.signal.aborted) setError(salesError(e, vi))
      })
    return () => c.abort()
  }, [seller, admin, retry, vi])
  async function post(path: string, body: object = {}, method: 'POST' | 'PUT' = 'POST') {
    setBusy(true)
    setError('')
    try {
      await request(path, { method, body })
      setRetry((x) => x + 1)
    } catch (e) {
      setError(salesError(e, vi))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="sales-page list-page trade-heading-page commission-workspace">
      <header className="sales-heading">
        <div>
          <h1 className="workspace-page-title">
            <OverviewIcon name="document" size={22} />
            {vi ? 'Chính sách & đối soát hoa hồng' : 'Commission policies & statements'}
          </h1>
        </div>
      </header>
      <nav
        className="sales-menu sales-navigation commission-menu"
        aria-label={vi ? 'Quản lý hoa hồng' : 'Commission management'}
      >
        <div className="sales-navigation-primary">
          <button type="button" aria-pressed={tab === 'payments'} onClick={() => setTab('payments')}>
            {vi ? 'Thanh toán hoa hồng' : 'Commission payments'}
          </button>
          <button type="button" aria-pressed={tab === 'policies'} onClick={() => setTab('policies')}>
            {vi ? 'Chính sách phí' : 'Commission policies'}
          </button>
          <button type="button" aria-pressed={tab === 'statements'} onClick={() => setTab('statements')}>
            {vi ? 'Đối soát theo kỳ' : 'Statements'}
          </button>
          {admin && (
            <button type="button" aria-pressed={tab === 'debts'} onClick={() => setTab('debts')}>
              {vi ? 'Công nợ khách hàng' : 'Customer debts'}
            </button>
          )}
          {admin && (
            <button type="button" aria-pressed={tab === 'bank'} onClick={() => setTab('bank')}>
              {vi ? 'Tài khoản nhận phí' : 'Receiving account'}
            </button>
          )}
        </div>
      </nav>
      {error && <ToastNotice variant="error">{error}</ToastNotice>}
      {admin && tab === 'bank' && <CommissionBankSettings vi={vi} />}
      {admin && tab === 'debts' && <CustomerDebtsPanel vi={vi} />}
      {admin && (tab === 'policies' || tab === 'statements') && (
        <div className="commission-seller-filter">
          <label htmlFor="commission-seller">{vi ? 'Người bán' : 'Seller'}</label>
          <CodeLookup
            id="commission-seller"
            name="seller"
            value={lookup}
            choices={sellerChoices.map((item) => ({ value: item.id, code: item.id, label: item.name }))}
            onChange={(value) => {
              setLookup(value)
              const selected = sellerChoices.find((item) => item.id === value)
              setSeller(selected?.id ?? '')
              if (selected) setSelectedSeller(selected)
            }}
            onSearchChange={setQuery}
            labelOnly
            floatingPopup
            required={false}
            maxLength={200}
            label={vi ? 'Người bán' : 'Seller'}
            placeholder={vi ? 'Tìm và chọn người bán' : 'Search and select seller'}
            lookupLabel={vi ? 'Tìm người bán' : 'Search sellers'}
            emptyLabel=""
            noResults={vi ? 'Không tìm thấy người bán.' : 'No sellers found.'}
          />
        </div>
      )}
      {tab === 'payments' && (
        <CommissionLedgerPanel
          admin={admin}
          vi={vi}
          refreshKey={retry}
          onChanged={() => setRetry((value) => value + 1)}
        />
      )}
      {(tab === 'policies' || tab === 'statements') && !seller && (
        <p className="commission-select-hint">
          {vi ? 'Chọn người bán để xem thông tin.' : 'Select a seller to view details.'}
        </p>
      )}
      {seller && tab === 'policies' && (
        <section className="sales-tab-content commission-panel commission-card commission-policy-card">
          {policies.map((p) => (
            <div className="sales-case commission-policy" key={p.id}>
              <div className="commission-policy-heading">
                <strong className="commission-rate">{p.rate}%</strong>
                <span className={`commission-badge${p.acceptedAt ? ' is-accepted' : ''}`}>
                  {p.acceptedAt ? (vi ? 'Đã chấp nhận' : 'Accepted') : vi ? 'Chờ chấp nhận' : 'Awaiting acceptance'}
                </span>
              </div>
              <p>{p.terms}</p>
              {!admin && !p.acceptedAt && (
                <button
                  data-tone="primary"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(vi ? `Chấp nhận chính sách hoa hồng ${p.rate}%?` : `Accept ${p.rate}% commission?`)
                    )
                      void post(`/api/v1/marketplace/commission-policies/${p.id}/accept`)
                  }}
                >
                  {vi ? 'Chấp nhận chính sách' : 'Accept policy'}
                </button>
              )}
            </div>
          ))}
          {admin && (
            <>
              <label data-field-size="short">
                <span>{vi ? 'Tỷ lệ hoa hồng (%)' : 'Commission rate (%)'}</span>
                <input
                  aria-label={vi ? 'Tỷ lệ hoa hồng' : 'Commission rate'}
                  type="number"
                  min="0"
                  max="100"
                  step="0.000001"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                />
              </label>
              <label data-field-size="text">
                <span>{vi ? 'Điều khoản / Lý do miễn phí nếu 0%' : 'Terms / Reason for a 0% exemption'}</span>
                <textarea maxLength={3000} value={terms} onChange={(e) => setTerms(e.target.value)} />
              </label>
              <button
                data-tone="primary"
                disabled={busy || rate === '' || terms.trim().length < 3}
                onClick={() =>
                  void post('/api/v1/admin/marketplace/commission-policies', {
                    sellerId: seller,
                    rate: Number(rate),
                    terms,
                  })
                }
              >
                {vi ? 'Đề xuất chính sách' : 'Propose policy'}
              </button>
            </>
          )}
        </section>
      )}
      {admin && seller && (
        <CommissionCollectionPanel
          key={`collection-${seller}`}
          sellerId={seller}
          admin={admin}
          vi={vi}
          refreshKey={retry}
        />
      )}
      {seller && tab === 'statements' && (
        <FeeStatementsPanel key={`statements-${seller}`} seller={seller} admin={admin} vi={vi} refreshKey={retry} />
      )}
    </section>
  )
}
