import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr'
import type { HubConnection } from '@microsoft/signalr'
import { useAuth } from '../../auth/providers/AuthProvider'
import { getRealtimeAccessToken } from '../../../shared/api/client'
import { supplierChatApi } from '../api/supplierChatApi'

type Presence = { conversationId: string; online: boolean }
type ChatRealtime = {
  connected: boolean
  revision: number
  presence: Record<string, boolean>
  typing: Record<string, boolean>
  watch: (id: string) => () => void
  type: (id: string, typing: boolean) => void
}
const Context = createContext<ChatRealtime>({
  connected: false,
  revision: 0,
  presence: {},
  typing: {},
  watch: () => () => {},
  type: () => {},
})
export const useChatRealtime = () => useContext(Context)

export default function SupplierChatRealtime({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [connected, setConnected] = useState(false)
  const [revision, setRevision] = useState(0)
  const [presence, setPresence] = useState<Record<string, boolean>>({})
  const [typing, setTyping] = useState<Record<string, boolean>>({})
  const connection = useRef<HubConnection | null>(null)
  const watches = useRef(new Map<string, number>())
  const typingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const typingSent = useRef(new Map<string, number>())
  const watch = useCallback((id: string) => {
    watches.current.set(id, (watches.current.get(id) ?? 0) + 1)
    const hub = connection.current
    if (hub?.state === HubConnectionState.Connected)
      void hub
        .invoke<Presence>('WatchConversation', id)
        .then((value) => {
          if (connection.current === hub)
            setPresence((previous) => ({ ...previous, [value.conversationId]: value.online }))
        })
        .catch(() => {})
    return () => {
      const count = (watches.current.get(id) ?? 1) - 1
      if (count) watches.current.set(id, count)
      else {
        watches.current.delete(id)
        if (connection.current?.state === HubConnectionState.Connected)
          void connection.current.invoke('UnwatchConversation', id).catch(() => {})
      }
    }
  }, [])
  const type = useCallback((id: string, isTyping: boolean) => {
    const hub = connection.current
    if (hub?.state !== HubConnectionState.Connected) return
    if (isTyping && Date.now() - (typingSent.current.get(id) ?? 0) < 1500) return
    typingSent.current.set(id, isTyping ? Date.now() : 0)
    void hub.invoke('Typing', id, isTyping).catch(() => {})
  }, [])
  useEffect(() => {
    setConnected(false)
    setPresence({})
    setTyping({})
    if (!user || !user.roles.some((role) => ['Buyer', 'Seller'].includes(role))) return
    let disposed = false
    let retry: ReturnType<typeof setTimeout> | undefined
    const deliveries = new Map<string, number>()
    const inflight = new Set<string>()
    const queued = new Set<string>()
    const hub = new HubConnectionBuilder()
      .withUrl(`${(import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')}/api/v1/chat/hub`, {
        accessTokenFactory: getRealtimeAccessToken,
      })
      .withAutomaticReconnect({
        nextRetryDelayInMilliseconds: (context) =>
          Math.min(30_000, 1000 * 2 ** Math.min(context.previousRetryCount, 5)),
      })
      .configureLogging(LogLevel.None)
      .build()
    connection.current = hub
    const changed = () => {
      if (!disposed) setRevision((previous) => previous + 1)
    }
    const receive = async (id: string) => {
      if (disposed) return
      if (inflight.has(id)) {
        queued.add(id)
        return
      }
      inflight.add(id)
      try {
        const thread = await supplierChatApi.get(id)
        const incoming = thread.messages
          .filter((message) => !message.isAutomatic && message.isBuyer !== thread.isBuyer)
          .at(-1)
        if (
          !disposed &&
          incoming &&
          incoming.id > Math.max(deliveries.get(id) ?? 0, thread.ownReceipt?.deliveredThrough ?? 0)
        ) {
          await supplierChatApi.acknowledge(id, incoming.id)
          deliveries.set(id, incoming.id)
        }
      } catch {
        /* HTTP authorization remains authoritative; reconnect/fallback resyncs. */
      } finally {
        inflight.delete(id)
        if (queued.delete(id) && !disposed) void receive(id)
      }
    }
    hub.on('ConversationChanged', ({ conversationId }: { conversationId: string }) => {
      changed()
      void receive(conversationId)
    })
    hub.on('PresenceChanged', (value: Presence) => {
      if (!disposed) setPresence((previous) => ({ ...previous, [value.conversationId]: value.online }))
    })
    hub.on(
      'TypingChanged',
      ({ conversationId, actorId, isTyping }: { conversationId: string; actorId: string; isTyping: boolean }) => {
        if (disposed) return
        const key = `${conversationId}:${actorId}`
        clearTimeout(typingTimers.current.get(key))
        const clear = () => {
          typingTimers.current.delete(key)
          setTyping((previous) => {
            const next = { ...previous }
            delete next[key]
            return next
          })
        }
        if (isTyping) {
          setTyping((previous) => ({ ...previous, [key]: true }))
          typingTimers.current.set(key, setTimeout(clear, 5000))
        } else clear()
      },
    )
    const sync = async () => {
      if (disposed) return
      setConnected(true)
      changed()
      for (const id of watches.current.keys()) {
        try {
          const value = await hub.invoke<Presence>('WatchConversation', id)
          if (!disposed) setPresence((previous) => ({ ...previous, [id]: value.online }))
        } catch {}
      }
      // Receiving inbox messages counts as delivered, never as read.
      try {
        const inbox = await supplierChatApi.list(1)
        if (!disposed) for (const item of inbox.items) void receive(item.id)
      } catch {}
    }
    hub.onreconnecting(() => {
      if (!disposed) {
        setConnected(false)
        setPresence({})
        setTyping({})
      }
    })
    hub.onreconnected(() => {
      void sync()
    })
    const start = async () => {
      if (disposed) return
      try {
        await hub.start()
        if (disposed) await hub.stop()
        else await sync()
      } catch {
        if (!disposed)
          retry = setTimeout(() => {
            void start()
          }, 5000)
      }
    }
    hub.onclose(() => {
      if (!disposed) {
        setConnected(false)
        retry = setTimeout(() => {
          void start()
        }, 5000)
      }
    })
    void start()
    const pulse = setInterval(() => {
      if (hub.state === HubConnectionState.Connected) void hub.invoke('Heartbeat').catch(() => {})
    }, 25_000)
    const online = () => {
      if (hub.state === HubConnectionState.Disconnected) {
        clearTimeout(retry)
        void start()
      }
    }
    window.addEventListener('online', online)
    return () => {
      disposed = true
      clearTimeout(retry)
      clearInterval(pulse)
      window.removeEventListener('online', online)
      for (const timer of typingTimers.current.values()) clearTimeout(timer)
      typingTimers.current.clear()
      typingSent.current.clear()
      if (connection.current === hub) connection.current = null
      void hub.stop()
    }
  }, [user?.id])
  return <Context.Provider value={{ connected, revision, presence, typing, watch, type }}>{children}</Context.Provider>
}
