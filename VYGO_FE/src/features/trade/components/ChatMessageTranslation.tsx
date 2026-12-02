import { useEffect, useRef, useState } from 'react'
import { assistantApi, assistantError } from '../api/assistantApi'
import type { TranslationSource } from '../api/assistantApi'
import '../styles/assistant.css'

/**
 * On-demand AI translation of a counterparty's message into the viewer's interface language.
 * Nothing is translated until the viewer asks, so no message content is sent to the AI provider by default.
 */
export default function ChatMessageTranslation({ source, vi }: { source: TranslationSource; vi: boolean }) {
  const [enabled, setEnabled] = useState(false)
  const [state, setState] = useState<{ target: 'vi' | 'en'; text: string } | null>(null)
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  const target = vi ? 'vi' : 'en'

  useEffect(() => {
    let active = true
    void assistantApi.translationEnabled().then((value) => {
      if (active) setEnabled(value)
    })
    return () => {
      active = false
      pending.current?.abort()
    }
  }, [])

  if (!enabled) return null
  const translation = state?.target === target ? state.text : null

  async function toggle() {
    if (shown && translation !== null) {
      setShown(false)
      return
    }
    setShown(true)
    if (translation !== null) return
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      const result = await assistantApi.translate(source, target, controller.signal)
      if (!controller.signal.aborted) setState({ target, text: result.text })
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(assistantError(e, vi))
        setShown(false)
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }

  return (
    <>
      {shown && translation !== null && (
        <div className="chat-translation" lang={target}>
          <span className="chat-translation-label">
            <span className="chat-translation-badge">{vi ? 'Dịch' : 'MT'}</span>
            {vi ? 'Bản dịch tự động – có thể chưa chính xác' : 'Machine translation – may be inaccurate'}
          </span>
          <p>{translation}</p>
        </div>
      )}
      <button type="button" className="chat-translation-toggle" disabled={busy} onClick={() => void toggle()}>
        {busy
          ? vi
            ? 'Đang dịch…'
            : 'Translating…'
          : shown && translation !== null
            ? vi
              ? 'Xem bản gốc'
              : 'Show original only'
            : vi
              ? 'Dịch sang tiếng Việt'
              : 'Translate to English'}
      </button>
      {error && (
        <p className="chat-translation-error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}
