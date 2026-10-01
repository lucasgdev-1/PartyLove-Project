import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Users,
  Copy,
  Check,
  MessageSquare,
  Crown,
  Loader2,
  Wifi,
  WifiOff,
  RefreshCw,
  Eye,
  EyeOff,
} from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import Player from '../components/Player'
import ChatPanel, { ChatMessageItem } from '../components/ChatPanel'
import { getRoom, Room, isAuthenticated } from '../services/api'
import { useRoomSocket } from '../hooks/useRoomSocket'

const USERNAME_KEY = 'loveparty_username'

export default function RoomScreen() {
  const { code = '' } = useParams()
  const username = localStorage.getItem(USERNAME_KEY)?.trim() || 'Anônimo'
  const isGuest = !isAuthenticated()
  const [room, setRoom] = useState<Room | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [playerEvent, setPlayerEvent] = useState<any>(null)
  const [initialPlayback, setInitialPlayback] = useState<{
    position: number
    playing: boolean
  } | null>(null)
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([])
  const [chatHidden, setChatHidden] = useState(false)
  const [hiddenUnread, setHiddenUnread] = useState(0)
  const [adminUsername, setAdminUsername] = useState<string | null>(null)

  const { status, onlineUsers, send } = useRoomSocket(code, username, (msg) => {
    if (msg.type === 'room_state') {
      console.log('[DEBUG] room_state recebido:', msg)
      if (msg.playback) setInitialPlayback(msg.playback)
    }
    if (['player_play', 'player_pause', 'player_seek', 'player_sync'].includes(msg.type)) {
      setPlayerEvent(msg)
    }
    if (msg.type === 'chat_history') {
      setChatMessages(msg.messages ?? [])
    }
    if (msg.type === 'chat_message') {
      setChatMessages((prev) => [
        ...prev,
        {
          id: msg.id,
          username: msg.username,
          content: msg.content,
          createdAt: msg.createdAt,
        },
      ])
      if (chatHidden && msg.username !== username) {
        setHiddenUnread((n) => n + 1)
      }
    }
    if (msg.type === 'chat_system') {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `sys-${Date.now()}`,
          username: msg.username,
          content: msg.content,
          createdAt: new Date().toISOString(),
          system: true,
        },
      ])
    }
    // Admin dinâmico (transferência híbrida)
    if (msg.type === 'admin_updated') {
      setAdminUsername(msg.admin_username ?? null)
    }
  })

  useEffect(() => {
    let active = true
    getRoom(code)
      .then((data) => {
        if (active) {
          setRoom(data)
          const host = data.participants.find((p) => p.role === 'host')
          if (host) setAdminUsername(host.username)
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Sala não encontrada')
      })
    return () => {
      active = false
    }
  }, [code])

  async function handleCopy() {
    if (!room) return
    await navigator.clipboard.writeText(room.code)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  function sendChatMessage(content: string) {
    send({ type: 'chat_message', content })
    setChatMessages((prev) => [
      ...prev,
      {
        id: `local-${Date.now()}`,
        username,
        content,
        createdAt: new Date().toISOString(),
      },
    ])
  }

  function toggleChat() {
    setChatHidden((h) => {
      const next = !h
      if (!next) setHiddenUnread(0)
      return next
    })
  }

  const statusBadge = {
    connecting: {
      label: 'Conectando…',
      icon: <RefreshCw className="h-3.5 w-3.5 animate-spin" />,
      className: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
    },
    online: {
      label: 'Conectado',
      icon: <Wifi className="h-3.5 w-3.5" />,
      className: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
    },
    offline: {
      label: 'Offline — reconectando…',
      icon: <WifiOff className="h-3.5 w-3.5" />,
      className: 'border-red-400/30 bg-red-400/10 text-red-300',
    },
  }[status]

  if (error) {
    return (
      <div className="flex min-h-screen flex-col bg-party-dark">
        <Navbar />
        <main className="flex flex-1 flex-col items-center justify-center px-4 py-20 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-red-500/20 text-red-300">
            <Users className="h-8 w-8" />
          </span>
          <h1 className="font-display mt-6 text-2xl font-bold">Sala não encontrada</h1>
          <p className="mt-2 max-w-md text-white/60">{error}</p>
          <Link to="/join" className="btn-secondary mt-8">
            <ArrowLeft className="h-4 w-4" />
            Tentar outro código
          </Link>
        </main>
        <Footer />
      </div>
    )
  }

  if (!room) {
    return (
      <div className="flex min-h-screen flex-col bg-party-dark">
        <Navbar />
        <main className="flex flex-1 items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-fuchsia-400" />
        </main>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-party-dark">
      <Navbar />
      <div className="border-b border-white/5 bg-white/[0.03]">
        <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-4 px-5 py-4 lg:px-8">
          <div className="flex items-center gap-4">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-sm text-white/50 transition hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              Sair
            </Link>
            <div>
              <h1 className="font-display text-xl font-bold">{room.name}</h1>
              <p className="text-sm text-white/50">
                {room.is_private ? 'Sala privada' : 'Sala pública'} · criada por{' '}
                {room.participants.find((p) => p.role === 'host')?.username ?? 'anfitrião'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${statusBadge.className}`}
            >
              {statusBadge.icon}
              {statusBadge.label}
            </span>
            <button
              onClick={handleCopy}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 transition hover:bg-white/10"
            >
              <span className="font-display text-lg font-bold tracking-[0.25em] text-gradient">
                {room.code}
              </span>
              {copied ? (
                <Check className="h-4 w-4 text-emerald-400" />
              ) : (
                <Copy className="h-4 w-4 text-white/50" />
              )}
            </button>
          </div>
        </div>
      </div>

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-6 px-5 py-6 lg:flex-row lg:px-8">
        <div className="flex flex-1 flex-col">
          <Player
            send={send}
            playerEvent={playerEvent}
            username={username}
            roomCode={code}
            initialPlayback={initialPlayback}
            readOnly={isGuest}
          />
          <div className="mt-4 flex items-center gap-4 text-sm text-white/50">
            <span className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${
                  status === 'online' ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              {onlineUsers.length}{' '}
              {onlineUsers.length === 1 ? 'pessoa online' : 'pessoas online'} agora
            </span>
            {isGuest && (
              <span className="text-xs text-white/35">
                · modo convidado (somente assistir)
              </span>
            )}
          </div>
        </div>

        <aside className="w-full space-y-6 lg:w-96">
          <div className="glass-card p-5">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-white/70">
              <Users className="h-4 w-4" />
              Online agora
            </h2>
            {onlineUsers.length === 0 ? (
              <p className="text-sm text-white/40">Ninguém online no momento.</p>
            ) : (
              <ul className="space-y-3">
                {onlineUsers.map((name) => (
                  <li key={name} className="flex items-center justify-between">
                    <span className="flex items-center gap-3">
                      <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-party-gradient text-sm font-bold text-white">
                        {name.charAt(0).toUpperCase()}
                        <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-party-dark bg-emerald-400" />
                      </span>
                      <span className="text-sm">{name}</span>
                    </span>
                    {name === adminUsername && (
                      <span className="flex items-center gap-1 text-xs text-amber-300">
                        <Crown className="h-3.5 w-3.5" />
                        Anfitrião
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {isGuest ? (
            <div className="glass-card p-5">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-white/70">
                <MessageSquare className="h-4 w-4" />
                Chat
              </h2>
              <p className="text-xs leading-relaxed text-white/40">
                Você entrou como <span className="text-white/60">convidado</span>. O
                chat é exclusivo para usuários com conta — crie uma conta ou faça
                login para conversar com a galera.
              </p>
            </div>
          ) : (
            <div className="glass-card p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white/70">
                  <MessageSquare className="h-4 w-4" />
                  Chat
                </h2>
                <button
                  onClick={toggleChat}
                  title={chatHidden ? 'Mostrar chat' : 'Ocultar chat'}
                  className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white/60 transition hover:bg-white/10 hover:text-white"
                >
                  {chatHidden ? (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      Mostrar
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      Ocultar
                    </>
                  )}
                </button>
              </div>
              {chatHidden ? (
                <button
                  onClick={toggleChat}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 py-6 text-xs text-white/40 transition hover:border-white/20 hover:text-white/70"
                >
                  <Eye className="h-4 w-4" />
                  Chat oculto — clique para exibir
                  {hiddenUnread > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-fuchsia-500/90 px-1.5 text-[11px] font-bold text-white">
                      {hiddenUnread}
                    </span>
                  )}
                </button>
              ) : (
                <div className="h-72">
                  <ChatPanel
                    messages={chatMessages}
                    currentUsername={username}
                    onSend={sendChatMessage}
                  />
                </div>
              )}
            </div>
          )}
        </aside>
      </main>
      <Footer />
    </div>
  )
}