import { useEffect, useState } from 'react'
import type { CommissionBank } from '../api/commissionPaymentsApi'

type VietQrBank = { bin: string; code: string; shortName: string; name: string }
const normalizeBank = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase()

function QrImage({ src, vi }: { src: string; vi: boolean }) {
  const [ready, setReady] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    // Wait for the user to finish editing before requesting another image.
    const timer = window.setTimeout(() => setReady(true), 400)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <>
      {!loaded && !failed && <p role="status">{vi ? 'Đang tải mã QR…' : 'Loading QR code…'}</p>}
      {ready && !failed && (
        <img
          src={src}
          alt={vi ? 'Mã QR thanh toán hoa hồng VYGO' : 'VYGO commission payment QR code'}
          width={600}
          height={776}
          hidden={!loaded}
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
      {failed && (
        <p role="status">
          {vi
            ? 'Không tải được mã QR. Bạn có thể chuyển khoản theo thông tin bên cạnh.'
            : 'QR code unavailable. You can transfer using the account details.'}
        </p>
      )}
      {loaded && !failed && (
        <a href={src} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
          {vi ? 'Mở mã QR' : 'Open QR code'}
        </a>
      )}
    </>
  )
}

export default function CommissionTransferQr({
  bank,
  amount,
  outstanding,
  memo,
  vi,
}: {
  bank: CommissionBank
  amount: string
  outstanding: number
  memo: string
  vi: boolean
}) {
  const [lookup, setLookup] = useState<{ name: string; bin: string } | null>(null)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (bank.currency !== 'VND') return
    const controller = new AbortController()
    let cancelled = false
    const timeout = window.setTimeout(() => controller.abort(), 10_000)
    const name = bank.bankName
    void fetch('https://api.vietqr.io/v2/banks', {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Bank lookup failed')
        const result = (await response.json()) as { code: string; data: VietQrBank[] }
        if (result.code !== '00' || !Array.isArray(result.data)) throw new Error('Invalid bank list')
        const matches = result.data.filter((item) =>
          [item.bin, item.code, item.shortName, item.name].some(
            (value) => normalizeBank(value) === normalizeBank(name),
          ),
        )
        if (!cancelled)
          setLookup({ name, bin: matches.length === 1 && /^\d{6}$/.test(matches[0].bin) ? matches[0].bin : '' })
      })
      .catch(() => {
        if (!cancelled) setLookup({ name, bin: '' })
      })
      .finally(() => window.clearTimeout(timeout))
    return () => {
      cancelled = true
      controller.abort()
      window.clearTimeout(timeout)
    }
  }, [bank.bankName, bank.currency, retry])

  if (bank.currency !== 'VND') return null
  const value = Number(amount)
  const validAmount =
    amount.trim() !== '' &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= outstanding &&
    value <= 9_999_999_999_999
  const validAccount = /^[a-z0-9]{1,19}$/i.test(bank.accountNumber)
  const bin = lookup?.name === bank.bankName ? lookup.bin : undefined
  const src =
    bin && validAmount && validAccount
      ? `https://img.vietqr.io/image/${bin}-${bank.accountNumber}-print.svg?${new URLSearchParams({ amount: String(value), addInfo: memo, accountName: bank.accountHolder })}`
      : ''
  return (
    <figure className="commission-transfer-qr">
      <figcaption>{vi ? 'Quét mã QR để chuyển khoản' : 'Scan QR code to transfer'}</figcaption>
      {!validAmount ? (
        <p role="status">{vi ? 'Nhập số tiền hợp lệ để tạo mã QR.' : 'Enter a valid amount to generate a QR code.'}</p>
      ) : bin === undefined ? (
        <p role="status">{vi ? 'Đang tạo mã QR…' : 'Preparing QR code…'}</p>
      ) : !src ? (
        <p role="status">
          {vi
            ? 'Chưa tạo được mã QR cho tài khoản này. Bạn có thể chuyển khoản theo thông tin bên cạnh.'
            : 'QR code unavailable for this account. You can transfer using the account details.'}{' '}
          <button
            type="button"
            onClick={() => {
              setLookup(null)
              setRetry((value) => value + 1)
            }}
          >
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </p>
      ) : (
        <QrImage key={src} src={src} vi={vi} />
      )}
      <p>
        {vi
          ? 'Ứng dụng ngân hàng sẽ điền sẵn số tiền và nội dung chuyển khoản.'
          : 'Your banking app will prefill the transfer amount and memo.'}
      </p>
    </figure>
  )
}
