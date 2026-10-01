import { useEffect, useRef, useState } from 'react'

export type SocketStatus = 'connecting' | 'online' | 'offline'

interface UseRoomSocketResult {
  status: SocketStatus
  onlineUsers: string[]
  send: (payload: Record<string, unknown>) => void
}

export function useRoomSocket(
  code: string,
  username: string,
  onMessage: (msg: any) => void,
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
    let disposed = false

    const buildUrl = () => {
      const token = localStorage.getItem('loveparty_token') ?? ''
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
      const params = new URLSearchParams({ username })
      if (token) params.set('token', token)
      return `${proto}://${window.location.host}/ws/rooms/${encodeURIComponent(code)}?${params.toString()}`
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
          } else if (data.type === 'user_joined' || data.type === 'user_left') {
            setOnlineUsers(data.online ?? [])
          }
          cbRef.current(data)
        } catch {
          /* payload inválido — ignora */
        }
      }
      ws.onclose = () => {
        if (disposed) return
        setStatus('offline')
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
  }, [code, username])

  const send = (payload: Record<string, unknown>) => {
    const ws = wsRef.current
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload))
    }
  }

  return { status, onlineUsers, send }
}