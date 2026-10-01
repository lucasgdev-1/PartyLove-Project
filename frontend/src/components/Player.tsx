import { useEffect, useRef, useState } from 'react'

const SOURCES = [
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
  'https://www.w3schools.com/html/mov_bbb.mp4',
]

const SEEK_TOLERANCE = 1.0
const HEARTBEAT_MS = 2000
const RESTORE_ASSERT_MS = 5000
const ECHO_CLEAR_MS = 1000

interface PlayerProps {
  send: (payload: Record<string, unknown>) => void
  playerEvent: any
  username: string
  roomCode?: string
  initialPlayback?: { position: number; playing: boolean } | null
  readOnly?: boolean
}

export default function Player({
  send,
  playerEvent,
  username,
  initialPlayback,
  readOnly = false,
}: PlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [sourceIndex, setSourceIndex] = useState(0)
  const [loadError, setLoadError] = useState(false)

  const restoredForRef = useRef<HTMLVideoElement | null>(null)
  const userInteractedRef = useRef(false)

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

  function tryPlay(video: HTMLVideoElement) {
    video.play().catch(() => {
      window.setTimeout(() => video.play().catch(() => {}), 400)
    })
  }

  // ── Eventos remotos ──────────────────────────────────────────
  function applyRemote(event: any) {
    const video = videoRef.current
    if (!video || !event) return
    if (event.username === username) return

    switch (event.type) {
      case 'player_play': {
        const offset = event.sentAt ? (Date.now() - event.sentAt) / 1000 : 0
        const target = (event.position ?? 0) + offset
        if (Math.abs(video.currentTime - target) > SEEK_TOLERANCE) {
          armEcho('seek')
          video.currentTime = target
        }
        armEcho('play')
        tryPlay(video)
        break
      }
      case 'player_pause': {
        armEcho('pause')
        video.pause()
        break
      }
      case 'player_seek': {
        const target = event.position ?? 0
        if (Math.abs(video.currentTime - target) > SEEK_TOLERANCE) {
          armEcho('seek')
          video.currentTime = target
        }
        break
      }
      case 'player_sync': {
        if (video.paused) return
        if (event.playing !== true) return
        const target = event.position ?? 0
        if (Math.abs(video.currentTime - target) > SEEK_TOLERANCE) {
          armEcho('seek')
          video.currentTime = target
        }
        break
      }
    }
  }

  useEffect(() => {
    applyRemote(playerEvent)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerEvent])

  // ── Restauração do estado da SESSÃO (backend) ────────────────
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (!initialPlayback) return
    if (restoredForRef.current === video) return
    restoredForRef.current = video

    const target = Number(initialPlayback.position) || 0
    const playing = initialPlayback.playing === true

    console.log('[DEBUG] Restaurando:', target, 's, playing =', playing)

    const applyRestore = () => {
      if (target > 0) {
        armEcho('seek')
        video.currentTime = target
        console.log(
          `[DEBUG] Restaurado em ${target.toFixed(1)}s — ${
            playing ? 'tentando tocar' : 'pausado'
          }`,
        )
      } else {
        console.log('[DEBUG] Sem posição salva — início (0:00)')
      }
      if (playing) {
        armEcho('play')
        tryPlay(video)
      }
    }

    if (video.readyState >= 1) applyRestore()
    else video.addEventListener('loadedmetadata', applyRestore, { once: true })
  }, [initialPlayback])

  // Rede de segurança: re-assegura a posição por alguns segundos após o F5
  useEffect(() => {
    const video = videoRef.current
    if (!video || !initialPlayback) return
    const target = Number(initialPlayback.position) || 0
    if (target <= 0) return

    const startedAt = Date.now()
    const interval = window.setInterval(() => {
      const v = videoRef.current
      if (!v) return
      if (userInteractedRef.current) {
        window.clearInterval(interval)
        return
      }
      if (Date.now() - startedAt > RESTORE_ASSERT_MS) {
        window.clearInterval(interval)
        return
      }
      if (Math.abs(v.currentTime - target) > SEEK_TOLERANCE) {
        armEcho('seek')
        v.currentTime = target
      }
    }, 500)
    return () => window.clearInterval(interval)
  }, [initialPlayback])

  // ── Eventos locais ───────────────────────────────────────────
  // Em modo somente-assistir (readOnly), o convidado NÃO envia
  // play/pause/seek — ele apenas recebe e segue o que o host faz.
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (readOnly) return

    const sendLocal = (type: string) => {
      send({ type, position: video.currentTime, sentAt: Date.now() })
    }

    const handlePlay = () => {
      if (consumeEcho('play')) return
      userInteractedRef.current = true
      sendLocal('player_play')
    }
    const handlePause = () => {
      if (consumeEcho('pause')) return
      userInteractedRef.current = true
      sendLocal('player_pause')
    }
    const handleSeek = () => {
      if (consumeEcho('seek')) return
      userInteractedRef.current = true
      sendLocal('player_seek')
    }

    video.addEventListener('play', handlePlay)
    video.addEventListener('pause', handlePause)
    video.addEventListener('seeked', handleSeek)
    return () => {
      video.removeEventListener('play', handlePlay)
      video.removeEventListener('pause', handlePause)
      video.removeEventListener('seeked', handleSeek)
    }
  }, [send, sourceIndex, readOnly])

  // ── Heartbeat: só de quem está tocando (convidado não envia) ─
  useEffect(() => {
    if (readOnly) return
    const interval = window.setInterval(() => {
      const video = videoRef.current
      if (!video || video.paused) return
      send({
        type: 'player_sync',
        position: video.currentTime,
        playing: true,
        sentAt: Date.now(),
      })
    }, HEARTBEAT_MS)
    return () => window.clearInterval(interval)
  }, [send, readOnly])

  function handleSourceError() {
    if (sourceIndex < SOURCES.length - 1) {
      setSourceIndex((i) => i + 1)
    } else {
      setLoadError(true)
    }
  }

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-black">
      {loadError ? (
        <div className="flex h-full w-full items-center justify-center text-sm text-white/60">
          Não foi possível carregar o vídeo de exemplo.
        </div>
      ) : (
        <video
          key={sourceIndex}
          ref={videoRef}
          src={SOURCES[sourceIndex]}
          controls={!readOnly}
          playsInline
          onError={handleSourceError}
          className="h-full w-full"
        />
      )}
    </div>
  )
}