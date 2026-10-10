import { useCallback, useEffect, useRef, useState } from 'react'
import { getRoomSocketToken } from '../services/api'

export type SocketStatus = 'connecting' | 'online' | 'offline'

interface UseRoomSocketResult {
  status: SocketStatus
  onlineUsers: string[]
  send: (payload: Record<string, unknown>) => void
}

export function useRoomSocket(
  code: string,
  onMessage: (msg: any) => void,
  enabled = true,
): UseRoomSocketResult {
  const [status, setStatus] = useState<SocketStatus>('connecting')
  const [onlineUsers, setOnlineUsers] = useState<string[]>([])
  const wsRef = useRef<WebSocket | null>(null)
  const retryRef = useRef<number | null>(null)
  const cbRef = useRef(onMessage)
  cbRef.current = onMessage

  useEffect(() => {
    setOnlineUsers([])
    setStatus('connecting')
    if (!enabled) {
      wsRef.current?.close()
      wsRef.current = null
      return
    }
    let disposed = false

    const buildUrl = () => {
      const token = getRoomSocketToken(code) ?? ''
      const apiUrl = new URL(
        import.meta.env.VITE_API_BASE_URL?.trim() || '/api',
        window.location.origin,
      )
      apiUrl.pathname = apiUrl.pathname.replace(/\/api\/?$/, '') || '/'
      apiUrl.protocol = apiUrl.protocol === 'https:' ? 'wss:' : 'ws:'
      const params = new URLSearchParams({ token })
      return `${apiUrl.origin}/ws/rooms/${encodeURIComponent(code)}?${params.toString()}`
    }

    const connect = () => {
      if (disposed) return
      const ws = new WebSocket(buildUrl())
      wsRef.current = ws

      ws.onopen = () => {
        if (disposed) return
        setStatus('online')
      }
      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data)
          if (data.type === 'room_state') {
            setOnlineUsers(data.online ?? [])
          } else if (data.type === 'user_joined' || data.type === 'user_left' || data.type === 'participants_updated') {
            setOnlineUsers(data.online ?? [])
          }
          cbRef.current(data)
        } catch {
          /* payload inválido — ignora */
        }
      }
      ws.onclose = (event) => {
        if (disposed) return
        setStatus('offline')
        if ([4401, 4403, 4404].includes(event.code)) {
          cbRef.current({ type: 'room_access_revoked', reason: event.reason })
          return
        }
        retryRef.current = window.setTimeout(connect, 3000)
      }
      ws.onerror = () => {
        ws.close()
      }
    }

    connect()

    return () => {
      disposed = true
      if (retryRef.current) window.clearTimeout(retryRef.current)
      wsRef.current?.close()
      wsRef.current = null
    }
  }, [code, enabled])

  const send = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload))
    }
  }, [])

  return { status, onlineUsers, send }
}
