import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { commissionPaymentsApi } from '../api/commissionPaymentsApi'
import type { CommissionBank } from '../api/commissionPaymentsApi'
import { salesError } from '../api/salesApi'
import '../styles/commission-payments.css'

function BankForm({ currency, vi }: { currency: string; vi: boolean }) {
  const [bank, setBank] = useState<CommissionBank | null>(null)
  const [draft, setDraft] = useState({ bankName: '', accountNumber: '', accountHolder: '' })
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false)
  const [error, setError] = useState(''); const [saved, setSaved] = useState(false); const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void commissionPaymentsApi.bank(currency, controller.signal).then(value => {
      if (!controller.signal.aborted) { setBank(value); setDraft({ bankName: value?.bankName ?? '', accountNumber: value?.accountNumber ?? '', accountHolder: value?.accountHolder ?? '' }); setError('') }
    }).catch(reason => { if (!controller.signal.aborted) setError(salesError(reason, vi)) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [currency, vi, retry])
  return <form className="commission-bank-form" onSubmit={event => {
    event.preventDefault(); if (busy || loading) return; setBusy(true); setError(''); setSaved(false)
    void commissionPaymentsApi.saveBank(currency, draft, bank?.version ?? '').then(value => { setBank(value); setSaved(true) }).catch(reason => setError(salesError(reason, vi))).finally(() => setBusy(false))
  }}>
    {loading && <p role="status">{vi ? 'Đang tải tài khoản…' : 'Loading account…'}</p>}
    {error && <ToastNotice variant="error">{error} <button type="button" onClick={() => setRetry(value => value + 1)}>{vi ? 'Tải lại' : 'Reload'}</button></ToastNotice>}
    <fieldset disabled={loading || busy} className="sales-fieldset">
      {(['bankName', 'accountNumber', 'accountHolder'] as const).map(key => <label data-field-size={key === 'accountNumber' ? 'code' : 'text'} key={key}>
        <span>{key === 'bankName' ? (vi ? 'Ngân hàng' : 'Bank') : key === 'accountNumber' ? (vi ? 'Số tài khoản' : 'Account number') : (vi ? 'Chủ tài khoản' : 'Account holder')}</span>
        <input required maxLength={key === 'accountNumber' ? 50 : 200} value={draft[key]} onChange={event => { setDraft(value => ({ ...value, [key]: event.target.value })); setSaved(false) }} />
      </label>)}
      <button type="submit" data-tone="primary">{busy ? (vi ? 'Đang lưu…' : 'Saving…') : (vi ? 'Lưu' : 'Save')}</button>
    </fieldset>
    {saved && <ToastNotice variant="success">{vi ? 'Đã lưu tài khoản.' : 'Account saved.'}</ToastNotice>}
  </form>
}
export default function CommissionBankSettings({ vi }: { vi: boolean }) {
  const [currency, setCurrency] = useState('VND')
  return <section className="sales-tab-content commission-card commission-bank-settings">
    <label data-field-size="short"><span>{vi ? 'Tiền tệ' : 'Currency'}</span><select value={currency} onChange={event => setCurrency(event.target.value)}>{['VND', 'USD', 'EUR'].map(value => <option key={value}>{value}</option>)}</select></label>
    <BankForm key={currency} currency={currency} vi={vi} />
  </section>
}
