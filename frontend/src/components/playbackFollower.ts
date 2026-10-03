export interface PlaybackSnapshot {
  position: number
  playing: boolean
  sentAt?: number
}

interface FollowerCallbacks {
  suppress: (type: 'play' | 'pause' | 'seek') => void
  onBlocked: (blocked: boolean) => void
}

export interface PlaybackMedia extends EventTarget {
  currentTime: number
  readonly duration: number
  readonly paused: boolean
  readonly readyState: number
  muted: boolean
  play(): Promise<void>
  pause(): void
}

// Retains the latest room state while metadata loads. Heartbeats include
// play/pause, so they also recover a missed play or a replaced video element.
export function createPlaybackFollower(video: PlaybackMedia, callbacks: FollowerCallbacks) {
  let state: PlaybackSnapshot | null = null
  let receivedAt = 0
  let disposed = false
  let playingPromise = false
  let generation = 0
  let retry: ReturnType<typeof setTimeout> | undefined
  let attempts = 0
  let blocked = false

  function stopRetry() {
    clearTimeout(retry)
    retry = undefined
    generation++
    attempts = 0
  }

  function flush() {
    if (disposed || !state || video.readyState < 1) return
    const elapsed = state.playing ? Math.max(0, (Date.now() - receivedAt) / 1000) : 0
    const position = Math.max(0, state.position + elapsed)
    const target = Number.isFinite(video.duration) ? Math.min(position, video.duration) : position
    if (Math.abs(video.currentTime - target) > 1) {
      callbacks.suppress('seek')
      video.currentTime = target
    }
    if (!state.playing) {
      if (!video.paused) {
        callbacks.suppress('pause')
        video.pause()
      }
      return
    }
    if (!video.paused || playingPromise || blocked || retry !== undefined) return
    callbacks.suppress('play')
    playingPromise = true
    const requestGeneration = generation
    void video.play().then(() => {
      if (!disposed && requestGeneration === generation) callbacks.onBlocked(false)
    }).catch((error: unknown) => {
      if (disposed || requestGeneration !== generation || !state?.playing) return
      if (error instanceof Error && error.name === 'NotAllowedError') {
        blocked = true
        callbacks.onBlocked(true)
      } else if (attempts++ < 6) {
        retry = setTimeout(() => {
          retry = undefined
          flush()
        }, 350)
      } else {
        blocked = true
        callbacks.onBlocked(true)
      }
    }).finally(() => {
      playingPromise = false
      if (!disposed && requestGeneration !== generation) flush()
    })
  }

  video.addEventListener('loadedmetadata', flush)
  video.addEventListener('canplay', flush)

  return {
    apply(next: PlaybackSnapshot) {
      if (!next.playing || state?.playing !== next.playing) stopRetry()
      if (!next.playing) {
        blocked = false
        callbacks.onBlocked(false)
      }
      // Cap transit correction so different client clocks cannot seek to the end.
      const transit = next.playing && next.sentAt
        ? Math.max(0, Math.min(5, (Date.now() - next.sentAt) / 1000)) : 0
      state = { ...next, position: (Number.isFinite(next.position) ? next.position : 0) + transit }
      receivedAt = Date.now()
      flush()
    },
    // Called only from a user gesture; resumes this viewer without sending
    // a room control event or changing the room's paused state.
    resume() {
      stopRetry()
      blocked = false
      attempts = 0
      callbacks.onBlocked(false)
      flush()
    },
    cancel() {
      state = null
      stopRetry()
    },
    dispose() {
      disposed = true
      stopRetry()
      video.removeEventListener('loadedmetadata', flush)
      video.removeEventListener('canplay', flush)
    },
  }
}
