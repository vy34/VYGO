import { onboardingMessages } from '../../../shared/i18n/onboardingMessages'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import type { SourcingRequest } from '../api/sourcingApi'
import { unitLabel } from '../model/salesDraft'
import { shipmentDateLabel } from '../model/shipmentDeadline'

export default function SourcingRequestFacts({ item }: { item: SourcingRequest }) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const category =
    onboardingMessages[locale].choices.category.find(([code]) => code === item.categoryCode)?.[1] ?? item.categoryCode

  return (
    <>
      <dl className="sourcing-facts">
        <div>
          <dt>{vi ? 'Ngành hàng' : 'Category'}</dt>
          <dd>{category}</dd>
        </div>
        <div>
          <dt>{vi ? 'Số lượng' : 'Quantity'}</dt>
          <dd>
            {new Intl.NumberFormat(locale).format(item.quantity)} {unitLabel(item.unit, vi)}
          </dd>
        </div>
        <div>
          <dt>{vi ? 'Nơi giao' : 'Destination'}</dt>
          <dd>{item.destination}</dd>
        </div>
        {item.neededOn && (
          <div>
            <dt>{vi ? 'Cần hàng vào' : 'Delivery requested'}</dt>
            <dd>
              <time dateTime={item.neededOn}>{shipmentDateLabel(item.neededOn, vi)}</time>
            </dd>
          </div>
        )}
      </dl>
      <p className="sourcing-request-details">{item.details}</p>
    </>
  )
}
