import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'

export default function BankLinkDialog({
  url,
  vi,
  onClose,
}: {
  url: string
  vi: boolean
  onClose: (expired?: boolean) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const titleId = useId()
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  }, [onClose])

  useEffect(() => {
    const element = dialog.current!
    let finished = false
    const finish = (expired = false) => {
      if (finished) return
      finished = true
      close.current(expired)
    }
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== new URL(url).origin || event.source !== frame.current?.contentWindow) return
      if (!event.data || typeof event.data !== 'object') return
      switch (event.data.event) {
        case 'FINISHED_BANK_ACCOUNT_LINK':
        case 'FINISHED_BANK_ACCOUNT_UNLINK':
        case 'BANKHUB_CLOSE_LINK':
          finish()
          break
        case 'BANKHUB_TOKEN_EXPIRED':
        case 'BANKHUB_SESSION_EXPIRED':
          finish(true)
          break
      }
    }
    window.addEventListener('message', onMessage)
    element.showModal()
    return () => {
      window.removeEventListener('message', onMessage)
      element.close()
    }
  }, [url])

  return createPortal(
    <dialog
      ref={dialog}
      className="bank-link-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <header>
        <h2 id={titleId}>{vi ? 'Liên kết ngân hàng' : 'Bank connection'}</h2>
      </header>
      <iframe
        ref={frame}
        src={url}
        title={vi ? 'Liên kết ngân hàng qua SePay' : 'SePay bank connection'}
        allow="clipboard-write"
      />
    </dialog>,
    document.body,
  )
}
