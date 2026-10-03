import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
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
  Maximize2,
  Minimize2,
  LogIn,
  ChevronDown,
  ChevronUp,
  Shield,
  UserMinus,
} from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import Player from '../components/Player'
import ChatPanel from '../components/ChatPanel'
import AdminActionDialog, { AdminAction } from '../components/AdminActionDialog'
import QueuePanel, { RoomMedia } from '../components/QueuePanel'
import { getRoom, Room, isAuthenticated } from '../services/api'
import { useRoomSocket } from '../hooks/useRoomSocket'
import { useRoomChat } from '../hooks/useRoomChat'
import { useRoomReactions } from '../hooks/useRoomReactions'

const USERNAME_KEY = 'loveparty_username'
const MAX_ONLINE_STACK = 5
const SIDEBAR_EXTRA_HEIGHT = 96
const SIDEBAR_FALLBACK_HEIGHT = 'calc(min(60vh, 480px) + 6rem)'
const HOST_LAG_TOLERANCE = 1.5

interface QueueState {
  current: RoomMedia | null
  items: RoomMedia[]
}

interface PlaybackClock {
  position: number
  playing: boolean
  role?: string
  receivedAt: number
}

function playbackClock(snapshot: any): PlaybackClock {
  return {
    position: Number.isFinite(snapshot.position) ? Math.max(0, snapshot.position) : 0,
    playing: snapshot.playing === true,
    role: snapshot.role,
    receivedAt: Date.now(),
  }
}

function clockPosition(clock: PlaybackClock | null): number | null {
  if (!clock) return null
  return clock.position + (clock.playing ? Math.max(0, Date.now() - clock.receivedAt) / 1000 : 0)
}

function MissingCodeScreen() {
  const navigate = useNavigate()
  const [pending, setPending] = useState('')
  const [err, setErr] = useState('')

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const c = pending.trim().toUpperCase()
    if (!c) {
      setErr('Digite o código da sala')
      return
    }
    navigate(`/room/${encodeURIComponent(c)}`)
  }

  return (
    <div className="flex min-h-screen flex-col bg-party-dark">
      <Navbar />
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-20 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-fuchsia-500/20 text-fuchsia-300">
          <Users className="h-8 w-8" />
        </span>
        <h1 className="font-display mt-6 text-2xl font-bold">Faltou o código da sala</h1>
        <p className="mt-2 max-w-md text-white/60">
          O link abriu sem o código. Digite abaixo para entrar direto:
        </p>
        <form onSubmit={handleSubmit} className="mt-6 flex w-full max-w-xs flex-col gap-3">
          <input
            type="text"
            value={pending}
            onChange={(e) => setPending(e.target.value.toUpperCase())}
            placeholder="Ex.: ABC123"
            maxLength={8}
            className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-center font-display text-lg font-bold tracking-[0.25em] text-white placeholder-white/30 outline-none transition focus:border-fuchsia-400/60"
          />
          {err && <p className="text-xs text-red-300">{err}</p>}
          <button type="submit" className="btn-primary w-full">
            <LogIn className="h-4 w-4" />
            Entrar na sala
          </button>
        </form>
        <Link
          to="/join"
          className="mt-4 text-sm text-white/40 underline-offset-2 transition hover:text-white hover:underline"
        >
          ou entrar pelo código que o anfitrião compartilhou
        </Link>
      </main>
      <Footer />
    </div>
  )
}

export default function RoomScreen() {
  const params = useParams()
  const rawCode = (params.code ?? params.roomCode ?? params.id ?? params.room ?? '').trim()
  const code = rawCode.toUpperCase()

  if (!code) {
    return <MissingCodeScreen />
  }

  return <RoomView code={code} />
}

function RoomView({ code }: { code: string }) {
  const initiallyGuest = !isAuthenticated()
  const [viewer, setViewer] = useState<{
    id: string
    userId: number
    username: string
    role: string
    is_guest: boolean
    chat_muted: boolean
  } | null>(null)
  const isGuest = viewer?.is_guest ?? initiallyGuest
  const username = viewer?.username ?? (initiallyGuest
    ? sessionStorage.getItem(USERNAME_KEY)?.trim() || 'Anônimo'
    : localStorage.getItem(USERNAME_KEY)?.trim() || 'Anônimo')

  const [room, setRoom] = useState<Room | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [playerEvent, setPlayerEvent] = useState<any>(null)
  const [initialPlayback, setInitialPlayback] = useState<{
    position: number
    playing: boolean
  } | null>(null)
  const [chatHidden, setChatHidden] = useState(false)
  const [hiddenUnread, setHiddenUnread] = useState(0)
  const [hiddenMentions, setHiddenMentions] = useState(0)
  const [adminTargetId, setAdminTargetId] = useState('')
  const [adminError, setAdminError] = useState('')
  const [pendingAdminAction, setPendingAdminAction] = useState<{
    type: AdminAction
    targetId: string
    targetUsername: string
  } | null>(null)
  const [adminUsername, setAdminUsername] = useState<string | null>(null)
  const [cinema, setCinema] = useState(false)
  const [onlineExpanded, setOnlineExpanded] = useState(false)

  const [progress, setProgress] = useState<{ currentTime: number; duration: number } | null>(null)
  const [roomPlayback, setRoomPlayback] = useState<PlaybackClock | null>(null)
  const [hostPlayback, setHostPlayback] = useState<PlaybackClock | null>(null)
  const [queueState, setQueueState] = useState<QueueState>({ current: null, items: [] })
  const [queueError, setQueueError] = useState('')

  const playerBoxRef = useRef<HTMLDivElement | null>(null)
  const [playerHeight, setPlayerHeight] = useState<number | null>(null)

  useEffect(() => {
    const el = playerBoxRef.current
    if (!el) return
    const update = () => setPlayerHeight(el.offsetHeight)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const { status, onlineUsers, send } = useRoomSocket(code, (msg) => {
    chat.onMessage(msg)
    reactions.onMessage(msg)
    if (msg.type === 'room_state') {
      if (msg.queue) setQueueState(msg.queue)
      if (msg.playback) {
        setInitialPlayback(msg.playback)
        setRoomPlayback(playbackClock(msg.playback))
        if (msg.playback.role === 'host') setHostPlayback(playbackClock(msg.playback))
      }
      if (msg.participant) setViewer(msg.participant)
    }
    if (msg.type === 'queue_state') {
      setQueueState({ current: msg.current ?? null, items: msg.items ?? [] })
      setQueueError('')
    }
    if (msg.type === 'queue_error') setQueueError(msg.message ?? 'Não foi possível atualizar a fila.')
    if (msg.type === 'media_changed') {
      setQueueState((current) => ({
        current: msg.media,
        items: current.items.filter((item) => item.id !== msg.media?.id),
      }))
      const snapshot = { position: 0, playing: msg.playing === true }
      setInitialPlayback(snapshot)
      setRoomPlayback(playbackClock({ ...snapshot, role: msg.role }))
      if (msg.role === 'host') setHostPlayback(playbackClock({ ...snapshot, role: msg.role }))
      setPlayerEvent(msg)
    }
    if (msg.type === 'participants_updated') {
      const current = (msg.participants ?? []).find((participant: { id: string }) => participant.id === viewer?.id)
      if (current) setViewer(current)
      setAdminError('')
    }
    if (['player_play', 'player_pause', 'player_seek', 'player_sync'].includes(msg.type)) {
      if (msg.mediaId != null && msg.mediaId !== queueState.current?.id) return
      setPlayerEvent(msg)
      if (typeof msg.position === 'number') {
        const clock = playbackClock({
          position: msg.position,
          playing: msg.type === 'player_play' || (msg.type === 'player_sync' && msg.playing === true)
            ? true
            : msg.type === 'player_pause' ? false : roomPlayback?.playing,
          role: msg.role,
        })
        setRoomPlayback(clock)
        if (msg.role === 'host') setHostPlayback(clock)
      }
    }
    if (msg.type === 'chat_message') {
      if (chatHidden && msg.userId !== viewer?.userId) {
        setHiddenUnread((n) => n + 1)
        if (msg.mentions?.some((mention: { userId: number }) => mention.userId === viewer?.userId)) {
          setHiddenMentions((n) => n + 1)
        }
      }
    }
    if (msg.type === 'admin_updated') {
      setAdminUsername(msg.admin_username ?? null)
      if (typeof msg.host_id === 'number') {
        setViewer((current) => current ? { ...current, role: current.userId === msg.host_id ? 'host' : 'guest' } : current)
      }
    }
    if (msg.type === 'admin_error') {
      setAdminError(msg.message ?? 'Não foi possível executar a ação.')
    }
    if (msg.type === 'room_access_revoked') {
      setError(msg.reason || 'Seu acesso a esta sala foi encerrado pelo anfitrião.')
    }
  })
  const chat = useRoomChat(code, status === 'online', viewer?.userId)
  const reactions = useRoomReactions(code)
  const activeAdminTargets = chat.participants.filter((participant) => participant.id !== viewer?.id)
  const adminTargets = [...activeAdminTargets, ...chat.blockedParticipants.filter((blocked) => !activeAdminTargets.some((active) => active.id === blocked.id))]
  const selectedAdminTarget = adminTargets.find((participant) => participant.id === adminTargetId) ?? adminTargets[0]
  const selectedTargetIsBlocked = selectedAdminTarget ? chat.blockedParticipants.some((participant) => participant.id === selectedAdminTarget.id) : false
  const closeAdminDialog = useCallback(() => setPendingAdminAction(null), [])

  useEffect(() => {
    if (!adminTargets.some((participant) => participant.id === adminTargetId)) {
      setAdminTargetId(adminTargets[0]?.id ?? '')
    }
  }, [adminTargets.map((participant) => participant.id).join('|'), adminTargetId])

  const sortedOnline = useMemo(() => {
    if (!adminUsername || !onlineUsers.includes(adminUsername)) {
      return onlineUsers
    }
    const rest = onlineUsers.filter((n) => n !== adminUsername)
    return [adminUsername, ...rest]
  }, [onlineUsers, adminUsername])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== 'c') return
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.closest('form')) return
      setChatHidden((h) => !h)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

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
    if (status !== 'online') return
    send({ type: 'chat_message', content })
  }

  function moderateParticipant(type: AdminAction) {
    if (!selectedAdminTarget || status !== 'online') return
    setAdminError('')
    setPendingAdminAction({
      type,
      targetId: selectedAdminTarget.id,
      targetUsername: selectedAdminTarget.username,
    })
  }

  function confirmAdminAction() {
    if (!pendingAdminAction || status !== 'online') return
    setAdminError('')
    send({ type: pendingAdminAction.type, targetId: pendingAdminAction.targetId })
    setPendingAdminAction(null)
  }

  function toggleChat() {
    setChatHidden((h) => {
      const next = !h
      if (!next) {
        setHiddenUnread(0)
        setHiddenMentions(0)
      }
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

  const roomPosition = clockPosition(roomPlayback)
  const hostPosition = viewer?.role === 'host'
    ? progress?.currentTime ?? roomPosition
    : clockPosition(hostPlayback) ?? roomPosition
  const referenceLabel = viewer?.role === 'host' || hostPlayback
    ? 'Anfitrião'
    : 'Tempo da sala'
  const lag = progress !== null && hostPosition !== null &&
    Math.abs(hostPosition - progress.currentTime) > HOST_LAG_TOLERANCE
  const progressStatus = status === 'offline'
    ? 'reconnecting'
    : !progress?.duration
      ? 'loading'
      : lag ? 'syncing' : 'synced'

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
            <button
              onClick={() => setCinema((c) => !c)}
              title={cinema ? 'Sair do modo cinema' : 'Modo cinema'}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 transition hover:bg-white/10"
            >
              {cinema ? (
                <Minimize2 className="h-4 w-4 text-fuchsia-300" />
              ) : (
                <Maximize2 className="h-4 w-4 text-white/50" />
              )}
            </button>
          </div>
        </div>
      </div>

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-6 px-5 py-6 lg:flex-row lg:items-start lg:px-8">
        <div
          className={`relative flex flex-1 flex-col transition-all ${
            cinema ? 'justify-center' : ''
          }`}
        >
          {cinema && (
            <div className="pointer-events-none absolute inset-0 -m-6 rounded-3xl bg-gradient-to-b from-black/60 via-transparent to-black/60" />
          )}
          <div ref={playerBoxRef}>
            <Player
              key={queueState.current?.id ?? 'empty'}
              send={send}
              playerEvent={playerEvent}
              username={username}
              roomCode={code}
              mediaUrl={queueState.current?.url ?? null}
              mediaId={queueState.current?.id}
              mediaType={queueState.current?.type ?? 'mp4'}
              youtubeVideoId={queueState.current?.videoId ?? null}
              initialPlayback={initialPlayback}
              readOnly={isGuest}
              isHost={viewer?.role === 'host'}
              roomPosition={roomPosition}
              referencePosition={hostPosition}
              referenceLabel={referenceLabel}
              syncStatus={progressStatus}
              onProgress={setProgress}
              reactions={reactions.reactions}
              reactionsHidden={reactions.hidden}
              onToggleReactions={reactions.toggleHidden}
              onReact={(emoji) => { if (status === 'online') send({ type: 'emoji_reaction', emoji }) }}
              reactionsEnabled={status === 'online'}
            />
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
            {isGuest && (
              <span className="text-xs text-white/35">· modo convidado (somente assistir)</span>
            )}
            {cinema && (
              <span className="ml-auto hidden text-xs text-white/35 sm:inline">
                Atalhos: <kbd className="rounded bg-white/10 px-1">Espaço</kbd> play/pause ·{' '}
                <kbd className="rounded bg-white/10 px-1">F</kbd> tela cheia ·{' '}
                <kbd className="rounded bg-white/10 px-1">C</kbd> chat
              </span>
            )}
          </div>

          <QueuePanel
            current={queueState.current}
            items={queueState.items}
            isHost={viewer?.role === 'host'}
            canSuggest={!isGuest}
            connected={status === 'online'}
            onAdd={(url, title) => send({ type: 'queue_add', url, title })}
            onVote={(mediaId) => send({ type: 'queue_vote', mediaId })}
            onRemove={(mediaId) => send({ type: 'queue_remove', mediaId })}
            onPlayNext={(mediaId) => send({ type: 'queue_start_next', mediaId })}
          />
          {queueError && <p role="alert" className="mt-2 rounded-lg border border-red-300/15 bg-red-300/5 px-3 py-2 text-xs text-red-200">{queueError}</p>}
        </div>

        <aside
          className={`${
            cinema
              ? 'fixed right-4 top-20 bottom-20 z-30 w-[340px] max-w-[85vw] transition-transform duration-300'
              : 'w-full lg:w-96'
          }`}
          style={{
            transform: cinema && chatHidden ? 'translateX(110%)' : 'translateX(0)',
            ...(cinema
              ? {}
              : { height: playerHeight ? `${Math.max(playerHeight, 320) + SIDEBAR_EXTRA_HEIGHT}px` : SIDEBAR_FALLBACK_HEIGHT }),
          }}
        >
          <div className="glass-card flex h-full flex-col overflow-hidden p-4">
            <div className="mb-3 shrink-0 border-b border-white/5 pb-3">
              <div className="mb-2 flex items-center gap-2">
                <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/45">
                  <Users className="h-3.5 w-3.5" />
                  Online
                  <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-white/60">
                    {onlineUsers.length}
                  </span>
                </h3>
                {onlineUsers.length > MAX_ONLINE_STACK && (
                  <button
                    onClick={() => setOnlineExpanded((v) => !v)}
                    className="ml-auto flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-medium text-white/60 transition hover:bg-white/10 hover:text-white"
                  >
                    {onlineExpanded ? (
                      <>
                        Ocultar
                        <ChevronUp className="h-3 w-3" />
                      </>
                    ) : (
                      <>
                        Ver todos ({onlineUsers.length})
                        <ChevronDown className="h-3 w-3" />
                      </>
                    )}
                  </button>
                )}
              </div>

              {onlineUsers.length === 0 ? (
                <p className="text-xs text-white/40">Ninguém online no momento.</p>
              ) : onlineExpanded ? (
                <div className="chat-scroll max-h-28 overflow-y-auto pr-1">
                  <ul className="grid grid-cols-2 gap-1.5">
                    {sortedOnline.map((name) => (
                      <li
                        key={name}
                        className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 py-1 pl-1 pr-2 text-[11px]"
                      >
                        <span className="relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-party-gradient text-[9px] font-bold text-white">
                          {name.charAt(0).toUpperCase()}
                          <span className="absolute -bottom-0.5 -right-0.5 h-1.5 w-1.5 rounded-full border border-party-dark bg-emerald-400" />
                        </span>
                        <span className="min-w-0 flex-1 truncate">{name}</span>
                        {name === adminUsername && (
                          <Crown className="h-3 w-3 shrink-0 text-amber-300" />
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                onlineUsers.length <= MAX_ONLINE_STACK ? (
                  <ul className="grid grid-cols-2 gap-1.5">
                    {sortedOnline.map((name) => (
                      <li
                        key={name}
                        className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 py-1 pl-1 pr-2 text-[11px]"
                      >
                        <span className="relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-party-gradient text-[9px] font-bold text-white">
                          {name.charAt(0).toUpperCase()}
                          <span className="absolute -bottom-0.5 -right-0.5 h-1.5 w-1.5 rounded-full border border-party-dark bg-emerald-400" />
                        </span>
                        <span className="min-w-0 flex-1 truncate">{name}</span>
                        {name === adminUsername && (
                          <Crown className="h-3 w-3 shrink-0 text-amber-300" />
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="flex items-center gap-2.5">
                    <div className="flex -space-x-2">
                      {sortedOnline.slice(0, MAX_ONLINE_STACK).map((name) => (
                        <span
                          key={name}
                          title={name}
                          className="relative flex h-7 w-7 items-center justify-center rounded-full border-2 border-party-dark bg-party-gradient text-[10px] font-bold text-white"
                        >
                          {name.charAt(0).toUpperCase()}
                          {name === adminUsername && (
                            <Crown className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full bg-party-dark p-px text-amber-300" />
                          )}
                        </span>
                      ))}
                      {onlineUsers.length > MAX_ONLINE_STACK && (
                        <button
                          onClick={() => setOnlineExpanded(true)}
                          title={`Ver todos (${onlineUsers.length})`}
                          className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-party-dark bg-white/10 text-[10px] font-bold text-white/70 transition hover:bg-white/20"
                        >
                          +{onlineUsers.length - MAX_ONLINE_STACK}
                        </button>
                      )}
                    </div>
                    <span className="min-w-0 flex-1 truncate text-[11px] text-white/50">
                      {sortedOnline[0]} e mais {onlineUsers.length - 1}{' '}
                      {onlineUsers.length - 1 === 1 ? 'pessoa' : 'pessoas'}
                    </span>
                  </div>
                )
              )}
            </div>

            {viewer?.role === 'host' && !isGuest && (
              <div className="mb-3 shrink-0 border-b border-white/5 pb-3">
                <label htmlFor="host-participant" className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-white/40">Administrar participante</label>
                <select id="host-participant" value={selectedAdminTarget?.id ?? ''} onChange={(event) => setAdminTargetId(event.target.value)} className="mb-2 w-full rounded-lg border border-white/10 bg-party-dark px-2.5 py-2 text-xs text-white" disabled={!adminTargets.length}>
                  {adminTargets.length === 0 && <option value="">Ninguém para administrar</option>}
                  {adminTargets.map((participant) => <option key={participant.id} value={participant.id}>{participant.username}{participant.is_guest ? ' (convidado)' : ''}{chat.blockedParticipants.some((blocked) => blocked.id === participant.id) ? ' — bloqueado' : ''}</option>)}
                </select>
                {selectedAdminTarget && <div className="grid grid-cols-2 gap-1.5">
                  {selectedTargetIsBlocked ? (
                    <button type="button" disabled={status !== 'online'} onClick={() => moderateParticipant('admin_unblock')} className="col-span-2 flex items-center justify-center gap-1 rounded-lg border border-emerald-300/20 bg-emerald-300/5 px-2 py-1.5 text-[10px] text-emerald-200 disabled:opacity-40"><Shield className="h-3 w-3" />Desbloquear para voltar à sala</button>
                  ) : <>
                    <button type="button" disabled={status !== 'online' || selectedAdminTarget.is_guest} onClick={() => moderateParticipant('admin_transfer')} className="flex items-center justify-center gap-1 rounded-lg border border-amber-300/20 bg-amber-300/5 px-2 py-1.5 text-[10px] text-amber-200 disabled:opacity-40"><Crown className="h-3 w-3" />Transferir coroa</button>
                    <button type="button" disabled={status !== 'online'} onClick={() => moderateParticipant('admin_remove')} className="flex items-center justify-center gap-1 rounded-lg border border-red-300/20 bg-red-300/5 px-2 py-1.5 text-[10px] text-red-200 disabled:opacity-40"><UserMinus className="h-3 w-3" />Remover</button>
                    <button type="button" disabled={status !== 'online' || selectedAdminTarget.is_guest} onClick={() => moderateParticipant(selectedAdminTarget.chat_muted ? 'admin_unmute_chat' : 'admin_mute_chat')} className="col-span-2 flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-[10px] text-white/70 disabled:opacity-40"><Shield className="h-3 w-3" />{selectedAdminTarget.is_guest ? 'Convidado sem acesso ao chat' : selectedAdminTarget.chat_muted ? 'Desbloquear chat' : 'Bloquear mensagens no chat'}</button>
                  </>}
                </div>}
                {adminError && <p role="alert" className="mt-2 rounded-lg border border-red-300/15 bg-red-400/5 px-2.5 py-2 text-xs leading-relaxed text-red-200">{adminError}</p>}
              </div>
            )}

            <div className="mb-2.5 flex shrink-0 items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white/70">
                <MessageSquare className="h-4 w-4" />
                Chat
              </h2>
              <button
                onClick={toggleChat}
                title={chatHidden ? 'Mostrar chat (C)' : 'Ocultar chat (C)'}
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

            <div className="min-h-0 flex-1 overflow-hidden">
              {isGuest ? (
                <p className="text-xs leading-relaxed text-white/40">
                  Você entrou como <span className="text-white/60">convidado</span>. O chat é
                  exclusivo para usuários com conta — crie uma conta ou faça login para
                  conversar com a galera.
                </p>
              ) : chatHidden ? (
                <button
                  onClick={toggleChat}
                  className="flex w-full flex-1 items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 py-6 text-xs text-white/40 transition hover:border-white/20 hover:text-white/70"
                >
                  <Eye className="h-4 w-4" />
                  Chat oculto — clique para exibir
                  {hiddenUnread > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-fuchsia-500/90 px-1.5 text-[11px] font-bold text-white">
                      {hiddenUnread}
                    </span>
                  )}
                  {hiddenMentions > 0 && <span className="text-amber-300">@{hiddenMentions}</span>}
                </button>
              ) : (
                <ChatPanel
                  messages={chat.messages}
                  currentUsername={username}
                  currentUserId={viewer?.userId}
                  participants={chat.participants}
                  typingNames={chat.typingNames}
                  connected={status === 'online'}
                  error={chat.error}
                  failedContent={chat.failedContent}
                  muted={viewer?.chat_muted}
                  onTyping={(active) => send({ type: 'chat_typing', active })}
                  onSend={sendChatMessage}
                />
              )}
            </div>
          </div>
        </aside>
      </main>
      <Footer />
      {pendingAdminAction && (
        <AdminActionDialog
          action={pendingAdminAction.type}
          targetUsername={pendingAdminAction.targetUsername}
          canConfirm={status === 'online'}
          onCancel={closeAdminDialog}
          onConfirm={confirmAdminAction}
        />
      )}
    </div>
  )
}
