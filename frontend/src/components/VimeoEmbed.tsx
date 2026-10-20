import { useEffect, useRef } from 'react'
import { VimeoMedia, type VimeoPlayerApi, type VimeoVideoReference } from './vimeoMedia'
import type { PlaybackMedia } from './playbackFollower'

interface VimeoSdk {
  Player: new (element: HTMLElement, options: Record<string, unknown>) => VimeoPlayerApi & { ready(): Promise<void>; element: HTMLIFrameElement }
}

declare global {
  interface Window { Vimeo?: VimeoSdk }
}

let sdkPromise: Promise<VimeoSdk> | null = null

function loadVimeoSdk(): Promise<VimeoSdk> {
  if (window.Vimeo?.Player) return Promise.resolve(window.Vimeo)
  if (sdkPromise) return sdkPromise
  sdkPromise = new Promise<VimeoSdk>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-loveparty-vimeo-sdk]')
    const script = existing ?? document.createElement('script')
    const timeout = window.setTimeout(() => fail(), 15000)
    const fail = () => {
      window.clearTimeout(timeout)
      script.removeEventListener('load', ready)
      script.removeEventListener('error', fail)
      if (!existing) script.remove()
      sdkPromise = null
      reject(new Error('Não foi possível conectar ao player do Vimeo. Verifique sua conexão e tente novamente.'))
    }
    const ready = () => {
      window.clearTimeout(timeout)
      if (window.Vimeo?.Player) resolve(window.Vimeo)
      else fail()
    }
    script.addEventListener('load', ready, { once: true })
    script.addEventListener('error', fail, { once: true })
    if (!existing) {
      script.src = 'https://player.vimeo.com/api/player.js'
      script.async = true
      script.dataset.lovepartyVimeoSdk = 'true'
      document.head.appendChild(script)
    } else if (window.Vimeo?.Player) ready()
  })
  return sdkPromise
}

interface Props {
  video: VimeoVideoReference
  readOnly: boolean
  onReady: (media: PlaybackMedia | null) => void
  onError: (message: string) => void
}

export default function VimeoEmbed({ video, readOnly, onReady, onError }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    let disposed = false
    let player: (VimeoPlayerApi & { ready(): Promise<void>; element: HTMLIFrameElement }) | null = null
    let media: VimeoMedia | null = null
    let providerError: (() => void) | null = null
    void loadVimeoSdk().then(async (sdk) => {
      if (disposed || !containerRef.current) return
      player = new sdk.Player(containerRef.current, {
        id: video.id,
        ...(video.hash ? { h: video.hash } : {}),
        controls: !readOnly,
        responsive: true,
        playsinline: true,
        dnt: true,
      })
      await player.ready()
      if (disposed || !player) return
      player.element.title = 'Vídeo do Vimeo na sala'
      player.element.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'
      player.element.referrerPolicy = 'strict-origin-when-cross-origin'
      media = new VimeoMedia(player)
      providerError = () => onError('O Vimeo não permitiu reproduzir este vídeo. Verifique se ele permite incorporação e tente outro link.')
      media.addEventListener('providererror', providerError)
      onReady(media)
    }).catch((error: unknown) => {
      if (!disposed) onError(error instanceof Error ? error.message : 'Não foi possível carregar o vídeo do Vimeo.')
    })
    return () => {
      disposed = true
      onReady(null)
      if (providerError) media?.removeEventListener('providererror', providerError)
      media?.dispose()
      if (!media) void player?.destroy().catch(() => undefined)
    }
  }, [video.id, video.hash, readOnly, onReady, onError])

  return <div ref={containerRef} className="h-full w-full [&_iframe]:h-full [&_iframe]:w-full" />
}
