import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import CodeLookup from '../../../shared/components/forms/CodeLookup'
import type { Locale } from '../../../shared/i18n/messages'
import { certificates } from '../model/buyerOnboarding'
import type { BuyerProfile } from '../model/buyerOnboarding'
import type { OnboardingCopy } from '../model/buyerOnboardingForm'
import type { BuyerFieldKit } from './buyerFieldKit'

type Props = {
  fields: BuyerFieldKit
  profile: BuyerProfile
  errors: Record<string, string>
  copy: OnboardingCopy
  locale: Locale
  update: <Key extends keyof BuyerProfile>(key: Key, value: BuyerProfile[Key]) => void
}

/** Step 3: minimum verification level, certificates and other supplier criteria. */
export default function BuyerCriteriaStep({ fields, profile, errors, copy, locale, update }: Props) {
  const { label, fieldError, textarea } = fields
  const selectedLevel = copy.levels[Number(profile.verificationLevel) - 1]
  return (
    <div className="buyer-criteria">
      <div className="buyer-field buyer-level-field">
        {label('verificationLevel')}
        <CodeLookup
          id="buyer-verificationLevel"
          name="verificationLevel"
          value={profile.verificationLevel}
          onChange={(value) => update('verificationLevel', value)}
          invalid={Boolean(errors.verificationLevel)}
          describedBy={errors.verificationLevel ? 'buyer-verificationLevel-error' : undefined}
          showLabelInInput
          description={
            profile.verificationLevel === '0'
              ? locale === 'vi'
                ? 'Xem tất cả nhà cung cấp, bao gồm hồ sơ tự khai L0.'
                : 'View all suppliers, including self-declared L0 profiles.'
              : (selectedLevel?.[1] ?? copy.levelHint)
          }
          choices={[
            { value: '0', code: '0', label: locale === 'vi' ? 'Không yêu cầu' : 'No minimum level' },
            ...copy.levelNames.map((name, index) => ({
              value: String(index + 1),
              code: `L${index + 1}`,
              label: name,
            })),
          ]}
          label={copy.verificationLevel}
          placeholder={copy.levelCode}
          emptyLabel={copy.levelPlaceholder}
          lookupLabel={copy.levelLookup}
          noResults={copy.levelNoResults}
        />
        {fieldError('verificationLevel')}
      </div>
      <div className="buyer-extra-criteria">
        <label>
          <input
            type="checkbox"
            name="requireVerifiedL3Scope"
            checked={profile.requireVerifiedL3Scope}
            onChange={(event) => update('requireVerifiedL3Scope', event.target.checked)}
          />
          <span>{copy.requireVerifiedL3Scope}</span>
        </label>
      </div>
      <p className="buyer-info">
        {locale === 'vi'
          ? 'Mặc định ưu tiên phạm vi L3 phù hợp và vẫn gợi ý nhà cung cấp tại thị trường khác. Bật lựa chọn trên để chỉ nhận phạm vi L3 khớp nhu cầu.'
          : 'Matching L3 scopes rank first; suppliers verified in other markets can still appear. Enable this option to require matching L3 coverage.'}
      </p>
      <fieldset className="buyer-option-group">
        <legend>{copy.certificates}</legend>
        <div className="buyer-certificates">
          {certificates.map((certificate) => (
            <label key={certificate} className={profile.certificates.includes(certificate) ? 'is-selected' : ''}>
              <input
                type="checkbox"
                name="certificates"
                value={certificate}
                checked={profile.certificates.includes(certificate)}
                onChange={() =>
                  update(
                    'certificates',
                    profile.certificates.includes(certificate)
                      ? profile.certificates.filter((value) => value !== certificate)
                      : [...profile.certificates, certificate],
                  )
                }
              />
              <span>{certificate}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="buyer-extra-criteria">
        {(['factoryAudit', 'traceability'] as const).map((key) => (
          <label key={key}>
            <input
              type="checkbox"
              name={key}
              checked={profile[key]}
              onChange={(event) => update(key, event.target.checked)}
            />
            <span>{copy[key]}</span>
          </label>
        ))}
      </div>
      {textarea('otherCriteria')}
      <p className="buyer-info">
        <OverviewIcon name="shield" size={20} />
        <span>{copy.criteriaNotice}</span>
      </p>
    </div>
  )
}
