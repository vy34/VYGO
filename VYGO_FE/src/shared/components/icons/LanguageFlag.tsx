import type { Locale } from '../../i18n/messages'

export default function LanguageFlag({ locale }: { locale: Locale }) {
  return (
    <svg className="language-flag" viewBox="0 0 30 20" aria-hidden="true" focusable="false">
      {locale === 'vi' ? (
        <>
          <path fill="#da251d" d="M0 0h30v20H0z" />
          <path fill="#ffdf00" d="m15 3.7 1.5 4.6h4.9l-3.9 2.9 1.5 4.7-4-2.9-4 2.9 1.5-4.7-3.9-2.9h4.9z" />
        </>
      ) : (
        <>
          <path fill="#012169" d="M0 0h30v20H0z" />
          <path stroke="#fff" strokeWidth="5" d="m0 0 30 20M30 0 0 20" />
          <path fill="#c8102e" d="M0 0h2.7L30 18.2V20h-2.7L0 1.8ZM30 0v1.8L2.7 20H0v-1.8L27.3 0Z" />
          <path stroke="#fff" strokeWidth="7" d="M15 0v20M0 10h30" />
          <path stroke="#c8102e" strokeWidth="4" d="M15 0v20M0 10h30" />
        </>
      )}
    </svg>
  )
}
