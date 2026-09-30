const API_BASE = '/api'

export interface RoomParticipant {
  id: number
  username: string
  role: string
}

export interface Room {
  id: number
  code: string
  name: string
  host_id: number
  is_private: boolean
  created_at: string
  expires_at: string | null
  participants: RoomParticipant[]
}

export interface CreateRoomPayload {
  name: string
  host_name: string
  is_private: boolean
}

export async function createRoom(payload: CreateRoomPayload): Promise<Room> {
  const res = await fetch(`${API_BASE}/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return handle<Room>(res)
}

export async function getRoom(code: string): Promise<Room> {
  const res = await fetch(`${API_BASE}/rooms/${encodeURIComponent(code)}`)
  return handle<Room>(res)
}

export async function joinRoom(code: string, guestName: string): Promise<Room> {
  const res = await fetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ guest_name: guestName }),
  })
  return handle<Room>(res)
}

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error((body as { detail?: string }).detail || 'Erro na requisição')
  }
  return res.json() as Promise<T>
}