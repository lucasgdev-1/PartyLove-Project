import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Users,
  Copy,
  Check,
  MonitorPlay,
  MessageSquare,
  Crown,
  Loader2,
  Wifi,
  WifiOff,
  RefreshCw,
} from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { getRoom, Room } from '../services/api'
import { useRoomSocket } from '../hooks/useRoomSocket'

const USERNAME_KEY = 'loveparty_username'

export default function RoomScreen() {
  const { code = '' } = useParams()
  const username = localStorage.getItem(USERNAME_KEY)?.trim() || 'Anônimo'

  const [room, setRoom] = useState<Room | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  const { status, onlineUsers } = useRoomSocket(code, username)

  useEffect(() => {
    let active = true
    getRoom(code)
      .then((data) => {
        if (active) setRoom(data)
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

  function roleOf(name: string): string | undefined {
    return room?.participants.find((p) => p.username === name)?.role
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

  // Estado de erro
  if (error) {
    return (
      <div className="flex min-h-screen flex-col bg-party-dark">
        <Navbar />
        <main className="flex flex-1 flex-col items-center justify-center px-4 py-20 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-red-500/20 text-red-300">
            <MonitorPlay className="h-8 w-8" />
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

  // Estado de carregamento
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

      {/* Barra da sala: código + nome + status */}
      <div className="border-b border-white/5 bg-white/[0.03]">
        <div className="container-party flex flex-wrap items-center justify-between gap-4 py-4">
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

      {/* Corpo: player + painel lateral */}
      <main className="container-party flex flex-1 flex-col gap-6 py-6 lg:flex-row">
        {/* Player (placeholder — vídeo chega na ETAPA 6) */}
        <div className="flex flex-1 flex-col">
          <div className="flex aspect-video w-full items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-br from-purple-900/40 via-fuchsia-900/30 to-blue-900/40">
            <div className="text-center">
              <MonitorPlay className="mx-auto h-12 w-12 text-white/30" />
              <p className="mt-3 text-sm text-white/40">
                O player entra na ETAPA 6 (Sincronização)
              </p>
            </div>
          </div>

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
          </div>
        </div>

        {/* Painel lateral */}
        <aside className="w-full space-y-6 lg:w-80">
          {/* Online agora */}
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
                    {roleOf(name) === 'host' && (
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

          {/* Chat (placeholder — chat real chega na ETAPA 7) */}
          <div className="glass-card p-5">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-white/70">
              <MessageSquare className="h-4 w-4" />
              Chat
            </h2>
            <div className="rounded-xl border border-dashed border-white/10 py-8 text-center">
              <MessageSquare className="mx-auto h-6 w-6 text-white/20" />
              <p className="mt-2 text-xs text-white/30">
                O chat em tempo real chega na ETAPA 7
              </p>
            </div>
          </div>
        </aside>
      </main>

      <Footer />
    </div>
  )
}