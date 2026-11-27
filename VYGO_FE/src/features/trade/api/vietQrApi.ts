// Public VietQR bank directory, used to build transfer QR codes for VND commission payments.

type VietQrBank = { bin: string; code: string; shortName: string; name: string }

const normalizeBank = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase()

/**
 * Looks up the 6-digit BIN for a bank name, code or short name.
 * Resolves to '' when the name is ambiguous or unknown; rejects when the directory is unavailable.
 */
export async function findVietQrBankBin(bankName: string, signal: AbortSignal): Promise<string> {
  const response = await fetch('https://api.vietqr.io/v2/banks', {
    signal,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
  if (!response.ok) throw new Error('Bank lookup failed')
  const result = (await response.json()) as { code: string; data: VietQrBank[] }
  if (result.code !== '00' || !Array.isArray(result.data)) throw new Error('Invalid bank list')
  const matches = result.data.filter((item) =>
    [item.bin, item.code, item.shortName, item.name].some((value) => normalizeBank(value) === normalizeBank(bankName)),
  )
  return matches.length === 1 && /^\d{6}$/.test(matches[0].bin) ? matches[0].bin : ''
}
