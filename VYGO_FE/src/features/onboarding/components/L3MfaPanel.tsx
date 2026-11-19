import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { ApiError } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { l3Api, l3Error } from '../api/l3Api'
import type { L3MfaStatus } from '../api/l3Api'

export default function L3MfaPanel({ onStatus }: { onStatus: (status: L3MfaStatus) => void }) {
  const { locale } = useLocale(); const vi = locale === 'vi'
  const [status, setStatus] = useState<L3MfaStatus | null>(null)
  const [password, setPassword] = useState(''); const [code, setCode] = useState(''); const [recovery, setRecovery] = useState(false)
  const [key, setKey] = useState(''); const [codes, setCodes] = useState<string[]>([])
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    void l3Api.mfa().then(value => { if (active) { setStatus(value); onStatus(value) } })
      .catch(e => { if (active) setError(l3Error(e instanceof ApiError ? e.code : '', vi)) })
    return () => { active = false }
  }, [onStatus, attempt, vi])
  async function submit(action: string) {
    setBusy(true); setError(''); setCodes([])
    try {
      if (action === 'setup') setKey((await l3Api.setup(password)).key)
      else if (action === 'rotate') { setKey((await l3Api.rotate(password, code, recovery)).key); setRecovery(false); setCode('') }
      else { setCodes(await l3Api.verify(action, password, code, recovery)); setKey(''); setCode('') }
      setAttempt(v => v + 1)
    } catch (e) { setError(l3Error(e instanceof ApiError ? e.code : '', vi)) }
    finally { setBusy(false); setPassword('') }
  }
  return <section className="l3-mfa" aria-labelledby="l3-security-title">
    <h3 id="l3-security-title">{vi ? 'Bảo mật thẩm định L3' : 'L3 review security'}</h3>
    <p>{vi ? 'Quyền thẩm định và phê duyệt được cấp riêng. Mỗi thao tác đặc quyền yêu cầu xác thực gần đây trong phiên hiện tại (10 phút).' : 'Review and approval permissions are assigned separately. Privileged actions require recent verification in this session (10 minutes).'}</p>
    {status && <p role="status">{vi ? `Thẩm định: ${status.reviewer ? 'Có' : 'Chưa cấp'} · Phê duyệt: ${status.approver ? 'Có' : 'Chưa cấp'} · Xác thực: ${status.recent ? 'Đã xác thực gần đây' : 'Cần xác thực'}` : `Reviewer: ${status.reviewer ? 'Yes' : 'Not assigned'} · Approver: ${status.approver ? 'Yes' : 'Not assigned'} · Verification: ${status.recent ? 'Recent' : 'Required'}`}</p>}
    {(!status || status.reviewer || status.approver) && <form onSubmit={e => { e.preventDefault(); void submit(status?.enabled ? 'verify' : key ? 'enable' : 'setup') }}>
      <label data-field-size="standard">{vi ? 'Mật khẩu hiện tại' : 'Current password'}<input type="password" autoComplete="current-password" maxLength={128} value={password} onChange={e => setPassword(e.target.value)} required disabled={busy} /></label>
      {key && <div role="status"><p>{vi ? 'Thêm khóa này vào ứng dụng Authenticator, rồi nhập mã 6 số để hoàn tất. Không chia sẻ khóa.' : 'Add this key to your authenticator app, then enter its 6-digit code. Do not share the key.'}</p><code className="l3-secret">{key}</code></div>}
      {(status?.enabled || key) && <><label data-field-size="code">{recovery ? (vi ? 'Mã khôi phục' : 'Recovery code') : (vi ? 'Mã Authenticator' : 'Authenticator code')}<input autoComplete="one-time-code" maxLength={100} value={code} onChange={e => setCode(e.target.value)} required disabled={busy} /></label>
        {status?.enabled && <label className="l3-check"><input type="checkbox" checked={recovery} onChange={e => { setRecovery(e.target.checked); setCode('') }} disabled={busy} />{vi ? 'Dùng mã khôi phục một lần' : 'Use a one-time recovery code'}</label>}</>}
      <div className="l3-actions"><button type="submit" disabled={busy || !status}>{busy ? (vi ? 'Đang xử lý…' : 'Working…') : status?.enabled ? (vi ? 'Xác thực phiên này' : 'Verify this session') : key ? (vi ? 'Bật xác thực bảo mật' : 'Enable security verification') : (vi ? 'Thiết lập Authenticator' : 'Set up authenticator')}</button>
        {status?.enabled && <button type="button" disabled={busy || !password || !code} onClick={() => { void submit('recovery-codes') }}>{vi ? 'Tạo lại mã khôi phục' : 'Regenerate recovery codes'}</button>}</div>
      {status?.enabled && <p><button type="button" disabled={busy || !password || !code} onClick={() => { if (window.confirm(vi ? 'Đổi khóa Authenticator sẽ đăng xuất các phiên khác. Bạn cần hoàn tất thiết lập khóa mới để tiếp tục thẩm định.' : 'Changing the authenticator key signs out other sessions. You must finish setting up the new key before reviewing applications.')) void submit('rotate') }}>{vi ? 'Đổi / khôi phục ứng dụng Authenticator' : 'Change / recover authenticator app'}</button></p>}
    </form>}
    {codes.length > 0 && <div role="status"><p>{vi ? 'Lưu các mã này ở nơi an toàn. Mỗi mã dùng một lần; các mã khôi phục cũ đã hết hiệu lực.' : 'Store these codes securely. Each works once; previous recovery codes are now invalid.'}</p><pre className="l3-secret">{codes.join('\n')}</pre><button onClick={() => setCodes([])}>{vi ? 'Đã lưu, ẩn mã' : 'Saved, hide codes'}</button></div>}
    {error && <ToastNotice variant="error">{error} <button type="button" disabled={busy} onClick={() => { setError(''); setAttempt(v => v + 1) }}>{vi ? 'Tải lại trạng thái' : 'Refresh status'}</button></ToastNotice>}
  </section>
}
