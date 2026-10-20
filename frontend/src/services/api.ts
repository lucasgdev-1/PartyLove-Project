import { resolveRoomSocketToken } from './roomSocketAuth'

const API_BASE = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/$/, '') || '/api'
const TOKEN_KEY = 'loveparty_token'
const USERNAME_KEY = 'loveparty_username'
const AVATAR_CACHE_PREFIX = 'loveparty_avatar_cache:'
const AVATAR_CHANGE_EVENT = 'loveparty:avatar-change'

export function getAvatarData(username: string): string {
  try {
    return localStorage.getItem(`${AVATAR_CACHE_PREFIX}${username.trim().toLowerCase()}`) ?? ''
  } catch {
    return ''
  }
}

export function cacheAvatarData(username: string, avatarData: string): void {
  try {
    const key = `${AVATAR_CACHE_PREFIX}${username.trim().toLowerCase()}`
    if (avatarData) localStorage.setItem(key, avatarData)
    else localStorage.removeItem(key)
  } catch {
    // A API continua sendo a fonte persistente; este cache só atualiza o avatar da navegação.
  }
  window.dispatchEvent(new CustomEvent(AVATAR_CHANGE_EVENT, { detail: { username, avatarData } }))
}

export const avatarChangeEventName = AVATAR_CHANGE_EVENT

export function guestRoomTokenKey(code: string): string {
  return `loveparty_guest_token:${code.trim().toUpperCase()}`
}

export function getRoomSocketToken(code: string): string | null {
  return resolveRoomSocketToken(getToken(), sessionStorage.getItem(guestRoomTokenKey(code)))
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function isAuthenticated(): boolean {
  return Boolean(getToken())
}

export function getUsername(): string {
  return localStorage.getItem(USERNAME_KEY)?.trim() || ''
}

export function setAuth(token: string, username: string): void {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USERNAME_KEY, username)
}

export function clearAuth(): void {
  localStorage.removeItem(TOKEN_KEY)
}

export interface AuthResponse {
  access_token: string
  token_type: string
  username: string
  user_id: number
}

export interface ForgotPasswordResponse {
  message: string
  email_masked: string
  expires_in: number
  dev_code?: string
}

export interface UserInfo {
  id: number
  username: string
  email: string | null
  avatar_data: string | null
}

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
  media_provider: 'youtube' | 'mp4' | 'google_drive' | 'vimeo'
  visibility: 'public' | 'private' | 'friends'
  created_at: string
  expires_at: string | null
  participants: RoomParticipant[]
  guest_token?: string | null
}

export interface PublicRoom {
  code: string
  name: string
  host_name: string
  online_count: number
  is_playing: boolean
  media_title: string | null
  media_provider: 'youtube' | 'mp4' | 'google_drive' | 'vimeo' | null
  thumbnail_url: string | null
  created_at: string
}

export interface CreateRoomPayload {
  name: string
  host_name?: string
  is_private: boolean
  video_url?: string
  video_title?: string
  google_drive_file_id?: string
  google_drive_consent?: boolean
}

export interface GoogleDriveStatus {
  configured: boolean
  missing_configuration: string[]
  connected: boolean
  account_email: string | null
  picker: { api_key: string; project_number: string } | null
}

async function driveFetch<T>(path: string, init: RequestInit = {}, roomCode?: string): Promise<T> {
  const token = roomCode ? getRoomSocketToken(roomCode) : getToken()
  const headers = {
    ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...init.headers,
  }
  const response = await fetch(`${API_BASE}${path}`, { ...init, headers })
  return handle<T>(response)
}

export function getGoogleDriveStatus(): Promise<GoogleDriveStatus> {
  return driveFetch('/integrations/google-drive/status')
}

export function startGoogleDriveConnect(frontend_origin: string): Promise<{ authorization_url: string }> {
  return driveFetch('/integrations/google-drive/connect', { method: 'POST', body: JSON.stringify({ frontend_origin }) })
}

export function getGoogleDrivePickerToken(): Promise<{ access_token: string; expires_in: number; api_key: string; project_number: string }> {
  return driveFetch('/integrations/google-drive/picker-token', { method: 'POST' })
}

export function getGoogleDriveFileMetadata(file_id: string): Promise<{ name: string; mime_type: string; size_bytes: number }> {
  return driveFetch('/integrations/google-drive/file-metadata', { method: 'POST', body: JSON.stringify({ file_id }) })
}

export function getDriveImportStatus(code: string, mediaId: number): Promise<{ status: string; progress_percent: number | null; duration_seconds: number | null; error_code: string | null; message: string | null }> {
  return driveFetch(`/integrations/google-drive/rooms/${encodeURIComponent(code)}/media/${mediaId}/status`, {}, code)
}

export function getDrivePlaybackUrl(code: string, mediaId: number): Promise<{ url: string; expires_in: number }> {
  return driveFetch(`/integrations/google-drive/rooms/${encodeURIComponent(code)}/media/${mediaId}/playback`, {}, code)
}

export interface YouTubeSearchResult {
  id: string
  title: string
  channel: string
  thumbnail: string
}

export interface UpdateProfilePayload {
  username?: string
  email?: string
  current_password?: string
  new_password?: string
  avatar_data?: string
}

export interface SocialUser {
  user_id: number
  username: string
  avatar_data: string | null
  created_at?: string
  online?: boolean
}

export interface SocialRequest extends SocialUser {
  id: number
}

export interface SocialRoomInvite {
  id: number
  room_code: string
  room_name: string
  inviter: SocialUser
  created_at: string
  expires_at: string
}

export interface RoomReportSummary {
  id: number
  reporter_username: string
  target_username: string | null
  reason: 'harassment' | 'spam' | 'inappropriate' | 'other'
  details: string | null
  status: 'pending' | 'reviewed' | 'dismissed'
  created_at: string
}

async function socialFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = {
    ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    ...(await authHeaders()),
    ...init.headers,
  }
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers })
  return handle<T>(res)
}

export const getSocialFriends = () => socialFetch<{ friends: SocialUser[] }>('/social/friends')
export const touchPresence = () => socialFetch<void>('/social/presence', { method: 'POST' })
export const clearPresence = () => socialFetch<void>('/social/presence', { method: 'DELETE' })
export const removeFriend = (friendUserId: number) => socialFetch<void>(`/social/friends/${friendUserId}`, { method: 'DELETE' })
export const getSocialRequests = () => socialFetch<{ incoming: SocialRequest[]; outgoing: SocialRequest[] }>('/social/requests')
export const getSocialBlocks = () => socialFetch<{ blocked: SocialUser[] }>('/social/blocks')
export const getSocialRoomInvites = () => socialFetch<{ incoming: SocialRoomInvite[] }>('/social/room-invites')
export const sendFriendRequest = (username: string) => socialFetch<SocialUser>('/social/requests', { method: 'POST', body: JSON.stringify({ username }) })
export const acceptFriendRequest = (id: number) => socialFetch<SocialUser>(`/social/requests/${id}/accept`, { method: 'POST' })
export const removeSocialRequest = (id: number) => socialFetch<void>(`/social/requests/${id}`, { method: 'DELETE' })
export const blockSocialUser = (username: string) => socialFetch<void>('/social/blocks', { method: 'POST', body: JSON.stringify({ username }) })
export const unblockSocialUser = (userId: number) => socialFetch<void>(`/social/blocks/${userId}`, { method: 'DELETE' })
export const acceptSocialRoomInvite = (id: number) => socialFetch<{ room_code: string }>(`/social/room-invites/${id}/accept`, { method: 'POST' })
export const dismissSocialRoomInvite = (id: number) => socialFetch<void>(`/social/room-invites/${id}`, { method: 'DELETE' })
export const createRoomReport = (payload: { room_code: string; target_user_id?: number; reason: RoomReportSummary['reason']; details?: string }) => socialFetch<{ id: number; status: string }>('/reports', { method: 'POST', body: JSON.stringify(payload) })
export const getRoomReports = (roomCode: string) => socialFetch<{ reports: RoomReportSummary[] }>(`/reports/rooms/${encodeURIComponent(roomCode)}`)
export const reviewRoomReport = (reportId: number, status: 'reviewed' | 'dismissed') => socialFetch<{ id: number; status: string }>(`/reports/${reportId}`, { method: 'PATCH', body: JSON.stringify({ status }) })

async function authHeaders(): Promise<Record<string, string>> {
  const token = getToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export async function register(
  username: string,
  email: string,
  password: string,
): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, email, password }),
  })
  return handle<AuthResponse>(res)
}

export async function login(
  identifier: string,
  password: string,
): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  })
  return handle<AuthResponse>(res)
}

export function logout(): void {
  clearAuth()
}

export async function getMe(): Promise<UserInfo> {
  const headers = await authHeaders()
  const res = await fetch(`${API_BASE}/auth/me`, { headers })
  return handle<UserInfo>(res)
}

export async function updateProfile(
  payload: UpdateProfilePayload,
): Promise<AuthResponse> {
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) }
  const res = await fetch(`${API_BASE}/auth/me`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(payload),
  })
  return handle<AuthResponse>(res)
}

export async function forgotPassword(
  identifier: string,
): Promise<ForgotPasswordResponse> {
  const res = await fetch(`${API_BASE}/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier }),
  })
  return handle<ForgotPasswordResponse>(res)
}

export async function resetPassword(
  code: string,
  newPassword: string,
): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE}/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, new_password: newPassword }),
  })
  return handle<{ message: string }>(res)
}

export async function createRoom(payload: CreateRoomPayload): Promise<Room> {
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) }
  const res = await fetch(`${API_BASE}/rooms`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })
  return handle<Room>(res)
}

export async function getRoom(code: string): Promise<Room> {
  const res = await fetch(`${API_BASE}/rooms/${encodeURIComponent(code)}`, {
    headers: await authHeaders(),
  })
  return handle<Room>(res)
}

export async function getPublicRooms(signal?: AbortSignal): Promise<PublicRoom[]> {
  const res = await fetch(`${API_BASE}/rooms/public`, { signal })
  return handle<PublicRoom[]>(res)
}

export async function joinRoom(code: string, guestName: string, inviteToken?: string): Promise<Room> {
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) }
  const res = await fetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/join`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ guest_name: guestName, ...(inviteToken ? { invite_token: inviteToken } : {}) }),
  })
  return handle<Room>(res)
}

export async function createRoomInvite(code: string): Promise<{ invite_token: string }> {
  const res = await fetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/invite`, {
    method: 'POST',
    headers: await authHeaders(),
  })
  return handle<{ invite_token: string }>(res)
}

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    const detail = (body as { detail?: unknown }).detail

    if (typeof detail === 'string') {
      throw new Error(detail)
    }

    if (Array.isArray(detail) && detail.length > 0) {
      const messages = detail
        .map((item) => {
          const msg = (item as { msg?: string })?.msg ?? ''
          return msg.replace(/^Value error,\s*/i, '')
        })
        .filter((m) => m.length > 0)
      throw new Error(messages.join(' · ') || 'Dados inválidos')
    }

    throw new Error('Erro na requisição')
  }
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

export async function searchYouTube(query: string): Promise<YouTubeSearchResult[]> {
  const res = await fetch(`${API_BASE}/youtube/search?query=${encodeURIComponent(query.trim())}`, {
    headers: await authHeaders(),
  })
  return handle<YouTubeSearchResult[]>(res)
}

export async function updateRoomVisibility(
  code: string,
  visibility: 'public' | 'private' | 'friends',
): Promise<Room> {
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) }
  const res = await fetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/visibility`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ visibility }),
  })
  return handle<Room>(res)
}

export async function createSocialRoomInvite(room_code: string, recipient_id: number): Promise<{ id: number; status: string; expires_at: string }> {
  return socialFetch('/social/room-invites', {
    method: 'POST',
    body: JSON.stringify({ room_code, recipient_id }),
  })
}
