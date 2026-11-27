import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { authAppearanceMessages } from '../../../shared/i18n/authAppearanceMessages'

export default function AuthBrandStory() {
  const { locale } = useLocale()
  const copy = authAppearanceMessages[locale].brandStory
  return (
    <aside className="auth-story auth-brand-story" aria-labelledby="auth-story-title">
      <div className="auth-brand-intro">
        <p className="auth-eyebrow">{copy.eyebrow}</p>
        <h2 className="auth-brand-title" id="auth-story-title">
          {copy.lead}
          <em>{copy.accent}</em>
        </h2>
      </div>
      <figure className="auth-artwork auth-brand-artwork">
        <img
          className="auth-art-photo"
          src="/images/auth/vietnam-botanical-editorial.webp"
          alt={copy.photoAlt}
          width={1536}
          height={1024}
          fetchPriority="high"
        />
        <figcaption className="auth-brand-art-note">
          <span>{copy.noteLead}</span>
          <span>{copy.noteAccent}</span>
        </figcaption>
      </figure>
    </aside>
  )
}
