import { useEffect, useRef, useState } from 'react'

export type SocketStatus = 'connecting' | 'online' | 'offline'

function wsBaseUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws'
  return `${protocol}://${window.location.host}`
}

/**
 * Mantém uma conexão WebSocket com a sala e expõe o status
 * e a lista de usuários online — com reconexão automática.
 */
export function useRoomSocket(code: string, username: string) {
  const [status, setStatus] = useState<SocketStatus>('connecting')
  const [onlineUsers, setOnlineUsers] = useState<string[]>([])
  const wsRef = useRef<WebSocket | null>(null)

  useEffect(() => {
    if (!code || !username) return

    let disposed = false
    let retryTimer: number | undefined
    let ws: WebSocket | null = null

    const connect = () => {
      ws = new WebSocket(
        `${wsBaseUrl()}/ws/rooms/${encodeURIComponent(code)}?username=${encodeURIComponent(username)}`,
      )
      wsRef.current = ws
      setStatus('connecting')

      ws.onopen = () => setStatus('online')

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data)
          if (msg.type === 'room_state') {
            setOnlineUsers(msg.online ?? [])
          } else if (msg.type === 'user_joined' || msg.type === 'user_left') {
            setOnlineUsers(msg.online ?? [])
          }
        } catch {
          // mensagem inválida — ignora silenciosamente
        }
      }

      ws.onclose = () => {
        if (disposed) return
        setStatus('offline')
        retryTimer = window.setTimeout(connect, 3000)
      }

      ws.onerror = () => ws?.close()
    }

    connect()

    return () => {
      disposed = true
      if (retryTimer) window.clearTimeout(retryTimer)
      ws?.close()
      wsRef.current = null
    }
  }, [code, username])

  return { status, onlineUsers }
}