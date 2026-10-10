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
  Globe,
  Lock,
  Link2,
} from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import Player from '../components/Player'
import ChatPanel from '../components/ChatPanel'
import AdminActionDialog, { AdminAction } from '../components/AdminActionDialog'
import QueuePanel, { QueueAddPanel, RoomMedia } from '../components/QueuePanel'
import { getRoom, Room, getRoomSocketToken, getUsername, guestRoomTokenKey, isAuthenticated, joinRoom, updateRoomVisibility } from '../services/api'
import { useRoomSocket } from '../hooks/useRoomSocket'
import { useRoomChat } from '../hooks/useRoomChat'
import { useRoomReactions } from '../hooks/useRoomReactions'
import { clockPosition, playbackClock, playbackClockFromEvent, type PlaybackClock } from '../utils/playbackClock'

const USERNAME_KEY = 'loveparty_username'
const MAX_ONLINE_STACK = 5
const HOST_LAG_TOLERANCE = 1.5
const roomSessionRequests = new Map<string, Promise<void>>()

function prepareRoomSession(code: string): Promise<void> {
  // Keep an existing guest ticket stable across reloads. Its session id is
  // also how room moderation identifies a removed/muted guest.
  if (!isAuthenticated() && getRoomSocketToken(code)) return Promise.resolve()
  const pending = roomSessionRequests.get(code)
  if (pending) return pending

  const authenticated = isAuthenticated()
  const guestName = sessionStorage.getItem(USERNAME_KEY)?.trim()
    || `Convidado ${Math.random().toString(36).slice(2, 7).toUpperCase()}`
  if (!authenticated) sessionStorage.setItem(USERNAME_KEY, guestName)

  const request = joinRoom(code, authenticated ? getUsername() || 'Participante' : guestName)
    .then((joinedRoom) => {
      if (authenticated) {
        // A previous anonymous visit in this tab can leave a valid guest
        // ticket behind. Remove it after account membership is confirmed.
        sessionStorage.removeItem(guestRoomTokenKey(code))
      } else {
        if (!joinedRoom.guest_token) throw new Error('Não foi possível validar sua sessão de convidado. Tente novamente.')
        sessionStorage.setItem(guestRoomTokenKey(code), joinedRoom.guest_token)
      }
    })

  roomSessionRequests.set(code, request)
  const clearRequest = () => {
    if (roomSessionRequests.get(code) === request) roomSessionRequests.delete(code)
  }
  void request.then(clearRequest, clearRequest)
  return request
}

interface QueueState {
  current: RoomMedia | null
  items: RoomMedia[]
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
  const [socketReadyFor, setSocketReadyFor] = useState<string | null>(() =>
    !isAuthenticated() && getRoomSocketToken(code) ? code : null,
  )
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
  const [visibilityBusy, setVisibilityBusy] = useState(false)
  const [visibilityError, setVisibilityError] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [inviteCopied, setInviteCopied] = useState(false)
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
  const playerColumnRef = useRef<HTMLDivElement | null>(null)
  const [playerColumnHeight, setPlayerColumnHeight] = useState<number | null>(null)

  useEffect(() => {
    const element = playerColumnRef.current
    if (!element) return
    const updateHeight = () => setPlayerColumnHeight(element.offsetHeight)
    updateHeight()
    const observer = new ResizeObserver(updateHeight)
    observer.observe(element)
    return () => observer.disconnect()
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
    if (msg.type === 'room_visibility_updated') {
      setRoom((current) => current ? {
        ...current,
        visibility: msg.visibility === 'private' ? 'private' : 'public',
        is_private: msg.is_private === true,
      } : current)
    }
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
      // A control can arrive in the same render turn as the initial room
      // snapshot. Let Player apply the event once the media is mounted; only
      // discard events that are definitely for a different active video.
      if (queueState.current && msg.mediaId != null && msg.mediaId !== queueState.current.id) return
      setPlayerEvent(msg)
      if (typeof msg.position === 'number') {
        const clock = playbackClockFromEvent(msg, roomPlayback)
        // Keep the authoritative snapshot in sync as well as the transient
        // event. A player mounting after a direct invite-link join can miss
        // the event while its YouTube iframe is still being initialized.
        setInitialPlayback({ position: clock.position, playing: clock.playing })
        setRoomPlayback(clock)
        // The room reference follows the authoritative playhead regardless of
        // who initiated the action; otherwise a guest pause leaves this clock running.
        setHostPlayback(clock)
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
  }, socketReadyFor === code)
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
    if (!cinema) return
    const leaveCinema = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCinema(false)
    }
    window.addEventListener('keydown', leaveCinema)
    return () => window.removeEventListener('keydown', leaveCinema)
  }, [cinema])

  useEffect(() => {
    let active = true
    void prepareRoomSession(code)
      .then(() => { if (active) setSocketReadyFor(code) })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Não foi possível entrar na sala')
      })
    return () => { active = false }
  }, [code])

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

  async function handleInvite() {
    if (!room) return
    await navigator.clipboard.writeText(`${window.location.origin}/room/${room.code}`)
    setInviteCopied(true)
    window.setTimeout(() => setInviteCopied(false), 2000)
  }

  async function toggleRoomVisibility() {
    if (!room || visibilityBusy || viewer?.role !== 'host') return
    setVisibilityBusy(true)
    setVisibilityError('')
    try {
      const next = room.visibility === 'private' || room.is_private ? 'public' : 'private'
      setRoom(await updateRoomVisibility(room.code, next))
    } catch (err) {
      setVisibilityError(err instanceof Error ? err.message : 'Não foi possível alterar a privacidade da sala')
    } finally {
      setVisibilityBusy(false)
    }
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
    <div className="flex min-h-screen flex-col bg-party-dark" style={{ backgroundImage: 'radial-gradient(ellipse at 12% 30%, rgba(168,85,247,.13), transparent 38%), radial-gradient(ellipse at 88% 58%, rgba(217,70,190,.09), transparent 34%), linear-gradient(180deg, #0b0413 0%, #10071c 52%, #09040f 100%)' }}>
      <Navbar />
      <div className="mx-auto w-full max-w-[1440px] px-4 pt-5 sm:px-6 lg:px-8 lg:pt-6">
        <section className="relative flex flex-wrap items-center gap-4 overflow-hidden rounded-2xl border border-fuchsia-300/35 bg-gradient-to-r from-[#21102e]/95 via-[#171027]/95 to-[#15102a]/95 px-4 py-4 shadow-[0_12px_45px_rgba(180,50,220,.13)] sm:px-5 lg:px-6">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(220,70,210,.12),transparent_48%)]" />
          <Link to="/" aria-label="Sair da sala" className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-white/65 transition hover:border-fuchsia-300/30 hover:text-white">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="relative min-w-[180px] flex-1">
            <h1 className="font-display text-lg font-bold text-white sm:text-xl">{room.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {viewer?.role === 'host' ? (
                <button type="button" onClick={toggleRoomVisibility} disabled={visibilityBusy} aria-label={`Sala ${room.visibility === 'private' || room.is_private ? 'privada' : 'pública'}. Clique para alterar a privacidade`} title="Clique para alternar a privacidade" className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition disabled:cursor-wait disabled:opacity-60 ${room.visibility === 'private' || room.is_private ? 'border-fuchsia-300/25 bg-fuchsia-300/[0.08] text-fuchsia-100 hover:bg-fuchsia-300/[0.14]' : 'border-emerald-300/20 bg-emerald-300/[0.07] text-emerald-100 hover:bg-emerald-300/[0.13]'}`}>
                  {visibilityBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : room.visibility === 'private' || room.is_private ? <Lock className="h-3 w-3" /> : <Globe className="h-3 w-3" />}
                  Sala {room.visibility === 'private' || room.is_private ? 'privada' : 'pública'}
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.045] px-2.5 py-1 text-[11px] font-medium text-white/75">
                  {room.visibility === 'private' || room.is_private ? <Lock className="h-3 w-3 text-fuchsia-200" /> : <Globe className="h-3 w-3 text-emerald-300" />}
                  Sala {room.visibility === 'private' || room.is_private ? 'privada' : 'pública'}
                </span>
              )}
              <span className="text-[11px] text-white/40">Criada por <strong className="font-medium text-white/70">{room.participants.find((p) => p.role === 'host')?.username ?? 'anfitrião'}</strong></span>
              {viewer?.role === 'host' && <>
                <span title="O acesso para amigos estará disponível quando o sistema de amizades for implementado." className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.07] bg-black/10 px-2.5 py-1 text-[10px] text-white/40"><Users className="h-3 w-3 text-fuchsia-300/70" />Somente amigos <span className="text-white/25">· em breve</span></span>
              </>}
            </div>
            {visibilityError && <p role="alert" className="mt-1 text-xs text-red-300">{visibilityError}</p>}
          </div>
          <div className="relative flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto sm:gap-3">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium ${statusBadge.className}`}>
              <span className="h-2 w-2 rounded-full bg-current" />{statusBadge.label}
            </span>
            <button onClick={handleCopy} aria-label={copied ? 'Código da sala copiado' : `Copiar código ${room.code}`} title={copied ? 'Código copiado' : 'Copiar código da sala'} className="flex h-10 min-w-[130px] flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/15 px-3 transition hover:border-fuchsia-300/25 hover:bg-white/[0.06] sm:flex-none">
              <span className="flex items-center gap-2 font-display text-base font-bold tracking-[0.24em] text-gradient">{room.code}{copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5 text-white/45" />}</span>
            </button>
            <button onClick={handleInvite} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-fuchsia-300/50 bg-fuchsia-300/[0.09] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-fuchsia-300/15 sm:flex-none">
              {inviteCopied ? <Check className="h-4 w-4 text-emerald-300" /> : <Link2 className="h-4 w-4 text-fuchsia-200" />}{inviteCopied ? 'Link copiado' : 'Convidar'}
            </button>
            <button onClick={() => setCinema((c) => !c)} title={cinema ? 'Sair do modo cinema' : 'Modo cinema'} className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] transition hover:bg-white/10">
              {cinema ? <Minimize2 className="h-4 w-4 text-fuchsia-300" /> : <Maximize2 className="h-4 w-4 text-white/55" />}
            </button>
          </div>
        </section>
      </div>

      <main className={cinema
        ? 'fixed inset-0 z-[60] overflow-hidden bg-[#07030c]/95 px-3 pb-3 pt-16 backdrop-blur-sm sm:px-5 sm:pb-5'
        : 'room-layout-grid mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 items-start gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_390px] lg:items-stretch lg:px-8 lg:py-5'}
        style={!cinema ? { '--room-player-height': `${playerColumnHeight ?? 520}px` } as React.CSSProperties : undefined}>
        {cinema && <button type="button" onClick={() => setCinema(false)} aria-label="Sair do modo cinema" title="Sair do modo cinema (Esc)" className="absolute right-3 top-3 z-[90] inline-flex h-10 items-center gap-2 rounded-xl border border-white/20 bg-black/75 px-3 text-xs font-medium text-white shadow-xl backdrop-blur-md transition hover:border-fuchsia-300/50 hover:bg-fuchsia-950/80 sm:right-5 sm:top-4"><Minimize2 className="h-4 w-4 text-fuchsia-200" />Sair do modo cinema</button>}
        <div ref={playerColumnRef} style={!cinema ? { gridArea: 'player' } : undefined} className={`relative flex min-w-0 flex-col transition-all ${cinema ? 'h-full min-h-0 justify-center' : ''}`}>
          <div className={cinema ? 'mx-auto w-full' : ''} style={cinema ? { maxWidth: 'min(100%, 151vh)' } : undefined}>
            <Player
              key={queueState.current?.id ?? 'empty'}
              send={send}
              playerEvent={playerEvent}
              username={username}
              participantId={viewer?.id}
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
          <div className={`mt-3 flex items-center gap-4 text-sm text-white/50 ${cinema ? 'hidden' : ''}`}>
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
        </div>

        {!cinema && <div className="flex min-w-0 flex-col" style={{ gridArea: 'session' }}>
          <QueuePanel
            mediaProvider={room.media_provider ?? queueState.current?.type ?? 'mp4'}
            current={queueState.current}
            currentDuration={progress?.duration ?? 0}
            items={queueState.items}
            isHost={viewer?.role === 'host'}
            connected={status === 'online'}
            onVote={(mediaId) => send({ type: 'queue_vote', mediaId })}
            onRemove={(mediaId) => send({ type: 'queue_remove', mediaId })}
            onPlayNext={(mediaId) => send({ type: 'queue_start_next', mediaId })}
          />
          {queueError && <p role="alert" className="mt-2 rounded-lg border border-red-300/15 bg-red-300/5 px-3 py-2 text-xs text-red-200">{queueError}</p>}
        </div>}

        <aside
          style={cinema ? { transform: chatHidden ? 'translateX(115%)' : 'translateX(0)' } : { gridArea: 'sidebar' }}
          className={`flex flex-col gap-4 ${cinema ? 'absolute bottom-3 right-3 top-16 z-[75] w-[min(88vw,360px)] transition-transform duration-300 sm:bottom-5 sm:right-5 sm:top-20' : 'w-full lg:h-full lg:min-h-0'}`}
        >
          <div
            className="flex min-h-0 flex-col gap-4 lg:h-full"
          >
          <section className={cinema ? 'hidden' : 'rounded-2xl border border-white/10 bg-gradient-to-br from-[#1d122b]/95 to-[#110a1c]/95 p-4 shadow-[0_12px_36px_rgba(0,0,0,.16)]'}>
            <div className="mb-3 flex items-center gap-2">
              <Users className="h-4 w-4 text-fuchsia-300" />
              <h2 className="text-sm font-semibold text-white">Participantes</h2>
              <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] tabular-nums text-white/55">{onlineUsers.length}</span>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_8px_rgba(110,231,183,.7)]" />
            </div>
            <div className="mb-3">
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

          </section>

          <section className={`flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-fuchsia-300/15 p-4 shadow-[0_12px_36px_rgba(0,0,0,.16)] ${cinema ? 'border-white/15 bg-[#10091acc] backdrop-blur-xl' : 'bg-gradient-to-br from-[#1e122b]/95 via-[#170e23]/95 to-[#100a1a]/95'}`}>
            <div className="mb-3 flex shrink-0 items-center justify-between border-b border-white/[0.07] pb-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white/70">
                <MessageSquare className="h-4 w-4 text-fuchsia-300" />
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
          </section>
          </div>
        </aside>
        {!cinema && <div className="flex min-w-0 flex-col" style={{ gridArea: 'add' }}>
          <QueueAddPanel
            mediaProvider={room.media_provider ?? queueState.current?.type ?? 'mp4'}
            canSuggest={!isGuest}
            connected={status === 'online'}
            onAdd={(url, title) => send({ type: 'queue_add', url, title })}
          />
        </div>}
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
