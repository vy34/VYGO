import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { messages } from './messages'
import type { Locale } from './messages'
import { authErrors } from './authMessages'

type LocaleContextValue = {
  locale: Locale
  setLocale: (locale: Locale) => void
  t: typeof messages.vi
  errorText: (code?: string) => string
}
const LocaleContext = createContext<LocaleContextValue | null>(null)

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(() => {
    try {
      return localStorage.getItem('vygo.locale') === 'en' ? 'en' : 'vi'
    } catch {
      return 'vi'
    }
  })
  useEffect(() => {
    document.documentElement.lang = locale
    try {
      localStorage.setItem('vygo.locale', locale)
    } catch {
      /* Browser storage is optional. */
    }
  }, [locale])
  return (
    <LocaleContext.Provider
      value={{
        locale,
        setLocale,
        t: messages[locale],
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
