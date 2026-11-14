import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useLocale } from '../../shared/i18n/LocaleProvider'
import OverviewIcon from '../../shared/components/OverviewIcon'
import SupplierMessagesPage from '../../pages/SupplierMessagesPage'
import type { SupplierChatTarget } from './supplierChatApi'
import SupplierChatRealtime from './SupplierChatRealtime'
import './supplier-chat-widget.css'

const ChatContext = createContext<{ openChat: (target?: SupplierChatTarget) => void }>({ openChat: () => {} })
export const useSupplierChat = () => useContext(ChatContext)

export default function SupplierChatProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { locale } = useLocale(); const vi = locale === 'vi'
  const location = useLocation()
  const [target, setTarget] = useState<SupplierChatTarget | null>(null)
  const [shown, setShown] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const commands = useRef(new Map<string, { text: string; key: string }>())
  const [host, setHost] = useState<Element>(document.body)
  const widget = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const owner = useRef(user?.id)
  const locateHost = () => [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body
  const openChat = useCallback((next: SupplierChatTarget = {}) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setHost([...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body)
    setTarget({ ...next, requestId: crypto.randomUUID() }); setShown(true)
  }, [])
  useEffect(() => {
    if (owner.current !== user?.id) { owner.current = user?.id; setTarget(null); setShown(false); setDrafts({}); commands.current.clear() }
  }, [user?.id])
  useEffect(() => { if (!host.isConnected || host instanceof HTMLDialogElement && !host.open) setHost(locateHost()) }, [location.pathname, location.search, host])
  useEffect(() => {
    const element = widget.current
    if (!element) return
    if (shown) element.showPopover()
    else element.hidePopover()
    return () => element.hidePopover()
  }, [shown, host, !!target])
  const close = () => { setShown(false); opener.current?.focus() }
  const loginDestination = target?.sellerId ? `/buyer/messages?seller=${encodeURIComponent(target.sellerId)}` : '/buyer/messages'
  return <SupplierChatRealtime><ChatContext.Provider value={{ openChat }}>{children}
    {target && owner.current === user?.id && createPortal(<div ref={widget} popover="manual" role="dialog" aria-label={vi ? 'Trao đổi với đối tác' : 'Chat with your counterparty'} className="supplier-chat-widget" onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() } }}>
      <header className="supplier-chat-widget-heading"><OverviewIcon name="chat" size={20} /><strong>{vi ? 'Trao đổi' : 'Chat'}</strong><button type="button" aria-label={vi ? 'Danh sách cuộc trao đổi' : 'Conversation list'} onClick={() => openChat()}><OverviewIcon name="list" size={17} /></button><button type="button" aria-label={vi ? 'Thu nhỏ chat' : 'Minimize chat'} onClick={close}>−</button><button type="button" aria-label={vi ? 'Đóng chat' : 'Close chat'} onClick={close}><OverviewIcon name="close" size={18} /></button></header>
      {user ? <SupplierMessagesPage key={user.id} embedded activeView={shown} target={target} session={{ drafts, setDrafts, commands: commands.current }} /> : <div className="supplier-chat-login"><p>{vi ? 'Đăng nhập tài khoản người mua để bắt đầu trao đổi với nhà cung cấp.' : 'Sign in as a buyer to start a conversation with this supplier.'}</p><Link to={loginDestination} onClick={close}>{vi ? 'Đăng nhập để trao đổi' : 'Sign in to chat'}</Link></div>}
    </div>, host)}
  </ChatContext.Provider></SupplierChatRealtime>
}
