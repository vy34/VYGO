import { useLayoutEffect, useId, useRef } from 'react'
import OverviewIcon from '../icons/OverviewIcon'
import { useLocale } from '../../i18n/LocaleProvider'
import './notice-dialog.css'

export default function NoticeDialog({ message, onAcknowledge }: { message: string; onAcknowledge: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId(); const messageId = useId()
  const { locale } = useLocale()
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return <dialog ref={dialog} className="sales-page vygo-notice-dialog" role="alertdialog" aria-labelledby={titleId} aria-describedby={messageId}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onAcknowledge() }
    }}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onAcknowledge() }}>
    <header id={titleId}>VYGO</header>
    <div className="vygo-notice-message"><OverviewIcon name="info" size={22} /><p id={messageId}>{message}</p></div>
    <footer><button type="button" autoFocus onClick={onAcknowledge}>{locale === 'vi' ? 'Nhận' : 'OK'}</button></footer>
  </dialog>
}
