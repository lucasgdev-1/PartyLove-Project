import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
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
  UserPlus,
  X,
  Flag,
} from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import Player from '../components/Player'
import ChatPanel from '../components/ChatPanel'
import AdminActionDialog, { AdminAction } from '../components/AdminActionDialog'
import QueuePanel, { QueueAddPanel, RoomMedia } from '../components/QueuePanel'
import StyledSelect from '../components/StyledSelect'
import { createRoomInvite, createSocialRoomInvite, createRoomReport, getRoomReports, reviewRoomReport, type RoomReportSummary, getSocialFriends, getRoom, Room, SocialUser, getRoomSocketToken, getUsername, guestRoomTokenKey, isAuthenticated, joinRoom, updateRoomVisibility } from '../services/api'
import { useRoomSocket } from '../hooks/useRoomSocket'
import { useRoomChat } from '../hooks/useRoomChat'
import { useRoomReactions } from '../hooks/useRoomReactions'
import { clockPosition, playbackClock, playbackClockFromEvent, type PlaybackClock } from '../utils/playbackClock'
import { recordRecentRoom } from '../services/recentRooms'

const USERNAME_KEY = 'loveparty_username'
const MAX_ONLINE_STACK = 5
const HOST_LAG_TOLERANCE = 1.5
const roomSessionRequests = new Map<string, Promise<void>>()

function prepareRoomSession(code: string, inviteToken?: string): Promise<void> {
  // Keep an existing guest ticket stable across reloads. Its session id is
  // also how room moderation identifies a removed/muted guest.
  if (!isAuthenticated() && getRoomSocketToken(code)) return Promise.resolve()
  const requestKey = inviteToken ? `${code}:${inviteToken}` : code
  const pending = roomSessionRequests.get(requestKey)
  if (pending) return pending

  const authenticated = isAuthenticated()
  const guestName = sessionStorage.getItem(USERNAME_KEY)?.trim()
    || `Convidado ${Math.random().toString(36).slice(2, 7).toUpperCase()}`
  if (!authenticated) sessionStorage.setItem(USERNAME_KEY, guestName)

  const request = joinRoom(code, authenticated ? getUsername() || 'Participante' : guestName, inviteToken)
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

  roomSessionRequests.set(requestKey, request)
  const clearRequest = () => {
    if (roomSessionRequests.get(requestKey) === request) roomSessionRequests.delete(requestKey)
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
  const [searchParams] = useSearchParams()
  const inviteToken = searchParams.get('invite') || undefined

  if (!code) {
    return <MissingCodeScreen />
  }

  return <RoomView code={code} inviteToken={inviteToken} />
}

function RoomView({ code, inviteToken }: { code: string; inviteToken?: string }) {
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
  const [inviteDialogOpen, setInviteDialogOpen] = useState(false)
  const [inviteFriends, setInviteFriends] = useState<SocialUser[]>([])
  const [inviteBusyId, setInviteBusyId] = useState<number | null>(null)
  const [sentInviteIds, setSentInviteIds] = useState<number[]>([])
  const [socialInviteError, setSocialInviteError] = useState('')
  const [socialInviteNotice, setSocialInviteNotice] = useState('')
  const [reportOpen, setReportOpen] = useState(false)
  const [reportTarget, setReportTarget] = useState('')
  const [reportReason, setReportReason] = useState<RoomReportSummary['reason']>('other')
  const [reportDetails, setReportDetails] = useState('')
  const [reportBusy, setReportBusy] = useState(false)
  const [reportError, setReportError] = useState('')
  const [reportNotice, setReportNotice] = useState('')
  const [roomReports, setRoomReports] = useState<RoomReportSummary[]>([])
  const [reportReviewBusy, setReportReviewBusy] = useState<number | null>(null)
  const [onlineParticipants, setOnlineParticipants] = useState<Array<{ id: string; userId: number; username: string; is_guest: boolean }>>([])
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
  const [autoAdvance, setAutoAdvance] = useState(() => localStorage.getItem(`loveparty-auto-advance:${code}`) === 'true')
  const [autoAdvanceCountdown, setAutoAdvanceCountdown] = useState<{ mediaId: number; title: string; endsAt: number } | null>(null)
  const { status, onlineUsers, send } = useRoomSocket(code, (msg) => {
    chat.onMessage(msg)
    reactions.onMessage(msg)
    if (msg.type === 'room_state') {
      if (msg.participants) setOnlineParticipants(msg.participants)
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
    if (msg.type === 'queue_autoadvance_countdown') {
      setAutoAdvanceCountdown({ mediaId: msg.mediaId, title: msg.title, endsAt: msg.endsAt })
    }
    if (msg.type === 'queue_autoadvance_cancelled') setAutoAdvanceCountdown(null)
    if (msg.type === 'room_visibility_updated') {
      setRoom((current) => current ? {
        ...current,
        visibility: msg.visibility === 'private' || msg.visibility === 'friends' ? msg.visibility : 'public',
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
      if (msg.participants) setOnlineParticipants(msg.participants)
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
    void prepareRoomSession(code, inviteToken)
      .then(() => {
        if (!active) return
        setSocketReadyFor(code)
        if (inviteToken) window.history.replaceState(window.history.state, '', window.location.pathname)
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Não foi possível entrar na sala')
      })
    return () => { active = false }
  }, [code, inviteToken])

  const onCurrentMediaEnded = useCallback(() => {
    if (viewer?.role !== 'host' || !autoAdvance || status !== 'online' || autoAdvanceCountdown || !queueState.items.length) return
    const next = queueState.items[0]
    send({ type: 'queue_autoadvance_start', mediaId: next.id })
  }, [autoAdvance, autoAdvanceCountdown, queueState.items, send, status, viewer?.role])

  useEffect(() => {
    if (!autoAdvanceCountdown || viewer?.role !== 'host') return
    const delay = Math.max(0, autoAdvanceCountdown.endsAt - Date.now())
    const timer = window.setTimeout(() => {
      const next = queueState.items.find((item) => item.id === autoAdvanceCountdown.mediaId)
      if (next && status === 'online') send({ type: 'queue_start_next', mediaId: next.id })
      else if (status === 'online') send({ type: 'queue_autoadvance_cancel' })
      setAutoAdvanceCountdown(null)
    }, delay)
    return () => window.clearTimeout(timer)
  }, [autoAdvanceCountdown, queueState.items, send, status, viewer?.role])

  function setAutoAdvancePreference(enabled: boolean) {
    setAutoAdvance(enabled)
    localStorage.setItem(`loveparty-auto-advance:${code}`, String(enabled))
    if (!enabled && autoAdvanceCountdown && status === 'online') {
      send({ type: 'queue_autoadvance_cancel' })
      setAutoAdvanceCountdown(null)
    }
  }

  useEffect(() => {
    if (socketReadyFor !== code) return
    let active = true
    getRoom(code)
      .then((data) => {
        if (active) {
          setRoom(data)
          if (isAuthenticated()) recordRecentRoom(getUsername(), data.code, data.name)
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
  }, [code, socketReadyFor])

  useEffect(() => {
    if (!room || viewer?.role !== 'host' || isGuest) return
    let active = true
    getRoomReports(room.code)
      .then(({ reports }) => { if (active) setRoomReports(reports) })
      .catch(() => { if (active) setRoomReports([]) })
    return () => { active = false }
  }, [isGuest, room?.code, viewer?.role])

  async function handleCopy() {
    if (!room) return
    await navigator.clipboard.writeText(room.code)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  async function handleInvite() {
    if (!room || !isAuthenticated() || viewer?.role !== 'host') return
    setInviteDialogOpen(true)
    setSocialInviteError('')
    setSocialInviteNotice('')
    setSentInviteIds([])
    try {
      const response = await getSocialFriends()
      setInviteFriends(response.friends ?? [])
    } catch (err) {
      setSocialInviteError(err instanceof Error ? err.message : 'Não foi possível carregar seus amigos.')
    }
  }

  async function inviteFriend(friend: SocialUser) {
    if (!room || inviteBusyId !== null) return
    setInviteBusyId(friend.user_id)
    setSocialInviteError('')
    setSocialInviteNotice('')
    try {
      await createSocialRoomInvite(room.code, friend.user_id)
      setSentInviteIds((ids) => [...ids, friend.user_id])
      setSocialInviteNotice(`Convite enviado para ${friend.username}.`)
    } catch (err) {
      setSocialInviteError(err instanceof Error ? err.message : 'Não foi possível enviar o convite.')
    } finally {
      setInviteBusyId(null)
    }
  }

  async function submitReport(event: React.FormEvent) {
    event.preventDefault()
    if (!room || reportBusy) return
    setReportBusy(true)
    setReportError('')
    setReportNotice('')
    try {
      await createRoomReport({
        room_code: room.code,
        ...(reportTarget ? { target_user_id: Number(reportTarget) } : {}),
        reason: reportReason,
        details: reportDetails.trim() || undefined,
      })
      setReportOpen(false)
      setReportDetails('')
      setReportTarget('')
      setReportNotice('Denúncia enviada ao anfitrião da sala.')
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Não foi possível enviar a denúncia.')
    } finally {
      setReportBusy(false)
    }
  }

  async function handleReviewReport(reportId: number, status: 'reviewed' | 'dismissed') {
    setReportReviewBusy(reportId)
    try {
      await reviewRoomReport(reportId, status)
      const { reports } = await getRoomReports(code)
      setRoomReports(reports)
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Não foi possível atualizar a denúncia.')
    } finally {
      setReportReviewBusy(null)
    }
  }

  async function copyRoomLink() {
    if (!room) return
    try {
      let inviteUrl = `${window.location.origin}/room/${room.code}`
      if (room.visibility === 'private') {
        const { invite_token } = await createRoomInvite(room.code)
        inviteUrl += `?invite=${encodeURIComponent(invite_token)}`
      }
      await navigator.clipboard.writeText(inviteUrl)
      setInviteCopied(true)
      window.setTimeout(() => setInviteCopied(false), 2000)
    } catch (err) {
      setSocialInviteError(err instanceof Error ? err.message : 'Não foi possível copiar o link de convite.')
    }
  }

  async function changeRoomVisibility(nextVisibility: 'public' | 'private' | 'friends') {
    if (!room || visibilityBusy || viewer?.role !== 'host') return
    setVisibilityBusy(true)
    setVisibilityError('')
    try {
      setRoom(await updateRoomVisibility(room.code, nextVisibility))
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
      className: 'border-amber-300/45 bg-amber-400/10 text-amber-300 shadow-[0_0_18px_rgba(251,191,36,.28)]',
    },
    online: {
      label: 'Conectado',
      icon: <Wifi className="h-3.5 w-3.5" />,
      className: 'border-emerald-300/45 bg-emerald-400/10 text-emerald-300 shadow-[0_0_18px_rgba(52,211,153,.28)]',
    },
    offline: {
      label: 'Offline — reconectando…',
      icon: <WifiOff className="h-3.5 w-3.5" />,
      className: 'border-red-300/45 bg-red-400/10 text-red-300 shadow-[0_0_18px_rgba(248,113,113,.3)]',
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
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h1 className="font-display text-lg font-bold text-white sm:text-xl">{room.name}</h1>
              <span className="text-[10px] text-white/35">Criada por <strong className="font-medium text-white/50">{room.participants.find((p) => p.role === 'host')?.username ?? 'anfitrião'}</strong></span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {viewer?.role === 'host' ? (
                <button
                  type="button"
                  disabled={visibilityBusy}
                  aria-label={`Privacidade da sala: ${room.visibility === 'friends' ? 'Somente amigos' : room.visibility === 'private' ? 'Privada' : 'Pública'}. Clique para alterar.`}
                  title="Clique para alternar a privacidade da sala"
                  onClick={() => {
                    const nextVisibility = room.visibility === 'public' ? 'friends' : room.visibility === 'friends' ? 'private' : 'public'
                    void changeRoomVisibility(nextVisibility)
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition hover:brightness-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300/50 disabled:cursor-wait disabled:opacity-70 ${room.visibility === 'private' ? 'border-fuchsia-300/25 bg-fuchsia-300/[0.08] text-fuchsia-100' : room.visibility === 'friends' ? 'border-sky-300/25 bg-sky-300/[0.07] text-sky-100' : 'border-emerald-300/20 bg-emerald-300/[0.07] text-emerald-100'}`}
                >
                  {visibilityBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : room.visibility === 'private' ? <Lock className="h-3 w-3" /> : room.visibility === 'friends' ? <Users className="h-3 w-3" /> : <Globe className="h-3 w-3" />}
                  <span>{room.visibility === 'friends' ? 'Somente amigos' : room.visibility === 'private' ? 'Privada' : 'Pública'}</span>
                  <span aria-hidden="true" className="ml-0.5 text-[9px] opacity-55">↻</span>
                </button>
              ) : (
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${room.visibility === 'private' ? 'border-fuchsia-300/25 bg-fuchsia-300/[0.08] text-fuchsia-100' : room.visibility === 'friends' ? 'border-sky-300/25 bg-sky-300/[0.07] text-sky-100' : 'border-emerald-300/20 bg-emerald-300/[0.07] text-emerald-100'}`}>
                  {room.visibility === 'private' ? <Lock className="h-3 w-3 text-fuchsia-200" /> : room.visibility === 'friends' ? <Users className="h-3 w-3 text-sky-200" /> : <Globe className="h-3 w-3 text-emerald-300" />}
                  {room.visibility === 'friends' ? 'Somente amigos' : room.visibility === 'private' ? 'Sala privada' : 'Sala pública'}
                </span>
              )}
              <span aria-label={`${onlineUsers.length} ${onlineUsers.length === 1 ? 'pessoa' : 'pessoas'} online na sala`} className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/20 bg-emerald-300/[0.06] px-2.5 py-1 text-[11px] font-medium text-emerald-100/85">
                <span className={`h-1.5 w-1.5 rounded-full ${status === 'online' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                {onlineUsers.length} online
              </span>
              {isGuest && <span className="inline-flex items-center rounded-full border border-white/[0.07] bg-black/10 px-2.5 py-1 text-[10px] text-white/40">Modo convidado · somente assistir</span>}
            </div>
            {visibilityError && <p role="alert" className="mt-1 text-xs text-red-300">{visibilityError}</p>}
          </div>
          <div className="relative flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto sm:gap-2.5">
            <span role="img" aria-label={statusBadge.label} title={statusBadge.label} className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${statusBadge.className}`}>
              {statusBadge.icon}
            </span>
            <button onClick={handleInvite} aria-label={inviteCopied ? 'Link de convite copiado' : 'Convidar pessoas para a sala'} title={inviteCopied ? 'Link copiado' : 'Convidar pessoas'} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-fuchsia-300/50 bg-fuchsia-300/[0.09] text-white transition hover:bg-fuchsia-300/15">
              {inviteCopied ? <Check className="h-4 w-4 text-emerald-300" /> : <UserPlus className="h-4 w-4 text-fuchsia-200" />}
              <span className="sr-only">{inviteCopied ? 'Link copiado' : 'Convidar'}</span>
            </button>
            <button onClick={handleCopy} aria-label={copied ? 'Código da sala copiado' : `Copiar código ${room.code}`} title={copied ? 'Código copiado' : 'Copiar código da sala'} className="flex h-10 min-w-[130px] flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/15 px-3 transition hover:border-fuchsia-300/25 hover:bg-white/[0.06] sm:flex-none">
              <span className="flex items-center gap-2 font-display text-base font-bold tracking-[0.24em] text-gradient">{room.code}{copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5 text-white/45" />}</span>
            </button>
            <button
              type="button"
              onClick={() => setCinema((c) => !c)}
              aria-label={cinema ? 'Sair do modo cinema' : 'Ativar modo cinema'}
              aria-pressed={cinema}
              title={cinema ? 'Sair do modo cinema' : 'Ativar modo cinema'}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-fuchsia-300/25 bg-fuchsia-300/[0.06] px-3 text-xs font-semibold text-fuchsia-100/90 transition hover:border-fuchsia-300/50 hover:bg-fuchsia-300/[0.12]"
            >
              {cinema ? <Minimize2 className="h-4 w-4 text-fuchsia-300" /> : <Maximize2 className="h-4 w-4 text-fuchsia-300" />}
              {cinema ? 'Sair do cinema' : 'Modo cinema'}
            </button>
          </div>
        </section>
      </div>

      <main className={cinema
        ? 'fixed inset-0 z-[60] overflow-hidden bg-[#07030c]/95 px-3 pb-3 pt-16 backdrop-blur-sm sm:px-5 sm:pb-5'
        : 'room-layout-grid mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 items-start gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_390px] lg:items-stretch lg:px-8 lg:py-5'}>
        {cinema && <button type="button" onClick={() => setCinema(false)} aria-label="Sair do modo cinema" title="Sair do modo cinema (Esc)" className="absolute right-3 top-3 z-[90] inline-flex h-10 items-center gap-2 rounded-xl border border-white/20 bg-black/75 px-3 text-xs font-medium text-white shadow-xl backdrop-blur-md transition hover:border-fuchsia-300/50 hover:bg-fuchsia-950/80 sm:right-5 sm:top-4"><Minimize2 className="h-4 w-4 text-fuchsia-200" />Sair do modo cinema</button>}
        <div style={!cinema ? { gridArea: 'player' } : undefined} className={`relative flex min-w-0 flex-col transition-all ${cinema ? 'h-full min-h-0 justify-center' : 'lg:h-full lg:min-h-0'}`}>
          <div className={cinema ? 'mx-auto w-full' : 'lg:flex lg:min-h-0 lg:flex-1 lg:flex-col'} style={cinema ? { maxWidth: 'min(100%, 151vh)' } : undefined}>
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
              fillAvailableHeight={!cinema}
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
              onEnded={onCurrentMediaEnded}
            />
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
            autoAdvance={autoAdvance}
            countdown={autoAdvanceCountdown}
            onToggleAutoAdvance={setAutoAdvancePreference}
            onCancelAutoAdvance={() => {
              send({ type: 'queue_autoadvance_cancel' })
              setAutoAdvanceCountdown(null)
            }}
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
                <StyledSelect id="host-participant" ariaLabel="Participante para administrar" value={selectedAdminTarget?.id ?? ''} onChange={setAdminTargetId} disabled={!adminTargets.length} className="mb-2 w-full" triggerClassName="w-full rounded-lg border border-white/10 bg-party-dark px-2.5 py-2 text-xs text-white" options={adminTargets.length ? adminTargets.map((participant) => ({ value: participant.id, label: `${participant.username}${participant.is_guest ? ' (convidado)' : ''}${chat.blockedParticipants.some((blocked) => blocked.id === participant.id) ? ' — bloqueado' : ''}` })) : [{ value: '', label: 'Ninguém para administrar' }]} />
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

            {!isGuest && <div className="border-t border-white/5 pt-3">
              <button type="button" onClick={() => { setReportError(''); setReportOpen(true) }} className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/65 transition hover:border-rose-300/25 hover:bg-rose-300/[0.06] hover:text-rose-100">
                <Flag className="h-3.5 w-3.5" /> Denunciar sala ou participante
              </button>
              {reportNotice && <p role="status" className="mt-2 text-center text-[11px] text-emerald-200">{reportNotice}</p>}
            </div>}

            {viewer?.role === 'host' && !isGuest && roomReports.length > 0 && <div className="mt-3 border-t border-white/5 pt-3">
              <h3 className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-white/45"><Flag className="h-3.5 w-3.5" />Denúncias da sala <span className="rounded-full bg-rose-300/10 px-1.5 py-0.5 text-[10px] text-rose-100">{roomReports.filter((report) => report.status === 'pending').length} pendentes</span></h3>
              <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                {roomReports.map((report) => <article key={report.id} className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                  <div className="flex items-start justify-between gap-2 text-xs"><span className="font-semibold text-white/80">{report.target_username ? `Participante: ${report.target_username}` : 'Sala'} · {({ harassment: 'Assédio', spam: 'Spam', inappropriate: 'Conteúdo impróprio', other: 'Outro' })[report.reason]}</span><span className="shrink-0 text-[10px] text-white/40">{report.status === 'pending' ? 'Pendente' : report.status === 'reviewed' ? 'Revisada' : 'Dispensada'}</span></div>
                  <p className="mt-1 text-[11px] text-white/45">Enviada por {report.reporter_username}</p>
                  {report.details && <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-white/65">{report.details}</p>}
                  {report.status === 'pending' && <div className="mt-2 flex gap-2"><button type="button" disabled={reportReviewBusy === report.id} onClick={() => void handleReviewReport(report.id, 'reviewed')} className="rounded-lg border border-emerald-300/15 bg-emerald-300/[0.05] px-2.5 py-1.5 text-[10px] text-emerald-100 disabled:opacity-50">Marcar revisada</button><button type="button" disabled={reportReviewBusy === report.id} onClick={() => void handleReviewReport(report.id, 'dismissed')} className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[10px] text-white/60 disabled:opacity-50">Dispensar</button></div>}
                </article>)}
              </div>
            </div>}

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
            onAddDrive={(fileId) => send({ type: 'queue_add', fileId, googleDriveConsent: true })}
          />
        </div>}
      </main>
      <Footer />
      {reportOpen && room && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setReportOpen(false) }}>
          <form onSubmit={(event) => void submitReport(event)} role="dialog" aria-modal="true" aria-labelledby="report-title" className="w-full max-w-md rounded-2xl border border-fuchsia-300/20 bg-[#140b20] p-5 shadow-[0_24px_90px_rgba(0,0,0,.55)]">
            <div className="flex items-start justify-between gap-4"><div><h2 id="report-title" className="font-display text-lg font-bold text-white">Denunciar</h2><p className="mt-1 text-xs text-white/50">O anfitrião poderá revisar o relato desta sala.</p></div><button type="button" aria-label="Fechar denúncia" onClick={() => setReportOpen(false)} className="rounded-lg p-2 text-white/50 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button></div>
            <label className="mt-4 block text-xs font-medium text-white/65">Alvo</label><StyledSelect ariaLabel="Alvo da denúncia" value={reportTarget} onChange={setReportTarget} className="mt-1 w-full" triggerClassName="w-full rounded-xl border border-white/10 bg-[#100719] px-3 py-2.5 text-sm text-white" options={[{ value: '', label: 'Esta sala' }, ...onlineParticipants.filter((participant) => !participant.is_guest && participant.userId !== viewer?.userId).map((participant) => ({ value: String(participant.userId), label: participant.username }))]} menuClassName="w-full" />
            <label className="mt-3 block text-xs font-medium text-white/65">Motivo</label><StyledSelect ariaLabel="Motivo da denúncia" value={reportReason} onChange={(value) => setReportReason(value as RoomReportSummary['reason'])} className="mt-1 w-full" triggerClassName="w-full rounded-xl border border-white/10 bg-[#100719] px-3 py-2.5 text-sm text-white" options={[{ value: 'harassment', label: 'Assédio' }, { value: 'spam', label: 'Spam' }, { value: 'inappropriate', label: 'Conteúdo impróprio' }, { value: 'other', label: 'Outro' }]} menuClassName="w-full" />
            <label htmlFor="report-details" className="mt-3 block text-xs font-medium text-white/65">Detalhes (opcional)</label><textarea id="report-details" value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} maxLength={500} rows={4} placeholder="Descreva o que aconteceu…" className="mt-1 w-full resize-y rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-white/30" />
            {reportError && <p role="alert" className="mt-3 rounded-lg border border-rose-300/15 bg-rose-300/[0.06] px-3 py-2 text-xs text-rose-100">{reportError}</p>}
            <div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setReportOpen(false)} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/60">Cancelar</button><button type="submit" disabled={reportBusy} className="flex items-center gap-2 rounded-lg bg-party-gradient px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{reportBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Enviar denúncia</button></div>
          </form>
        </div>
      )}
      {inviteDialogOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setInviteDialogOpen(false) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="invite-friends-title" className="w-full max-w-md rounded-2xl border border-fuchsia-300/20 bg-[#140b20] p-5 shadow-[0_24px_90px_rgba(0,0,0,.55)]">
            <div className="flex items-start justify-between gap-4">
              <div><h2 id="invite-friends-title" className="font-display text-lg font-bold text-white">Convidar amigos</h2><p className="mt-1 text-xs text-white/50">Envie um convite direto para entrar em “{room.name}”.</p></div>
              <button type="button" aria-label="Fechar convites" onClick={() => setInviteDialogOpen(false)} className="rounded-lg p-2 text-white/50 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            {socialInviteError && <p role="alert" className="mt-4 rounded-xl border border-rose-300/20 bg-rose-300/[0.07] px-3 py-2 text-xs text-rose-100">{socialInviteError}</p>}
            {socialInviteNotice && <p role="status" className="mt-4 rounded-xl border border-emerald-300/20 bg-emerald-300/[0.07] px-3 py-2 text-xs text-emerald-100">{socialInviteNotice}</p>}
            <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
              {inviteFriends.length ? inviteFriends.map((friend) => {
                const alreadySent = sentInviteIds.includes(friend.user_id)
                return <div key={friend.user_id} className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-party-gradient text-sm font-bold text-white">{friend.avatar_data ? <img src={friend.avatar_data} alt="" className="h-full w-full object-cover" /> : friend.username.slice(0, 1).toUpperCase()}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-white/85">{friend.username}</span>
                  <button type="button" disabled={alreadySent || inviteBusyId !== null} onClick={() => void inviteFriend(friend)} className="rounded-lg border border-fuchsia-300/20 bg-fuchsia-300/[0.08] px-3 py-2 text-xs font-semibold text-fuchsia-100 transition hover:bg-fuchsia-300/[0.16] disabled:opacity-50">{inviteBusyId === friend.user_id ? 'Enviando…' : alreadySent ? 'Enviado' : 'Convidar'}</button>
                </div>
              }) : <p className="rounded-xl border border-dashed border-white/10 px-4 py-7 text-center text-sm text-white/45">{socialInviteError ? 'Verifique sua conexão e tente novamente.' : 'Você ainda não tem amigos adicionados.'}</p>}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
              <button type="button" onClick={() => void copyRoomLink()} className="text-xs font-medium text-fuchsia-200 hover:text-white">{inviteCopied ? 'Link copiado' : 'Copiar link/código'}</button>
              <Link to="/friends" onClick={() => setInviteDialogOpen(false)} className="text-xs text-white/45 hover:text-white">Gerenciar amigos</Link>
            </div>
          </section>
        </div>
      )}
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
