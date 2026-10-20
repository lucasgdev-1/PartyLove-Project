import type { PlaybackMedia } from './playbackFollower'

export interface VimeoVideoReference {
  id: number
  hash?: string
  canonicalUrl: string
}

/** Accepts regular and unlisted Vimeo video URLs, but never channels or live streams. */
export function parseVimeoUrl(value: string): VimeoVideoReference | null {
  if (!value || value.length > 500) return null
  try {
    const url = new URL(value.trim())
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    if (!['vimeo.com', 'player.vimeo.com'].includes(host) || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || (url.port && !['80', '443'].includes(url.port))) return null
    const parts = url.pathname.split('/').filter(Boolean)
    let idPart: string | undefined
    let hash: string | undefined
    if (host === 'player.vimeo.com' && parts[0] === 'video') {
      idPart = parts[1]
      hash = url.searchParams.get('h') || undefined
    } else if (host === 'vimeo.com') {
      idPart = parts[0]
      if (parts.length === 2 && /^[a-z\d]{8,64}$/i.test(parts[1])) hash = parts[1]
      else if (parts.length !== 1) return null
      hash ??= url.searchParams.get('h') || undefined
    }
    if (!idPart || !/^\d{1,20}$/.test(idPart) || (hash && !/^[a-z\d]{8,64}$/i.test(hash))) return null
    const id = Number(idPart)
    if (!Number.isSafeInteger(id) || id < 1) return null
    const canonicalUrl = `https://vimeo.com/${id}${hash ? `/${hash}` : ''}`
    return { id, ...(hash ? { hash } : {}), canonicalUrl }
  } catch {
    return null
  }
}

export interface VimeoPlayerApi {
  getCurrentTime(): Promise<number>
  getDuration(): Promise<number>
  getPaused(): Promise<boolean>
  getVolume(): Promise<number>
  setCurrentTime(seconds: number): Promise<{ seconds: number }>
  setVolume(volume: number): Promise<number>
  play(): Promise<void>
  pause(): Promise<void>
  on(event: string, callback: (data?: unknown) => void): void
  off(event: string, callback?: (data?: unknown) => void): void
  destroy(): Promise<void>
}

/** Adapts the official Vimeo Player SDK to the room's shared PlaybackMedia contract. */
export class VimeoMedia extends EventTarget implements PlaybackMedia {
  private ready = false
  private isPlaying = false
  private isBuffering = false
  private isMuted = false
  private lastVolume = 0.5
  private time = 0
  private length = Number.NaN
  private disposed = false
  private readonly handlers = new Map<string, (data?: unknown) => void>()

  constructor(private readonly player: VimeoPlayerApi) {
    super()
    this.listen('loaded', () => { void this.updateMetadata() })
    this.listen('timeupdate', (data) => {
      const seconds = (data as { seconds?: number } | undefined)?.seconds
      if (Number.isFinite(seconds)) this.time = seconds as number
      this.dispatchEvent(new Event('timeupdate'))
    })
    this.listen('play', () => { this.isPlaying = true; this.isBuffering = false; this.dispatchEvent(new Event('play')) })
    this.listen('pause', () => { this.isPlaying = false; this.isBuffering = false; this.dispatchEvent(new Event('pause')) })
    this.listen('bufferstart', () => { this.isBuffering = true; this.dispatchEvent(new Event('timeupdate')) })
    this.listen('bufferend', () => { this.isBuffering = false; this.dispatchEvent(new Event('canplay')) })
    this.listen('seeking', () => this.dispatchEvent(new Event('seeking')))
    this.listen('seeked', () => this.dispatchEvent(new Event('seeked')))
    this.listen('ended', () => { this.isPlaying = false; this.dispatchEvent(new Event('ended')) })
    this.listen('error', () => this.dispatchEvent(new Event('providererror')))
    void this.updateMetadata()
  }

  get readyState() { return this.ready ? 4 : 0 }
  get playing() { return this.isPlaying }
  get buffering() { return this.isBuffering }
  get currentTime() { return this.time }
  set currentTime(value: number) {
    const next = Math.max(0, value)
    this.time = next
    void this.player.setCurrentTime(next).catch(() => undefined)
    this.dispatchEvent(new Event('seeked'))
  }
  get duration() { return this.length }
  get paused() { return !this.isPlaying }
  get muted() { return this.isMuted }
  set muted(value: boolean) {
    if (value === this.isMuted) return
    this.isMuted = value
    const volume = value ? 0 : this.lastVolume
    void this.player.setVolume(volume).catch(() => undefined)
  }

  play() { return this.disposed ? Promise.reject(new DOMException('Player encerrado', 'AbortError')) : this.player.play() }
  pause() { this.isPlaying = false; void this.player.pause().catch(() => undefined) }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    for (const [event, callback] of this.handlers) this.player.off(event, callback)
    this.handlers.clear()
    void this.player.destroy().catch(() => undefined)
  }

  private listen(event: string, callback: (data?: unknown) => void) {
    this.handlers.set(event, callback)
    this.player.on(event, callback)
  }

  private async updateMetadata() {
    try {
      const [time, duration, volume, paused] = await Promise.all([this.player.getCurrentTime(), this.player.getDuration(), this.player.getVolume(), this.player.getPaused()])
      if (this.disposed) return
      this.time = time
      this.length = duration
      this.isPlaying = !paused
      this.ready = Number.isFinite(duration) && duration > 0
      this.lastVolume = volume > 0 ? volume : this.lastVolume
      this.dispatchEvent(new Event('loadedmetadata'))
      this.dispatchEvent(new Event('canplay'))
      this.dispatchEvent(new Event('timeupdate'))
    } catch { /* SDK emits its error event; room UI remains available for retry. */ }
  }
}
