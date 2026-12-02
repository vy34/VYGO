import { useEffect } from 'react'
import type { Locale } from './messages'

// Letters that only occur in Vietnamese words (plain ASCII words are ambiguous, so they are not counted as either).
const VIETNAMESE = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệịỉĩọỏốồổỗộớờởỡợụủứừửữựỳỷỹỵàáèéìíòóùúý]/i
const WORD = /[\p{L}]+/gu
const MIN_WORDS = 30
const VIETNAMESE_SHARE = 0.2
const CHECK_DELAY_MS = 600

/** True when a noticeable share of the visible words are Vietnamese. */
function looksVietnamese(text: string) {
  const words = text.match(WORD) ?? []
  if (words.length < MIN_WORDS) return false
  let vietnamese = 0
  for (const word of words) if (VIETNAMESE.test(word)) vietnamese++
  return vietnamese / words.length >= VIETNAMESE_SHARE
}

/** Chrome adds `translated-ltr` / `translated-rtl` to <html> while it shows its own translation. */
function browserIsTranslating() {
  return /\btranslated-(ltr|rtl)\b/.test(document.documentElement.className)
}

/**
 * Keeps <html lang> honest. With English selected, a page whose text is still mostly Vietnamese (a screen that has
 * not been translated yet, or Vietnamese content entered by users) is declared `vi`, so the browser keeps offering
 * its own "Translate this page" for foreign visitors instead of trusting a wrong `en`.
 */
export function usePageLanguageFallback(locale: Locale) {
  useEffect(() => {
    const root = document.documentElement
    root.lang = locale
    if (locale !== 'en') return

    let timer = 0
    const check = () => {
      timer = 0
      if (browserIsTranslating()) return
      const next = looksVietnamese(document.body.innerText) ? 'vi' : 'en'
      if (root.lang !== next) root.lang = next
    }
    const schedule = () => {
      if (!timer) timer = window.setTimeout(check, CHECK_DELAY_MS)
    }
    const observer = new MutationObserver(schedule)
    observer.observe(document.body, { childList: true, subtree: true, characterData: true })
    schedule()
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
      root.lang = locale
    }
  }, [locale])
}

/**
 * Browser page translation (Chrome, Edge) replaces React's text nodes with its own <font> nodes; React then fails with
 * "Failed to execute 'removeChild' / 'insertBefore' on 'Node'" on the next update and the page goes blank. These guards
 * make React skip nodes the translator has already moved, which is the widely used workaround
 * (https://github.com/facebook/react/issues/11538). Installed once at startup.
 */
export function guardAgainstBrowserTranslation() {
  if (typeof Node !== 'function' || !Node.prototype) return
  const proto = Node.prototype as Node & { __vygoTranslateGuard?: boolean }
  if (proto.__vygoTranslateGuard) return
  proto.__vygoTranslateGuard = true

  const removeChild = proto.removeChild
  proto.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) return child
    return removeChild.call(this, child) as T
  }
  const insertBefore = proto.insertBefore
  proto.insertBefore = function <T extends Node>(this: Node, node: T, reference: Node | null): T {
    if (reference && reference.parentNode !== this) return node
    return insertBefore.call(this, node, reference) as T
  }
}
