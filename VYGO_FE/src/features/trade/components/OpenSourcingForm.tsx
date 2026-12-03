import { useId, useState } from 'react'
import { useAuth } from '../../auth/providers/AuthProvider'
import { buyerCategories, readBuyerOnboarding } from '../../onboarding/model/buyerOnboarding'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { onboardingMessages } from '../../../shared/i18n/onboardingMessages'
import { sourcingApi, sourcingError } from '../api/sourcingApi'
import { salesUnits, unitLabel } from '../model/salesDraft'
import { useCommandKey } from '../hooks/useCommandKey'
import RfqField from './RfqField'
import SalesActionDialog from './SalesActionDialog'

export default function OpenSourcingForm({ onOpened, onCancel }: { onOpened: () => void; onCancel: () => void }) {
  const { user } = useAuth()
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const profile = user ? readBuyerOnboarding(user).profile : undefined
  const preferredCategories = profile ? buyerCategories(profile) : []
  const [date, setDate] = useState('')
  const dateId = useId()
  const [dateInvalid, setDateInvalid] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const keyFor = useCommandKey()

  return (
    <SalesActionDialog
      modal
      className="sourcing-dialog sourcing-create"
      label={vi ? 'Thêm nhu cầu mua hàng' : 'New purchasing request'}
      busy={busy}
      onClose={onCancel}
    >
      <form
        className="sourcing-form"
        onSubmit={async (event) => {
          event.preventDefault()
          if (busy) return
          const dateInput = event.currentTarget.elements.namedItem(dateId)
          if (dateInput instanceof HTMLInputElement && dateInput.value.trim() && !date) {
            setDateInvalid(true)
            setError(vi ? 'Nhập ngày giao theo định dạng dd/mm/yyyy.' : 'Enter the delivery date as dd/mm/yyyy.')
            dateInput.focus()
            return
          }
          const fields = new FormData(event.currentTarget)
          const value = (name: string) => String(fields.get(name) ?? '').trim()
          const input = {
            productName: value('productName'),
            categoryCode: value('category'),
            quantity: Number(value('quantity')),
            unit: value('unit'),
            market: value('market') === 'International' ? ('International' as const) : ('Domestic' as const),
            destination: value('destination'),
            neededOn: date || null,
            details: value('details'),
          }
          setError('')
          setBusy(true)
          try {
            await sourcingApi.open({ ...input, requestKey: keyFor(input) })
            onOpened()
          } catch (failure) {
            setError(sourcingError(failure, vi))
          } finally {
            setBusy(false)
          }
        }}
      >
        <div className="sourcing-form-fields">
          <fieldset className="sourcing-form-group">
            <legend>{vi ? 'Hàng hóa' : 'Product details'}</legend>
            <RfqField title={vi ? 'Mặt hàng cần mua' : 'Product needed'} size="text" required>
              <input name="productName" minLength={3} maxLength={200} required />
            </RfqField>
            <RfqField title={vi ? 'Ngành hàng' : 'Category'} required>
              <select
                name="category"
                defaultValue={preferredCategories.length === 1 ? preferredCategories[0] : ''}
                required
              >
                {onboardingMessages[locale].choices.category.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </RfqField>
            <div className="sourcing-quantity-row">
              <RfqField title={vi ? 'Số lượng' : 'Quantity'} size="short" required>
                <input
                  name="quantity"
                  type="number"
                  min="0.001"
                  max="1000000000"
                  step="0.001"
                  defaultValue={profile?.quantity || undefined}
                  required
                />
              </RfqField>
              <RfqField title={vi ? 'Đơn vị' : 'Unit'}>
                <select name="unit" defaultValue={salesUnits.includes(profile?.unit ?? '') ? profile?.unit : 'kg'}>
                  {salesUnits.map((unit) => (
                    <option key={unit} value={unit}>
                      {unitLabel(unit, vi)}
                    </option>
                  ))}
                </select>
              </RfqField>
            </div>
          </fieldset>
          <fieldset className="sourcing-form-group">
            <legend>{vi ? 'Giao hàng' : 'Delivery'}</legend>
            <RfqField title={vi ? 'Thị trường' : 'Market'}>
              <select
                name="market"
                defaultValue={profile?.country && profile.country !== 'VN' ? 'International' : 'Domestic'}
              >
                <option value="Domestic">{vi ? 'Trong nước' : 'Domestic'}</option>
                <option value="International">{vi ? 'Quốc tế' : 'International'}</option>
              </select>
            </RfqField>
            <RfqField title={vi ? 'Khu vực giao hàng' : 'Delivery region'} size="text" required>
              <input name="destination" maxLength={500} required />
            </RfqField>
            <div data-field-size="short">
              <label htmlFor={dateId}>
                {vi ? 'Ngày cần hàng' : 'Delivery date'}{' '}
                <span className="sourcing-field-optional">{vi ? '(tùy chọn)' : '(optional)'}</span>
              </label>
              <LocalizedDateInput
                id={dateId}
                dayFirst
                value={date}
                invalid={dateInvalid}
                describedBy={dateInvalid && error ? `${dateId}-error` : undefined}
                onChange={(value) => {
                  setDate(value)
                  if (dateInvalid) setError('')
                  setDateInvalid(false)
                }}
              />
            </div>
          </fieldset>
        </div>
        <RfqField title={vi ? 'Quy cách và yêu cầu' : 'Specifications and requirements'} size="text" required>
          <textarea name="details" rows={3} minLength={10} maxLength={1000} required />
        </RfqField>
        <footer className="sales-action-footer sourcing-form-actions">
          {error && (
            <p id={`${dateId}-error`} role="alert">
              {error}
            </p>
          )}
          <button data-tone="primary" type="submit" disabled={busy}>
            {busy ? (vi ? 'Đang mở…' : 'Opening…') : vi ? 'Mở nhận đề xuất' : 'Open for proposals'}
          </button>
          <button type="button" onClick={onCancel} disabled={busy}>
            {vi ? 'Hủy' : 'Cancel'}
          </button>
        </footer>
      </form>
    </SalesActionDialog>
  )
}
