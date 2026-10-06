export interface PlaybackClock {
  position: number
  playing: boolean
  role?: string
  receivedAt: number
}

export function playbackClock(snapshot: any, receivedAt = Date.now()): PlaybackClock {
  return {
    position: Number.isFinite(snapshot.position) ? Math.max(0, snapshot.position) : 0,
    playing: snapshot.playing === true,
    role: snapshot.role,
    receivedAt,
  }
}

export function playbackClockFromEvent(
  message: any,
  previous: PlaybackClock | null,
  receivedAt = Date.now(),
): PlaybackClock {
  const position = Number(message.position)
  const playing = message.type === 'player_play' ? true
    : message.type === 'player_pause' ? false
    : message.type === 'player_sync' ? message.playing === true
    : previous?.playing ?? false

  return playbackClock({
    position: Number.isFinite(position) ? position : previous?.position ?? 0,
    playing,
    role: message.role,
  }, receivedAt)
}

export function clockPosition(clock: PlaybackClock | null, now = Date.now()): number | null {
  if (!clock) return null
  return clock.position + (clock.playing ? Math.max(0, now - clock.receivedAt) / 1000 : 0)
}
