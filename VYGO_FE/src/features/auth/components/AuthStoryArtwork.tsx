import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { authAppearanceMessages } from '../../../shared/i18n/authAppearanceMessages'

export default function AuthStoryArtwork() {
  const { locale } = useLocale()
  const copy = authAppearanceMessages[locale]
  return (
    <figure className="auth-artwork">
      <img className="auth-art-photo" src="/images/connection/fruit.jpg" alt={copy.photoAlt} width={640} height={853} />
      <figcaption className="auth-art-caption">{copy.photoCaption}</figcaption>
    </figure>
  )
}
