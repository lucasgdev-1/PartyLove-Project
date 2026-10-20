export type MediaFilter = 'all' | 'youtube' | 'mp4' | 'vimeo'
export type PublicRoomMediaProvider = 'youtube' | 'mp4' | 'google_drive' | 'vimeo' | null
export interface PublicRoomFilterItem {
  code: string
  name: string
  host_name: string
  media_title: string | null
  media_provider: PublicRoomMediaProvider
  online_count: number
  is_playing: boolean
  created_at: string
}

export function matchesMediaFilter(provider: PublicRoomMediaProvider, filter: MediaFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'mp4') return provider === 'mp4' || provider === 'google_drive'
  return provider === filter
}

export function filterAndSortPublicRooms<T extends PublicRoomFilterItem>(
  rooms: T[],
  options: { filter: MediaFilter; query: string; onlyPlaying: boolean; order: 'activity' | 'recent' },
): T[] {
  const normalizedQuery = options.query.trim().toLocaleLowerCase('pt-BR')
  return rooms.filter((room) => {
    if (!matchesMediaFilter(room.media_provider, options.filter)) return false
    if (options.onlyPlaying && !room.is_playing) return false
    return !normalizedQuery || [room.name, room.media_title ?? '', room.host_name]
      .some((value) => value.toLocaleLowerCase('pt-BR').includes(normalizedQuery))
  }).sort((a, b) => options.order === 'activity'
    ? Number(b.is_playing) - Number(a.is_playing) || b.online_count - a.online_count || b.created_at.localeCompare(a.created_at)
    : b.created_at.localeCompare(a.created_at))
}
