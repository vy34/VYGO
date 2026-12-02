import { createContext, useContext, useState } from 'react'
import type { ReactNode } from 'react'
import { messages } from './messages'
import type { Locale } from './messages'
import { authErrors } from './authMessages'
import { usePageLanguageFallback } from './pageLanguage'

type LocaleContextValue = {
  locale: Locale
  setLocale: (locale: Locale) => void
  t: typeof messages.vi
  /** Picks the text for the current language: `tx('Lưu', 'Save')`. */
  tx: (vi: string, en: string) => string
  errorText: (code?: string) => string
}
const LocaleContext = createContext<LocaleContextValue | null>(null)

const STORAGE_KEY = 'vygo.locale'

/** A saved choice wins; on a first visit, any browser language other than Vietnamese starts in English. */
function initialLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'en' || saved === 'vi') return saved
  } catch {
    /* Browser storage is optional. */
  }
  const languages = typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language])
  const first = languages.find(Boolean)?.toLowerCase() ?? 'vi'
  return first.startsWith('vi') ? 'vi' : 'en'
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale)
  const setLocale = (next: Locale) => {
    setLocaleState(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      /* Browser storage is optional. */
    }
  }
  // Also sets <html lang>.
  usePageLanguageFallback(locale)
  return (
    <LocaleContext.Provider
      value={{
        locale,
        setLocale,
        t: messages[locale],
        tx: (vi, en) => (locale === 'en' ? en : vi),
        errorText: (code) => authErrors[locale][code ?? ''] ?? messages[locale].genericError,
      }}
    >
      {children}
    </LocaleContext.Provider>
  )
}

export function useLocale() {
  const context = useContext(LocaleContext)
  if (!context) throw new Error('LocaleProvider is required')
  return context
}
