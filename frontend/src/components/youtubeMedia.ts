import type { PlaybackMedia } from './playbackFollower'

export interface YouTubePlayer {
  getCurrentTime(): number
  getDuration(): number
  getPlayerState(): number
  isMuted(): boolean
  mute(): void
  unMute(): void
  setVolume(volume: number): void
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  cueVideoById(videoId: string): void
  getIframe(): HTMLIFrameElement
  destroy(): void
}

// Adapts the official iframe API to the same follower used by native video.
export class YouTubeMedia extends EventTarget implements PlaybackMedia {
  get readyState() {
    // The IFrame API fires onReady before the video is necessarily cued. A
    // seek issued in that window can be dropped, leaving a rejoined room black
    // until somebody starts playback. Treat CUED (5) as the first usable state.
    return [1, 2, 3, 5].includes(this.player.getPlayerState()) ? 4 : 0
  }
  private timer: ReturnType<typeof setInterval>
  private lastTime: number
  private lastSampleAt = Date.now()
  private lastMoving = false
  private stableState: number
  private ignoreSeekUntil = 0
  private pendingSeek: number | null = null
  private pausedSeekUntil = 0
  private cancelledPlayUntil = 0
  private metadataReady = false
  private disposed = false
  private pendingPlay: { promise: Promise<void>; resolve: () => void; reject: (error: Error) => void; timeout: ReturnType<typeof setTimeout> } | null = null

  constructor(private player: YouTubePlayer) {
    super()
    this.lastTime = player.getCurrentTime()
    this.stableState = player.getPlayerState() === 1 ? 1 : 2
    this.timer = setInterval(() => this.sample(), 400)
  }

  get currentTime() {
    const actual = this.player.getCurrentTime() || 0
    if (this.pendingSeek !== null) {
      if (Math.abs(actual - this.pendingSeek) < 1 || Date.now() >= this.ignoreSeekUntil) this.pendingSeek = null
      else return this.pendingSeek
    }
    return actual
  }
  set currentTime(value: number) {
    const wasPaused = this.paused
    this.ignoreSeekUntil = Date.now() + 2000
    this.pendingSeek = Math.max(0, value)
    if (wasPaused) this.pausedSeekUntil = this.ignoreSeekUntil
    this.player.seekTo(Math.max(0, value), true)
    if (wasPaused) this.player.pauseVideo()
    this.lastTime = Math.max(0, value)
    this.lastSampleAt = Date.now()
    this.dispatchEvent(new Event('seeked'))
  }
  get duration() { return this.player.getDuration() || Number.NaN }
  get paused() { return this.pendingPlay === null && ![1, 3].includes(this.player.getPlayerState()) }
  get muted() { return this.player.isMuted() }
  set muted(value: boolean) { if (value) this.player.mute(); else this.player.unMute() }

  play(): Promise<void> {
    if (this.disposed) return Promise.reject(new DOMException('Player encerrado', 'AbortError'))
    if (this.player.getPlayerState() === 1) return Promise.resolve()
    if (this.pendingPlay) return this.pendingPlay.promise
    this.pausedSeekUntil = 0
    this.cancelledPlayUntil = 0
    let resolve!: () => void
    let reject!: (error: Error) => void
    const promise = new Promise<void>((ok, fail) => { resolve = ok; reject = fail })
    const timeout = setTimeout(() => this.finishPlay(new DOMException('O vídeo ainda está carregando', 'AbortError')), 6000)
    this.pendingPlay = { promise, resolve, reject, timeout }
    this.player.playVideo()
    return promise
  }

  pause() {
    if (this.pendingPlay) {
      this.cancelledPlayUntil = Date.now() + 2000
      this.finishPlay(new DOMException('A sala pausou a reprodução', 'AbortError'))
    }
    this.player.pauseVideo()
  }

  onStateChange(state: number) {
    if (this.disposed) return
    if (state === 5) {
      this.dispatchEvent(new Event('loadedmetadata'))
      this.dispatchEvent(new Event('canplay'))
    }
    if (state === 1 && Date.now() < Math.max(this.pausedSeekUntil, this.cancelledPlayUntil)) {
      this.player.pauseVideo()
      return
    }
    if (state === 1) this.finishPlay()
    if ([0, 1, 2].includes(state)) {
      const stable = state === 1 ? 1 : 2
      if (stable !== this.stableState) {
        this.stableState = stable
        if (state !== 0) this.dispatchEvent(new Event(stable === 1 ? 'play' : 'pause'))
      }
      if (state === 0) this.dispatchEvent(new Event('ended'))
    }
    this.dispatchEvent(new Event('timeupdate'))
  }

  onAutoplayBlocked() {
    if (this.disposed) return
    this.finishPlay(new DOMException('Clique para liberar a reprodução', 'NotAllowedError'))
    this.dispatchEvent(new Event('autoplayblocked'))
  }

  sample() {
    if (this.disposed) return
    const now = Date.now()
    const current = this.currentTime
    const expected = this.lastTime + (this.lastMoving ? Math.max(0, now - this.lastSampleAt) / 1000 : 0)
    if (now >= this.ignoreSeekUntil && Math.abs(current - expected) > 1.5) {
      this.dispatchEvent(new Event('seeked'))
    }
    this.lastTime = current
    this.lastSampleAt = now
    this.lastMoving = this.player.getPlayerState() === 1
    if (!this.metadataReady && Number.isFinite(this.duration)) {
      this.metadataReady = true
      this.dispatchEvent(new Event('loadedmetadata'))
    }
    this.dispatchEvent(new Event('timeupdate'))
  }

  private finishPlay(error?: Error) {
    const pending = this.pendingPlay
    if (!pending) return
    this.pendingPlay = null
    clearTimeout(pending.timeout)
    if (error) pending.reject(error); else pending.resolve()
  }

  dispose() {
    this.disposed = true
    clearInterval(this.timer)
    this.finishPlay(new DOMException('Player encerrado', 'AbortError'))
  }
}
