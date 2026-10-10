import { useEffect, useRef } from 'react'
import type { PlaybackMedia } from './playbackFollower'
import { cueYouTubeFrame, prepareYouTubePlayer, YouTubeMedia, type YouTubePlayer } from './youtubeMedia'

interface YouTubeApi {
  Player: new (element: HTMLElement, options: {
    width: string
    height: string
    videoId: string
    playerVars: Record<string, number | string>
    events: {
      onReady: (event: { target: YouTubePlayer }) => void
      onStateChange: (event: { data: number }) => void
      onError: (event: { data: number }) => void
      onAutoplayBlocked: () => void
    }
  }) => YouTubePlayer
}

const youtubeWindow = window as typeof window & { YT?: YouTubeApi; onYouTubeIframeAPIReady?: () => void }
let apiPromise: Promise<YouTubeApi> | null = null

function loadYouTubeApi(): Promise<YouTubeApi> {
  if (youtubeWindow.YT?.Player) return Promise.resolve(youtubeWindow.YT)
  if (apiPromise) return apiPromise
  apiPromise = new Promise<YouTubeApi>((resolve, reject) => {
    const script = document.createElement('script')
    const previousReady = youtubeWindow.onYouTubeIframeAPIReady
    const timeout = setTimeout(() => fail(), 15000)
    function fail() {
      clearTimeout(timeout)
      script.remove()
      youtubeWindow.onYouTubeIframeAPIReady = previousReady
      apiPromise = null
      reject(new Error('Não foi possível conectar ao YouTube. Verifique sua conexão e tente novamente.'))
    }
    youtubeWindow.onYouTubeIframeAPIReady = () => {
      clearTimeout(timeout)
      try { previousReady?.() } finally {
        if (youtubeWindow.YT?.Player) resolve(youtubeWindow.YT)
        else fail()
      }
    }
    script.src = 'https://www.youtube.com/iframe_api'
    script.async = true
    script.onerror = fail
    document.head.appendChild(script)
  })
  return apiPromise
}

function errorMessage(code: number) {
  if (code === 100) return 'Este vídeo foi removido, é privado ou não está disponível no YouTube.'
  if (code === 101 || code === 150) return 'O dono deste vídeo não permite reprodução em outros sites. Escolha outro vídeo do YouTube.'
  if (code === 153) return 'O YouTube não conseguiu identificar esta página. Verifique se o navegador ou uma extensão está bloqueando a identificação do site.'
  return 'Não foi possível reproduzir este vídeo do YouTube. Tente outro vídeo ou carregue novamente.'
}

interface Props {
  videoId: string
  readOnly: boolean
  autoplayMuted: boolean
  onReady: (media: PlaybackMedia | null) => void
  onError: (message: string) => void
}

export default function YouTubeEmbed({ videoId, readOnly, autoplayMuted, onReady, onError }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const autoplayMutedRef = useRef(autoplayMuted)
  autoplayMutedRef.current = autoplayMuted
  useEffect(() => {
    let disposed = false
    let player: YouTubePlayer | null = null
    let mount: HTMLDivElement | null = null
    let media: YouTubeMedia | null = null
    let ready = false
    const readyTimeout = setTimeout(() => {
      if (!disposed && !ready) onError('O player do YouTube demorou para carregar. Verifique sua conexão e tente novamente.')
    }, 25000)
    void loadYouTubeApi().then((api) => {
      if (disposed || !containerRef.current) return
      mount = document.createElement('div')
      containerRef.current.appendChild(mount)
      player = new api.Player(mount, {
        width: '100%', height: '100%', videoId,
        playerVars: { autoplay: 0, playsinline: 1, controls: readOnly ? 0 : 1, disablekb: 1, origin: window.location.origin, rel: 0 },
        events: {
          onReady: ({ target }) => {
            if (disposed) return
            ready = true
            clearTimeout(readyTimeout)
            const iframe = target.getIframe()
            iframe.title = 'Vídeo do YouTube na sala'
            iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'
            iframe.referrerPolicy = 'strict-origin-when-cross-origin'
            // Prepare the paused frame before handing the media to Player; a
            // reloaded paused room otherwise can remain UNSTARTED and black.
            cueYouTubeFrame(target, videoId)
            prepareYouTubePlayer(target, autoplayMutedRef.current)
            media = new YouTubeMedia(target)
            onReady(media)
          },
          onStateChange: ({ data }) => media?.onStateChange(data),
          onAutoplayBlocked: () => media?.onAutoplayBlocked(),
          onError: ({ data }) => { if (!disposed) { clearTimeout(readyTimeout); onError(errorMessage(data)) } },
        },
      })
    }).catch((error: unknown) => {
      if (!disposed) { clearTimeout(readyTimeout); onError(error instanceof Error ? error.message : 'Falha ao carregar o YouTube.') }
    })
    return () => {
      disposed = true
      clearTimeout(readyTimeout)
      onReady(null)
      media?.dispose()
      player?.destroy()
      mount?.remove()
    }
  }, [videoId, readOnly, onReady, onError])
  return <div ref={containerRef} className={`h-full w-full ${readOnly ? 'pointer-events-none' : ''}`} />
}
