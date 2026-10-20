import { useCallback, useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, Volume2, VolumeX, Play } from 'lucide-react'
import { createPlaybackFollower, PlaybackSnapshot, type PlaybackMedia } from './playbackFollower'
import VideoReactions, { FloatingReaction } from './VideoReactions'
import YouTubeEmbed from './YouTubeEmbed'
import VimeoEmbed from './VimeoEmbed'
import { parseVimeoUrl } from './vimeoMedia'
import { isPlaybackEventFromViewer } from './playbackEvent'
import { shouldMuteForAutoplay } from './youtubeMedia'
import { getDriveImportStatus, getDrivePlaybackUrl } from '../services/api'

const HEARTBEAT_MS = 2000
const ECHO_CLEAR_MS = 1000
const KEY_SEEK_STEP = 5
const PROGRESS_THROTTLE_MS = 400

interface PlayerProps {
  send: (payload: Record<string, unknown>) => void
  playerEvent: any
  username: string
  participantId?: string
  roomCode?: string
  mediaUrl?: string | null
  mediaId?: number
  mediaType?: 'mp4' | 'youtube' | 'google_drive' | 'vimeo'
  youtubeVideoId?: string | null
  fillAvailableHeight?: boolean
  initialPlayback?: { position: number; playing: boolean } | null
  readOnly?: boolean
  onProgress?: (info: { currentTime: number; duration: number }) => void
  isHost?: boolean
  roomPosition?: number | null
  referencePosition?: number | null
  referenceLabel?: string
  syncStatus?: 'loading' | 'reconnecting' | 'syncing' | 'synced'
  reactions?: FloatingReaction[]
  reactionsHidden?: boolean
  onToggleReactions?: () => void
  onReact?: (emoji: string) => void
  reactionsEnabled?: boolean
  onEnded?: () => void
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export default function Player({
  send,
  playerEvent,
  username,
  participantId,
  roomCode,
  mediaUrl = null,
  mediaId,
  mediaType = 'mp4',
  youtubeVideoId = null,
  fillAvailableHeight = false,
  initialPlayback,
  readOnly = false,
  onProgress,
  isHost = false,
  roomPosition = null,
  referencePosition = null,
  referenceLabel = 'Tempo da sala',
  syncStatus = 'loading',
  reactions = [],
  reactionsHidden = false,
  onToggleReactions,
  onReact,
  reactionsEnabled = true,
  onEnded,
}: PlayerProps) {
  const videoRef = useRef<PlaybackMedia | null>(null)
  const isHostRef = useRef(isHost)
  isHostRef.current = isHost
  const mediaTypeRef = useRef(mediaType)
  mediaTypeRef.current = mediaType
  const initialPlaybackRef = useRef(initialPlayback)
  initialPlaybackRef.current = initialPlayback
  const [media, setMedia] = useState<PlaybackMedia | null>(null)
  const attachMedia = useCallback((next: PlaybackMedia | null) => {
    videoRef.current = next
    if (next) {
      const muteForRestore = mediaTypeRef.current === 'youtube'
        && shouldMuteForAutoplay(isHostRef.current, initialPlaybackRef.current?.playing === true)
      next.muted = muteForRestore
      if (next instanceof HTMLVideoElement) next.volume = 0.5
      setMuted(muteForRestore)
    }
    setMedia(next)
  }, [])
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [drivePlaybackUrl, setDrivePlaybackUrl] = useState<string | null>(null)
  const [driveImportStatus, setDriveImportStatus] = useState<{ status: string; progress_percent: number | null; message: string | null } | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [muted, setMuted] = useState(false)
  const [playBlocked, setPlayBlocked] = useState(false)
  const [progress, setProgress] = useState({ currentTime: 0, duration: 0 })
  const followerRef = useRef<ReturnType<typeof createPlaybackFollower> | null>(null)
  const autoplayRecoveryRef = useRef(false)
  const latestPlaybackRef = useRef<PlaybackSnapshot | null>(null)
  const resumeAfterVisibilityRef = useRef(false)
  const initialSnapshotRef = useRef<typeof initialPlayback>(null)
  const effectiveMediaUrl = mediaType === 'google_drive' ? drivePlaybackUrl : mediaUrl

  useEffect(() => {
    setDrivePlaybackUrl(null)
    setDriveImportStatus(null)
    if (mediaType !== 'google_drive' || !roomCode || !mediaId) return
    let disposed = false
    let timer: number | undefined
    let refreshingUrl = false
    let hasUrl = false
    const poll = async () => {
      try {
        const status = await getDriveImportStatus(roomCode, mediaId)
        if (disposed) return
        setDriveImportStatus(status)
        if (status.status === 'failed' || status.status === 'expired') {
          setLoadError(status.message || (status.status === 'expired' ? 'O vídeo temporário expirou.' : 'Não foi possível preparar o vídeo.'))
          return
        }
        if (status.status === 'ready' && !refreshingUrl) {
          refreshingUrl = true
          try {
            const access = await getDrivePlaybackUrl(roomCode, mediaId)
            if (!disposed) { hasUrl = true; setDrivePlaybackUrl(access.url) }
          } finally { refreshingUrl = false }
        }
      } catch (error) {
        if (!disposed && error instanceof Error && !/ainda está sendo preparado/i.test(error.message)) {
          setDriveImportStatus((current) => current ?? { status: 'queued', progress_percent: null, message: null })
        }
      }
      if (!disposed) timer = window.setTimeout(poll, hasUrl ? 8 * 60 * 1000 : 2200)
    }
    void poll()
    return () => { disposed = true; if (timer) window.clearTimeout(timer) }
  }, [mediaType, roomCode, mediaId])

  const suppressPlayRef = useRef(false)
  const suppressPauseRef = useRef(false)
  const suppressSeekRef = useRef(false)

  function armEcho(type: 'play' | 'pause' | 'seek') {
    if (type === 'play') suppressPlayRef.current = true
    else if (type === 'pause') suppressPauseRef.current = true
    else suppressSeekRef.current = true
    window.setTimeout(() => {
      if (type === 'play') suppressPlayRef.current = false
      else if (type === 'pause') suppressPauseRef.current = false
      else suppressSeekRef.current = false
    }, ECHO_CLEAR_MS)
  }

  function consumeEcho(type: 'play' | 'pause' | 'seek'): boolean {
    if (type === 'play' && suppressPlayRef.current) {
      suppressPlayRef.current = false
      return true
    }
    if (type === 'pause' && suppressPauseRef.current) {
      suppressPauseRef.current = false
      return true
    }
    if (type === 'seek' && suppressSeekRef.current) {
      suppressSeekRef.current = false
      return true
    }
    return false
  }

  useEffect(() => {
    const video = media
    if (!video) return
    const follower = createPlaybackFollower(video, {
      suppress: armEcho,
      onBlocked: (blocked) => {
        setPlayBlocked(blocked)
        if (!blocked) {
          autoplayRecoveryRef.current = false
          return
        }

        // A remotely started YouTube iframe is often rejected when it tries
        // to autoplay with sound. Retry once muted after the rejected play
        // promise settles; calling resume inside onAutoplayBlocked itself is
        // too early because the follower still considers play in flight.
        if (!autoplayRecoveryRef.current && !video.muted) {
          autoplayRecoveryRef.current = true
          video.muted = true
          setMuted(true)
          window.setTimeout(() => {
            if (followerRef.current === follower) follower.resume()
          }, 0)
        }
      },
    })
    followerRef.current = follower
    // A media change creates a new video element; retain the latest room state.
    if (latestPlaybackRef.current) follower.apply(latestPlaybackRef.current)
    return () => {
      follower.dispose()
      followerRef.current = null
    }
  }, [media])

  useEffect(() => {
    setLoadError(null)
    setProgress({ currentTime: 0, duration: 0 })
    onProgress?.({ currentTime: 0, duration: 0 })
  }, [mediaUrl, onProgress])

  useEffect(() => {
    if (!initialPlayback || initialSnapshotRef.current === initialPlayback) return
    initialSnapshotRef.current = initialPlayback
    latestPlaybackRef.current = { ...initialPlayback }
    followerRef.current?.apply(latestPlaybackRef.current)
  }, [initialPlayback])

  useEffect(() => {
    if (!playerEvent || isPlaybackEventFromViewer(playerEvent, participantId, username)
      || (playerEvent.mediaId != null && playerEvent.mediaId !== mediaId)) return
    const previous = latestPlaybackRef.current
    const position = Number(playerEvent.position)
    switch (playerEvent.type) {
      case 'player_play':
      case 'player_pause':
      case 'player_sync':
      case 'player_seek': {
        const playing = playerEvent.type === 'player_play' ? true
          : playerEvent.type === 'player_pause' ? false
          : playerEvent.type === 'player_sync' ? playerEvent.playing === true
          : previous?.playing ?? false
        latestPlaybackRef.current = {
          position: Number.isFinite(position) ? position : previous?.position ?? 0,
          playing,
          sentAt: playerEvent.sentAt,
        }
        if (!playing) resumeAfterVisibilityRef.current = false
        followerRef.current?.apply(latestPlaybackRef.current)
        break
      }
    }
  }, [playerEvent, username, participantId, mediaId])

  useEffect(() => {
    if (mediaType !== 'youtube' && mediaType !== 'vimeo') return

    const handleVisibilityChange = () => {
      if (document.hidden) {
        resumeAfterVisibilityRef.current = latestPlaybackRef.current?.playing === true
        return
      }

      if (!latestPlaybackRef.current?.playing) {
        resumeAfterVisibilityRef.current = false
        return
      }
      if (!resumeAfterVisibilityRef.current && !videoRef.current?.paused) return
      resumeAfterVisibilityRef.current = false
      if (readOnly) followerRef.current?.resume()
      else if (videoRef.current?.paused) tryPlay(videoRef.current)
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [mediaType, readOnly])

  // Local keyboard controls must publish their events, just like native controls.
  function tryPlay(video: PlaybackMedia) {
    void video.play().catch(() => setPlayBlocked(true))
  }

  // ── Eventos locais ───────────────────────────────────────────
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (readOnly) {
      const enforceRoomPlayback = (type: 'play' | 'pause' | 'seek') => {
        if (type === 'play') resumeAfterVisibilityRef.current = false
        if (consumeEcho(type)) return
        if (latestPlaybackRef.current) followerRef.current?.apply(latestPlaybackRef.current)
      }
      const play = () => enforceRoomPlayback('play')
      const pause = () => enforceRoomPlayback('pause')
      const seek = () => enforceRoomPlayback('seek')
      video.addEventListener('play', play)
      video.addEventListener('pause', pause)
      video.addEventListener('seeked', seek)
      return () => {
        video.removeEventListener('play', play)
        video.removeEventListener('pause', pause)
        video.removeEventListener('seeked', seek)
      }
    }

    const sendLocal = (type: string) => {
      followerRef.current?.cancel()
      latestPlaybackRef.current = { position: video.currentTime, playing: !video.paused }
      send({ type, mediaId, position: video.currentTime, sentAt: Date.now() })
    }

    const handlePlay = () => {
      resumeAfterVisibilityRef.current = false
      if (consumeEcho('play')) return
      sendLocal('player_play')
    }
    const handlePause = () => {
      if ((mediaType === 'youtube' || mediaType === 'vimeo') && latestPlaybackRef.current?.playing && (document.hidden || resumeAfterVisibilityRef.current)) {
        // Some browsers pause embedded players when a tab is hidden.
        // Reassert playback while hidden and keep that interruption out of room state.
        if (document.hidden && !readOnly && video.paused) tryPlay(video)
        return
      }
      if (consumeEcho('pause')) return
      sendLocal('player_pause')
    }
    const handleSeek = () => {
      if (consumeEcho('seek')) return
      sendLocal('player_seek')
    }
    const handleEnded = () => {
      if (consumeEcho('pause')) return
      sendLocal('player_pause')
      if (isHost) onEnded?.()
    }

    video.addEventListener('play', handlePlay)
    video.addEventListener('pause', handlePause)
    video.addEventListener('seeked', handleSeek)
    video.addEventListener('ended', handleEnded)
    return () => {
      video.removeEventListener('play', handlePlay)
      video.removeEventListener('pause', handlePause)
      video.removeEventListener('seeked', handleSeek)
      video.removeEventListener('ended', handleEnded)
    }
  }, [send, media, readOnly, mediaId, mediaType, isHost, onEnded])

  // ── Heartbeat de posição ─────────────────────────────────────
  useEffect(() => {
    if (readOnly) return
    const interval = window.setInterval(() => {
      const video = videoRef.current
      if (!video || video.paused) return
      send({
        type: 'player_sync',
        mediaId,
        position: video.currentTime,
        playing: true,
        sentAt: Date.now(),
      })
    }, HEARTBEAT_MS)
    return () => window.clearInterval(interval)
  }, [send, readOnly, mediaId])

  // ── Progresso (barra da sala) ────────────────────────────────
  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    const publish = () => {
      const next = { currentTime: video.currentTime, duration: Number.isFinite(video.duration) ? video.duration : 0 }
      setProgress(next)
      onProgress?.(next)
    }

    let last = 0
    const handler = () => {
      const now = performance.now()
      if (now - last < PROGRESS_THROTTLE_MS) return
      last = now
      publish()
    }

    video.addEventListener('timeupdate', handler)
    video.addEventListener('loadedmetadata', publish)
    video.addEventListener('durationchange', publish)
    video.addEventListener('seeked', publish)
    publish()
    return () => {
      video.removeEventListener('timeupdate', handler)
      video.removeEventListener('loadedmetadata', publish)
      video.removeEventListener('durationchange', publish)
      video.removeEventListener('seeked', publish)
    }
  }, [onProgress, media])

  const duration = progress.duration
  const currentTime = progress.currentTime
  const referenceTime = isHost
    ? currentTime
    : referencePosition ?? roomPosition ?? currentTime
  const canSeek = !readOnly && duration > 0
  const percent = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0
  const referencePercent = duration > 0
    ? Math.min(100, Math.max(0, (referenceTime / duration) * 100))
    : null

  function seekTo(target: number) {
    const video = videoRef.current
    if (!video || !canSeek) return
    video.currentTime = Math.min(duration, Math.max(0, target))
  }

  function handleProgressKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!canSeek) return
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      seekTo(currentTime + (event.key === 'ArrowRight' ? KEY_SEEK_STEP : -KEY_SEEK_STEP))
    } else if (event.key === 'Home') {
      event.preventDefault()
      seekTo(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      seekTo(duration)
    }
  }

  const statusText = syncStatus === 'reconnecting'
    ? 'Reconectando'
    : syncStatus === 'loading' ? 'Carregando vídeo'
      : syncStatus === 'syncing' ? 'Sincronizando'
        : 'Sincronizado'
  const needsGuestPlayback = readOnly && playBlocked && latestPlaybackRef.current?.playing === true && !!media?.paused

  // ── Atalhos de teclado (modo cinema) ─────────────────────────
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const video = videoRef.current
      if (!video) return
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || (e.target as HTMLElement)?.closest('form') || (e.target as HTMLElement)?.getAttribute('role') === 'slider') return

      switch (e.key) {
        case ' ': {
          e.preventDefault()
          if (readOnly) return
          if (video.paused) {
            tryPlay(video)
          } else {
            video.pause()
          }
          break
        }
        case 'f':
        case 'F': {
          e.preventDefault()
          const wrap = wrapRef.current
          if (!wrap) return
          if (document.fullscreenElement) {
            document.exitFullscreen?.()
          } else {
            wrap.requestFullscreen?.()
          }
          break
        }
        case 'm':
        case 'M': {
          e.preventDefault()
          toggleMute()
          break
        }
        case 'ArrowLeft': {
          e.preventDefault()
          if (readOnly) return
          video.currentTime = Math.max(0, video.currentTime - KEY_SEEK_STEP)
          break
        }
        case 'ArrowRight': {
          e.preventDefault()
          if (readOnly) return
          video.currentTime = Math.min(video.duration || 0, video.currentTime + KEY_SEEK_STEP)
          break
        }
      }
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [readOnly])

  function toggleMute() {
    const video = videoRef.current
    if (!video) return
    const next = !video.muted
    video.muted = next
    setMuted(next)
  }

  function handleSourceError() {
    setLoadError(mediaType === 'google_drive'
      ? 'Não foi possível reproduzir a cópia temporária deste vídeo. Tente novamente ou peça ao anfitrião para selecionar outro arquivo.'
      : mediaType === 'vimeo'
        ? 'Não foi possível carregar este vídeo do Vimeo. Verifique se ele permite incorporação e tente novamente.'
        : 'Não foi possível carregar o vídeo desta sala. Verifique se o link MP4 está acessível.')
  }

  return (
    <div
      ref={wrapRef}
      className={`relative flex w-full flex-col overflow-hidden rounded-2xl border border-fuchsia-300/35 bg-black shadow-[0_10px_40px_rgba(190,55,210,.13)] ${fillAvailableHeight ? 'lg:h-full' : ''}`}
    >
      <div className={`group relative aspect-video w-full ${mediaType === 'youtube' || mediaType === 'vimeo' ? 'min-h-[200px]' : ''} ${fillAvailableHeight ? 'lg:flex-auto' : ''}`}>
      {mediaType === 'google_drive' && !effectiveMediaUrl ? (
        <div role="status" className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center text-sm text-white/65">
          <span className="h-8 w-8 rounded-full border-2 border-fuchsia-300/25 border-t-fuchsia-300 animate-spin" />
          <span className="font-semibold text-white/85">{driveImportStatus?.status === 'importing' ? 'Preparando vídeo para a sala' : 'Aguardando preparação do vídeo'}</span>
          <span>{driveImportStatus?.progress_percent != null ? `${driveImportStatus.progress_percent}% concluído` : 'A sala já está pronta. O player aparecerá assim que a cópia temporária for validada.'}</span>
        </div>
      ) : !effectiveMediaUrl ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-6 text-center text-sm text-white/55">
          <span className="font-medium text-white/75">Nenhum vídeo selecionado</span>
          <span>{mediaType === 'vimeo' ? 'Adicione um link do Vimeo na fila abaixo do player para começar a sessão.' : mediaType === 'youtube' ? 'Cole um link do YouTube na fila abaixo do player para começar a sessão.' : 'Adicione um vídeo à fila abaixo do player para começar a sessão.'}</span>
        </div>
      ) : mediaType === 'youtube' && youtubeVideoId ? (
        <YouTubeEmbed key={`${youtubeVideoId}:${retryCount}`} videoId={youtubeVideoId} readOnly={readOnly} autoplayMuted={shouldMuteForAutoplay(isHost, initialPlayback?.playing === true)} onReady={attachMedia} onError={setLoadError} />
      ) : mediaType === 'vimeo' && mediaUrl && parseVimeoUrl(mediaUrl) ? (
        <VimeoEmbed key={`${mediaUrl}:${retryCount}`} video={parseVimeoUrl(mediaUrl)!} readOnly={readOnly} onReady={attachMedia} onError={setLoadError} />
      ) : (
        <video
          key={`${mediaUrl}:${retryCount}`}
          ref={attachMedia}
          src={effectiveMediaUrl ?? undefined}
          controls={!readOnly}
          muted={muted}
          playsInline
          preload="auto"
          onError={handleSourceError}
          className="h-full w-full object-contain"
        />
      )}
      {effectiveMediaUrl && !loadError && <VideoReactions
        reactions={reactions}
        hidden={reactionsHidden}
        onReact={onReact ?? (() => undefined)}
        enabled={reactionsEnabled}
      />}
      {needsGuestPlayback && !loadError && (
        <button
          type="button"
          onClick={() => followerRef.current?.resume()}
          className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/35 text-center backdrop-blur-[2px] transition hover:bg-black/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fuchsia-300"
          aria-label="Iniciar o vídeo neste dispositivo"
        >
          <span className="flex h-16 w-16 items-center justify-center rounded-full border border-white/25 bg-party-gradient shadow-[0_0_35px_rgba(217,70,239,.35)]">
            <Play className="ml-1 h-7 w-7 text-white" fill="currentColor" />
          </span>
          <span className="rounded-xl border border-white/15 bg-black/65 px-4 py-2.5 shadow-lg backdrop-blur-xl">
            <span className="block text-sm font-semibold text-white">Iniciar reprodução neste dispositivo</span>
            <span className="mt-1 block text-xs text-white/65">O navegador precisa da sua interação para liberar vídeo e áudio</span>
          </span>
        </button>
      )}
      </div>

      {effectiveMediaUrl && !loadError && (
        <div className="order-first shrink-0 border-b border-white/10 bg-white/[0.025] px-3 py-3 sm:px-4">
          <div className="mb-2 flex min-w-0 items-center gap-2 text-[11px] text-white/80 sm:text-xs">
            <span className="shrink-0 tabular-nums" aria-label="Tempo decorrido e duração">
              {formatTime(currentTime)} / {duration > 0 ? formatTime(duration) : '--:--'}
            </span>
            <span role="status" className="min-w-0 flex-1 truncate text-right">
              {syncStatus === 'syncing' && <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-300 align-middle" />}
              {statusText} · {referenceLabel} {formatTime(referenceTime)}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={onToggleReactions}
                aria-label={reactionsHidden ? 'Mostrar reações' : 'Ocultar reações'}
                aria-pressed={reactionsHidden}
                title={reactionsHidden ? 'Mostrar reações' : 'Ocultar reações'}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-black/35 text-white/85 transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300"
              >
                {reactionsHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Ativar som' : 'Silenciar'}
                title={muted ? 'Ativar som (M)' : 'Silenciar (M)'}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-black/35 text-white/85 transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div
            role="slider"
            aria-label="Posição do vídeo"
            aria-valuemin={0}
            aria-valuemax={duration > 0 ? duration : undefined}
            aria-valuenow={duration > 0 ? Math.min(currentTime, duration) : 0}
            aria-valuetext={`${formatTime(currentTime)} de ${duration > 0 ? formatTime(duration) : 'duração desconhecida'}`}
            aria-disabled={!canSeek}
            tabIndex={canSeek ? 0 : -1}
            onClick={(event) => {
              if (!canSeek || duration <= 0) return
              const rect = event.currentTarget.getBoundingClientRect()
              seekTo(((event.clientX - rect.left) / rect.width) * duration)
            }}
            onKeyDown={handleProgressKeyDown}
            className={`group relative h-2 rounded-full bg-white/25 outline-none ${canSeek ? 'cursor-pointer focus-visible:ring-2 focus-visible:ring-fuchsia-300' : 'cursor-default'}`}
          >
            <div className="absolute inset-y-0 left-0 rounded-full bg-party-gradient" style={{ width: `${percent}%` }} />
            {referencePercent !== null && (
              <span
                aria-hidden="true"
                title={`${referenceLabel}: ${formatTime(referenceTime)}`}
                className="absolute -top-0.5 h-3 w-1 -translate-x-1/2 rounded-full bg-amber-300 shadow"
                style={{ left: `${referencePercent}%` }}
              />
            )}
            {canSeek && <span className="absolute -top-1 left-0 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-white bg-fuchsia-400 opacity-0 shadow transition group-hover:opacity-100 group-focus-visible:opacity-100" style={{ left: `${percent}%` }} />}
          </div>
        </div>
      )}

      {loadError && <div role="alert" className="flex flex-col items-center gap-2 border-t border-red-300/20 bg-red-300/5 px-4 py-3 text-center text-xs text-red-200">
        <p>{loadError}</p>
        <button type="button" onClick={() => { setLoadError(null); setPlayBlocked(false); setRetryCount((value) => value + 1) }} className="rounded-lg border border-white/15 px-3 py-1.5 text-white/80 hover:bg-white/10">Tentar novamente</button>
      </div>}

      {playBlocked && !loadError && !readOnly && (
        <div className="flex items-center justify-center border-t border-white/10 p-3">
          <button
            className="btn-primary"
            onClick={() => {
              followerRef.current?.resume()
              if (!readOnly && !latestPlaybackRef.current?.playing && videoRef.current) {
                tryPlay(videoRef.current)
              }
            }}
          >
            Clique para liberar a reprodução
          </button>
        </div>
      )}
    </div>
  )
}
