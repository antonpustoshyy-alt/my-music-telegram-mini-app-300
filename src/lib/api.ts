import type { LibrarySnapshot, Playlist } from '../types'
import { createDemoLibrary } from './library'
import { initTelegram } from './telegram'

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '')

export async function loadLibrary(): Promise<LibrarySnapshot> {
  if (!apiBaseUrl) return createDemoLibrary()
  const initData = initTelegram()
  if (!initData) throw new Error('telegram_init_data_missing')

  const response = await fetch(`${apiBaseUrl}/v1/library`, {
    headers: { 'X-Telegram-Init-Data': initData },
  })
  if (!response.ok) throw new Error('Не удалось загрузить медиатеку')
  return response.json() as Promise<LibrarySnapshot>
}

async function authenticatedFetch(path: string, init: RequestInit = {}) {
  if (!apiBaseUrl) throw new Error('api_not_configured')
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers: { ...init.headers, 'X-Telegram-Init-Data': initTelegram() },
  })
  if (!response.ok) throw new Error(`api_${response.status}`)
  return response
}

export async function getStreamUrl(trackId: string, fallback?: string) {
  if (!apiBaseUrl || !initTelegram()) return fallback
  const response = await authenticatedFetch('/v1/stream-tickets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trackId }),
  })
  const { token } = await response.json() as { token: string }
  return `${apiBaseUrl}/v1/tracks/${trackId}/stream?ticket=${encodeURIComponent(token)}`
}

export async function updateFavorite(trackId: string, isFavorite: boolean) {
  await authenticatedFetch(`/v1/tracks/${trackId}/favorite?value=${isFavorite ? '1' : '0'}`, { method: 'PATCH' })
}

export async function removeTrack(trackId: string) {
  await authenticatedFetch(`/v1/tracks/${trackId}`, { method: 'DELETE' })
}

export async function createPlaylist(name: string, trackIds: string[]): Promise<Playlist> {
  const response = await authenticatedFetch('/v1/playlists', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, trackIds }),
  })
  return response.json() as Promise<Playlist>
}

export async function addTrackToPlaylist(playlistId: string, trackId: string) {
  await authenticatedFetch(`/v1/playlists/${playlistId}/tracks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trackId }),
  })
}
