export interface RecentRoom {
  code: string
  name: string
  visitedAt: string
}

const MAX_RECENT_ROOMS = 6
const STORAGE_PREFIX = 'loveparty_recent_rooms:'

function storageKey(account: string): string {
  return `${STORAGE_PREFIX}${account.trim().toLocaleLowerCase('pt-BR')}`
}

function normalizeRoom(value: unknown): RecentRoom | null {
  if (!value || typeof value !== 'object') return null
  const room = value as Partial<RecentRoom>
  const code = typeof room.code === 'string' ? room.code.trim().toUpperCase() : ''
  const name = typeof room.name === 'string' ? room.name.trim() : ''
  const visitedAt = typeof room.visitedAt === 'string' ? room.visitedAt : ''
  if (!/^[A-Z0-9]{1,8}$/.test(code) || !name || !Number.isFinite(Date.parse(visitedAt))) return null
  return { code, name: name.slice(0, 100), visitedAt }
}

export function getRecentRooms(account: string): RecentRoom[] {
  if (!account.trim()) return []
  try {
    const stored = localStorage.getItem(storageKey(account))
    if (!stored) return []
    const parsed: unknown = JSON.parse(stored)
    if (!Array.isArray(parsed)) return []
    const byCode = new Map<string, RecentRoom>()
    for (const value of parsed) {
      const room = normalizeRoom(value)
      if (room && !byCode.has(room.code)) byCode.set(room.code, room)
    }
    return [...byCode.values()]
      .sort((a, b) => Date.parse(b.visitedAt) - Date.parse(a.visitedAt))
      .slice(0, MAX_RECENT_ROOMS)
  } catch {
    return []
  }
}

export function recordRecentRoom(account: string, code: string, name: string, now = new Date()): void {
  if (!account.trim()) return
  const room = normalizeRoom({ code, name, visitedAt: now.toISOString() })
  if (!room) return
  try {
    const next = [room, ...getRecentRooms(account).filter((item) => item.code !== room.code)]
      .slice(0, MAX_RECENT_ROOMS)
    localStorage.setItem(storageKey(account), JSON.stringify(next))
  } catch {
    // Histórico local é opcional; indisponibilidade/limite de armazenamento não bloqueia a sala.
  }
}

export function renameRecentRoomsAccount(previousAccount: string, nextAccount: string): void {
  if (!previousAccount.trim() || !nextAccount.trim()) return
  const previousKey = storageKey(previousAccount)
  const nextKey = storageKey(nextAccount)
  if (previousKey === nextKey) return
  try {
    const merged = [...getRecentRooms(nextAccount), ...getRecentRooms(previousAccount)]
      .sort((a, b) => Date.parse(b.visitedAt) - Date.parse(a.visitedAt))
    const deduplicated = new Map<string, RecentRoom>()
    for (const room of merged) {
      if (!deduplicated.has(room.code)) deduplicated.set(room.code, room)
    }
    const next = [...deduplicated.values()].slice(0, MAX_RECENT_ROOMS)
    if (next.length) localStorage.setItem(nextKey, JSON.stringify(next))
    else localStorage.removeItem(nextKey)
    localStorage.removeItem(previousKey)
  } catch {
    // A troca de nome da conta não deve falhar por causa do histórico local.
  }
}
