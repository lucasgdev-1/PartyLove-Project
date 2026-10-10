interface PlaybackEventIdentity {
  actorId?: unknown
  username?: unknown
}

export function isPlaybackEventFromViewer(
  event: PlaybackEventIdentity,
  participantId?: string,
  username?: string,
): boolean {
  // The server-verified actor id is authoritative when present. Only old
  // servers without that field need the display-name fallback.
  if (typeof event.actorId === 'string') {
    return Boolean(participantId && event.actorId === participantId)
  }
  return typeof event.username === 'string' && event.username === username
}
